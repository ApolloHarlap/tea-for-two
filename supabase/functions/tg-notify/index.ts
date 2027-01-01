/**
 * Чай на двоих — уведомления в Telegram (Supabase Edge Function).
 *
 * Supabase Database Webhook (таблица public.messages, событие INSERT)
 *   → эта функция → Telegram Bot API.
 *
 * Логика та же, что в воркере worker/tg-notify.js: функция смотрит на
 * record.author, понимает, кто написал, и отправляет приватное уведомление
 * ТОЛЬКО второму человеку. Текст сообщения не пересылается: наружу уходит
 * лишь «пришло сообщение / фото / заметка мимо полотна» и кнопка на приложение.
 *
 * Куда вставить код (без CLI):
 *   Supabase Dashboard → Edge Functions → Deploy a new function → Via Editor
 *   → Name: tg-notify → вставить этот файл → Deploy.
 *   Подробный шаг-за-шагом — в README.md рядом.
 *
 * Переменные окружения (Dashboard → Project Settings → Edge Functions →
 * Secrets, либо Edge Functions → Secrets):
 *   TG_BOT_TOKEN    токен бота от @BotFather                        (secret)
 *   WEBHOOK_SECRET  строка, которую Supabase шлёт в x-webhook-secret (secret)
 *   USER_1_AUTHOR   author первого человека в таблице messages       (обычно 'a')
 *   USER_1_TG_ID    его Telegram ID (число, не @username)
 *   USER_2_AUTHOR   author второго человека                          (обычно 'b')
 *   USER_2_TG_ID    его Telegram ID
 *   APP_URL         ссылка на приложение для кнопки «Открыть Чай»
 *   QUIET_HOURS     необязательно: «23:00-08:00» или «23:00-08:00 Europe/Moscow»
 *   TG_API_BASE     необязательно: подменить api.telegram.org (для тестов)
 *
 * Секретов в репозитории нет и быть не должно.
 */

type Kind = 'text' | 'media' | 'note';

const COALESCE_MS = 45_000;   // окно склейки: чаще одного уведомления не шлём
const EDIT_MIN_GAP = 8_000;   // не редактируем сообщение чаще, чем раз в 8 с
const STATE_TTL_MS = 300_000; // сколько держим состояние в памяти изолята

interface CoalesceState {
  messageId: number;
  count: number;
  kind: Kind;
  firstAt: number;
  editedAt: number;
}

interface WebhookPayload {
  type?: string;
  table?: string;
  record?: Record<string, unknown>;
  old_record?: unknown;
}

/* Состояние склейки живёт в памяти изолята: на двоих этого достаточно, а
   лишней таблицы и лишних секретов не нужно. Изолят может быть перезапущен или
   запрос может попасть в другой экземпляр — тогда просто придёт ещё одно
   уведомление, ничего не потеряется и не сломается. */
const coalesce = new Map<string, CoalesceState>();

const LABEL: Record<Kind, string> = {
  text: 'Пришло сообщение',
  media: 'Пришло фото',
  note: 'Заметка мимо полотна',
};

const cfg = (name: string): string => (Deno.env.get(name) ?? '').trim();

export async function handle(req: Request): Promise<Response> {
  const url = new URL(req.url);

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders() });
  }
  /* Supabase зовёт функцию по /functions/v1/tg-notify, поэтому GET без разбора
     пути — это проверка живости: удобно открыть в браузере после деплоя. */
  if (req.method === 'GET') {
    return json({ ok: true, service: 'tg-notify', runtime: 'supabase-edge', version: 'v49', url: url.pathname });
  }
  if (req.method !== 'POST') {
    return json({ ok: false, error: 'method_not_allowed' }, 405);
  }

  const missing = checkEnv();
  if (missing.length) return json({ ok: false, error: 'misconfigured', missing }, 500);

  const given = req.headers.get('x-webhook-secret') ?? '';
  if (!safeEqual(given, cfg('WEBHOOK_SECRET'))) {
    return json({ ok: false, error: 'forbidden' }, 401);
  }

  let payload: WebhookPayload;
  try {
    payload = await req.json();
  } catch {
    return json({ ok: false, error: 'bad_json' }, 400);
  }

  const record = payload?.record ?? (payload as unknown as Record<string, unknown>);
  if (!record || typeof record !== 'object') {
    return json({ ok: false, error: 'no_record' }, 400);
  }
  if (payload.type && String(payload.type).toUpperCase() !== 'INSERT') {
    return json({ ok: true, skipped: 'not_insert' });
  }

  const pair = resolvePair(record.author);
  if (!pair) return json({ ok: true, skipped: 'unknown_author' });
  if (!pair.to.tgId) return json({ ok: true, skipped: 'no_recipient' });

  if (inQuietHours(cfg('QUIET_HOURS'))) {
    return json({ ok: true, skipped: 'quiet_hours' });
  }

  const kind = kindOf(record);
  /* Отвечаем результатом, а не «принято»: в логах вебхука Supabase сразу видно
     причину — chat not found, bot was blocked и т.п. Запрос к Telegram ограничен
     пятью секундами, поэтому ответ не подвиснет. */
  const result = await deliver(pair.to.tgId, kind);
  return json({ ok: true, kind, ...result });
}

/* ---------------- кто кому пишет ---------------- */

function resolvePair(author: unknown): { from: string; to: { author: string; tgId: string } } | null {
  const a = String(author ?? '').trim().toLowerCase();
  if (!a) return null;
  const one = { author: cfg('USER_1_AUTHOR').toLowerCase(), tgId: cfg('USER_1_TG_ID') };
  const two = { author: cfg('USER_2_AUTHOR').toLowerCase(), tgId: cfg('USER_2_TG_ID') };
  if (one.author && a === one.author) return { from: one.author, to: two };
  if (two.author && a === two.author) return { from: two.author, to: one };
  return null;
}

