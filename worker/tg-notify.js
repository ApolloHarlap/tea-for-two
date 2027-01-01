/**
 * Чай на двоих — уведомления в Telegram.
 *
 * Supabase Database Webhook (таблица public.messages, событие INSERT)
 *   → этот воркер → Telegram Bot API.
 *
 * Воркер смотрит на record.author, понимает, кто написал, и отправляет
 * приватное уведомление ТОЛЬКО второму человеку. Текст сообщения не
 * пересылается: наружу уходит лишь «пришло сообщение / фото / заметка».
 *
 * Вся конфигурация — только из env (Secrets и Variables воркера):
 *   TG_BOT_TOKEN    токен бота от @BotFather                       (secret)
 *   WEBHOOK_SECRET  строка, которую Supabase шлёт в x-webhook-secret (secret)
 *   USER_1_AUTHOR   author первого человека в таблице messages      (обычно 'a')
 *   USER_1_TG_ID    его Telegram ID (число, не @username)
 *   USER_2_AUTHOR   author второго человека                         (обычно 'b')
 *   USER_2_TG_ID    его Telegram ID
 *   APP_URL         ссылка на приложение для кнопки «Открыть Чай»
 *   QUIET_HOURS     необязательно: «23:00-08:00» или «23:00-08:00 Europe/Moscow»
 *   TG_API_BASE     необязательно: подменить api.telegram.org (для тестов)
 *
 * Секретов в репозитории нет и быть не должно.
 */

const COALESCE_MS = 45_000;   // окно склейки: чаще одного уведомления не шлём
const STATE_TTL = 300;        // сколько живёт запись состояния в Cache API
const EDIT_MIN_GAP = 8_000;   // не редактируем сообщение чаще, чем раз в 8 с

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders() });
    }
    if (request.method === 'GET' && (url.pathname === '/health' || url.pathname === '/')) {
      return json({ ok: true, service: 'tg-notify', version: 'v49' });
    }
    if (request.method !== 'POST') {
      return json({ ok: false, error: 'method_not_allowed' }, 405);
    }

    const misconfig = checkEnv(env);
    if (misconfig.length) return json({ ok: false, error: 'misconfigured', missing: misconfig }, 500);

    const given = request.headers.get('x-webhook-secret') || '';
    if (!safeEqual(given, env.WEBHOOK_SECRET)) {
      return json({ ok: false, error: 'forbidden' }, 401);
    }

    let payload;
    try {
      payload = await request.json();
    } catch {
      return json({ ok: false, error: 'bad_json' }, 400);
    }

    const record = payload && (payload.record || payload.new || payload);
    if (!record || typeof record !== 'object') {
      return json({ ok: false, error: 'no_record' }, 400);
    }
    if (payload.type && String(payload.type).toUpperCase() !== 'INSERT') {
      return json({ ok: true, skipped: 'not_insert' });
    }

    const pair = resolvePair(env, record.author);
    if (!pair) return json({ ok: true, skipped: 'unknown_author' });
    if (!pair.to.tgId) return json({ ok: true, skipped: 'no_recipient' });

    if (inQuietHours(env.QUIET_HOURS)) {
      return json({ ok: true, skipped: 'quiet_hours' });
    }

    const kind = kindOf(record);
    /* Отвечаем результатом, а не «принято»: в логах вебхука Supabase сразу
       видно причину — chat not found, bot was blocked и т.п. Запрос к Telegram
       ограничен пятью секундами, поэтому ответ не подвиснет. */
    const result = await deliver(env, pair.to.tgId, kind);
    return json({ ok: true, kind, ...result });
  },
};

/* ---------------- кто кому пишет ---------------- */

function resolvePair(env, author) {
  const a = String(author ?? '').trim().toLowerCase();
  if (!a) return null;
  const one = {
    author: String(env.USER_1_AUTHOR || '').trim().toLowerCase(),
    tgId: String(env.USER_1_TG_ID || '').trim(),
  };
  const two = {
    author: String(env.USER_2_AUTHOR || '').trim().toLowerCase(),
    tgId: String(env.USER_2_TG_ID || '').trim(),
  };
  if (one.author && a === one.author) return { from: one, to: two };
  if (two.author && a === two.author) return { from: two, to: one };
  return null;
}

/* ---------------- что именно пришло (без текста) ---------------- */

function kindOf(record) {
  const reactions = record.reactions;
  if (reactions && typeof reactions === 'object' && reactions.__aside === true) return 'note';
  if (record.frozen) return 'media';
  if (record.image) return 'media';
  if (Array.isArray(record.images) && record.images.length) return 'media';
  return 'text';
}

const LABEL = {
  text: 'Пришло сообщение',
  media: 'Пришло фото',
  note: 'Заметка мимо полотна',
};

function textFor(kind, count) {
  const base = LABEL[kind] || LABEL.text;
  return count > 1 ? `${base} и ещё ${count - 1}` : base;
}

/* ---------------- отправка со склейкой ---------------- */

async function deliver(env, chatId, kind) {
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const key = new Request(`https://tg-notify.internal/state/${chatId}`, { method: 'GET' });
  const now = Date.now();
  let state = null;
  if (cache) {
    try {
      const hit = await cache.match(key);
      if (hit) state = await hit.json();
    } catch { state = null; }
  }

  /* Внутри окна склейки не шлём второе сообщение: считаем и правим первое.
     Иначе за вечер переписки телефон получает десятки пушей подряд. */
  if (state && state.messageId && now - state.firstAt < COALESCE_MS) {
    state.count = (state.count || 1) + 1;
    state.kind = kind;
    if (now - (state.editedAt || 0) > EDIT_MIN_GAP) {
      const edited = await tg(env, 'editMessageText', {
        chat_id: chatId,
        message_id: state.messageId,
        text: textFor(kind, state.count),
        reply_markup: keyboard(env),
      });
      /* Сообщение могли удалить в Telegram — тогда молчим: следующее событие
         через 45 с уйдёт новым сообщением. */
      if (edited.ok) state.editedAt = now;
    }
    await putState(cache, key, state);
    return { coalesced: true, count: state.count };
  }

  const sent = await tg(env, 'sendMessage', {
    chat_id: chatId,
    text: textFor(kind, 1),
    reply_markup: keyboard(env),
    link_preview_options: { is_disabled: true },
  });

  if (!sent.ok) {
    return { sent: false, error: sent.description || 'telegram_error', status: sent.status };
  }
  const messageId = sent.result && sent.result.message_id;
  await putState(cache, key, { messageId, count: 1, kind, firstAt: now, editedAt: 0 });
  return { sent: true, messageId };
}

function keyboard(env) {
  return { inline_keyboard: [[{ text: 'Открыть Чай', url: env.APP_URL }]] };
}

async function putState(cache, key, state) {
  if (!cache) return;
  try {
    await cache.put(key, new Response(JSON.stringify(state), {
      headers: { 'content-type': 'application/json', 'cache-control': `max-age=${STATE_TTL}` },
    }));
  } catch { /* кэш не критичен: без него просто не будет склейки */ }
}

async function tg(env, method, body) {
  const base = (env.TG_API_BASE || 'https://api.telegram.org').replace(/\/+$/, '');
  let res;
  try {
    res = await fetch(`${base}/bot${env.TG_BOT_TOKEN}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    });
  } catch (e) {
    return { ok: false, status: 0, description: e && e.name === 'TimeoutError' ? 'telegram_timeout' : 'telegram_unreachable' };
  }
  let data = {};
  try { data = await res.json(); } catch { data = {}; }
  return { ...data, status: res.status, ok: res.ok && data.ok !== false };
}

/* ---------------- тихие часы ---------------- */

function inQuietHours(spec) {
  const raw = String(spec || '').trim();
  if (!raw) return false;
  const m = raw.match(/^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})(?:\s+([A-Za-z/_+-]+))?$/);
  if (!m) return false;
  const start = Number(m[1]) * 60 + Number(m[2]);
  const end = Number(m[3]) * 60 + Number(m[4]);
  const now = minutesNow(m[5] || 'UTC');
  if (now == null) return false;
  return start <= end ? (now >= start && now < end) : (now >= start || now < end);
}

function minutesNow(timeZone) {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone, hour: '2-digit', minute: '2-digit', hour12: false,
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
   уведомлений, воркер просто отвечает skipped:no_recipient. Обязательны только
   то, без чего он не сможет работать вообще. */
function checkEnv(env) {
  return ['TG_BOT_TOKEN', 'WEBHOOK_SECRET', 'USER_1_AUTHOR', 'USER_2_AUTHOR', 'APP_URL']
    .filter((k) => !String(env[k] || '').trim());
}

function safeEqual(a, b) {
  const x = String(a || '');
  const y = String(b || '');
  if (!x || !y || x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return diff === 0;
}

function corsHeaders() {
  return {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'content-type,x-webhook-secret',
    'access-control-allow-methods': 'POST,OPTIONS',
  };
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...corsHeaders() },
  });
}