/* ---------------- что именно пришло (без текста) ---------------- */

function kindOf(record: Record<string, unknown>): Kind {
  const reactions = record.reactions;
  if (reactions && typeof reactions === 'object' && (reactions as Record<string, unknown>).__aside === true) {
    return 'note';
  }
  if (record.frozen) return 'media';
  if (record.image) return 'media';
  if (Array.isArray(record.images) && record.images.length) return 'media';
  return 'text';
}

function textFor(kind: Kind, count: number): string {
  const base = LABEL[kind] ?? LABEL.text;
  return count > 1 ? `${base} и ещё ${count - 1}` : base;
}

/* ---------------- отправка со склейкой ---------------- */

async function deliver(chatId: string, kind: Kind): Promise<Record<string, unknown>> {
  const now = Date.now();
  sweep(now);

  /* Внутри окна склейки не шлём второе сообщение: считаем и правим первое.
     Иначе за вечер переписки телефон получает десятки пушей подряд. */
  const prev = coalesce.get(chatId);
  if (prev && now - prev.firstAt < COALESCE_MS) {
    prev.count += 1;
    prev.kind = kind;
    if (now - prev.editedAt > EDIT_MIN_GAP) {
      const edited = await tg('editMessageText', {
        chat_id: chatId,
        message_id: prev.messageId,
        text: textFor(kind, prev.count),
        reply_markup: keyboard(),
      });
      /* Сообщение могли удалить в Telegram — тогда молчим: следующее событие
         через 45 с уйдёт новым сообщением. */
      if (edited.ok) prev.editedAt = now;
    }
    return { coalesced: true, count: prev.count };
  }

  const sent = await tg('sendMessage', {
    chat_id: chatId,
    text: textFor(kind, 1),
    reply_markup: keyboard(),
    link_preview_options: { is_disabled: true },
  });

  if (!sent.ok) {
    return { sent: false, error: sent.description ?? 'telegram_error', status: sent.status };
  }
  const messageId = sent.result?.message_id;
  if (typeof messageId === 'number') {
    coalesce.set(chatId, { messageId, count: 1, kind, firstAt: now, editedAt: 0 });
  }
  return { sent: true, messageId };
}

function sweep(now: number): void {
  for (const [chatId, state] of coalesce) {
    if (now - state.firstAt > STATE_TTL_MS) coalesce.delete(chatId);
  }
}

function keyboard(): Record<string, unknown> {
  return { inline_keyboard: [[{ text: 'Открыть Чай', url: cfg('APP_URL') }]] };
}

interface TelegramResponse {
  ok: boolean;
  status: number;
  description?: string;
  result?: { message_id?: number };
}

async function tg(method: string, body: Record<string, unknown>): Promise<TelegramResponse> {
  const base = (cfg('TG_API_BASE') || 'https://api.telegram.org').replace(/\/+$/, '');
  let res: Response;
  try {
    res = await fetch(`${base}/bot${cfg('TG_BOT_TOKEN')}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    });
  } catch (e) {
    const name = (e as Error)?.name;
    return { ok: false, status: 0, description: name === 'TimeoutError' ? 'telegram_timeout' : 'telegram_unreachable' };
  }
  let data: Record<string, unknown> = {};
  try {
    data = await res.json();
  } catch {
    data = {};
  }
  return {
    ok: res.ok && data.ok !== false,
    status: res.status,
    description: typeof data.description === 'string' ? data.description : undefined,
    result: data.result as TelegramResponse['result'],
  };
}

/* ---------------- тихие часы ---------------- */

function inQuietHours(spec: string): boolean {
  if (!spec) return false;
  const m = spec.match(/^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})(?:\s+([A-Za-z/_+-]+))?$/);
  if (!m) return false;
  const start = Number(m[1]) * 60 + Number(m[2]);
  const end = Number(m[3]) * 60 + Number(m[4]);
  const now = minutesNow(m[5] || 'UTC');
  if (now === null) return false;
  return start <= end ? (now >= start && now < end) : (now >= start || now < end);
}

function minutesNow(timeZone: string): number | null {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(new Date());
    const h = Number(parts.find((p) => p.type === 'hour')?.value ?? NaN);
    const m = Number(parts.find((p) => p.type === 'minute')?.value ?? NaN);
    if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
    return h * 60 + m;
  } catch {
    return null;
  }
}

/* ---------------- мелочи ---------------- */

/* Telegram ID намеренно не обязательны: если один из двоих не хочет
   уведомлений, функция просто отвечает skipped:no_recipient. Обязательно
   только то, без чего она не сможет работать вообще. */
function checkEnv(): string[] {
  return ['TG_BOT_TOKEN', 'WEBHOOK_SECRET', 'USER_1_AUTHOR', 'USER_2_AUTHOR', 'APP_URL']
    .filter((name) => !cfg(name));
}

function safeEqual(a: string, b: string): boolean {
  const x = String(a || '');
  const y = String(b || '');
  if (!x || !y || x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return diff === 0;
}

function corsHeaders(): Record<string, string> {
  return {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'content-type,x-webhook-secret',
    'access-control-allow-methods': 'POST,OPTIONS',
  };
}

function json(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...corsHeaders(),
    },
  });
}

/* В Supabase модуль исполняется как точка входа: Deno.serve поднимает обработчик.
   В тесте сервер не нужен — там TG_NOTIFY_NO_SERVE=1 и handle зовут напрямую. */
if (Deno.env.get('TG_NOTIFY_NO_SERVE') !== '1') {
  Deno.serve(handle);
}
