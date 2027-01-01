/**
 * Тест функции: `deno test --allow-env --allow-net supabase/functions/tg-notify/`
 *
 * Подменяется только платформа: локальный сервер вместо api.telegram.org.
 * Код функции — настоящий, из index.ts.
 */

Deno.env.set('TG_NOTIFY_NO_SERVE', '1');

const calls: { url: string; body: Record<string, unknown> }[] = [];

const telegram = Deno.serve({ port: 0, onListen: () => {} }, async (req) => {
  const body = await req.json().catch(() => ({}));
  calls.push({ url: new URL(req.url).pathname, body });
  return Response.json({ ok: true, result: { message_id: 100 + calls.length } });
});

const { handle } = await import('./index.ts');

const apiBase = `http://127.0.0.1:${(telegram.addr as Deno.NetAddr).port}`;

/* Окно склейки живёт в памяти модуля и ключуется Telegram ID получателя,
   поэтому каждый независимый случай получает свою пару ID — иначе состояние
   предыдущего случая склеится со следующим. */
let seq = 0;
function freshPair(extra: Record<string, string> = {}): { a: string; b: string } {
  seq += 1;
  const pair = { a: `111-${seq}`, b: `222-${seq}` };
  const values: Record<string, string> = {
    TG_BOT_TOKEN: 'TEST:token',
    WEBHOOK_SECRET: 's3cret',
    USER_1_AUTHOR: 'a',
    USER_1_TG_ID: pair.a,
    USER_2_AUTHOR: 'b',
    USER_2_TG_ID: pair.b,
    APP_URL: 'https://tea.example/app',
    TG_API_BASE: apiBase,
    QUIET_HOURS: '',
    ...extra,
  };
  for (const [k, v] of Object.entries(values)) Deno.env.set(k, v);
  calls.length = 0;
  return pair;
}

async function post(
  body: unknown,
  { secret = 's3cret' }: { secret?: string } = {},
): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await handle(
    new Request('https://ref.supabase.co/functions/v1/tg-notify', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-webhook-secret': secret },
      body: JSON.stringify(body),
    }),
  );
  return { status: res.status, body: await res.json() };
}

let failed = 0;
function ok(name: string, cond: boolean, extra = ''): void {
  if (!cond) failed++;
  console.log(`${cond ? 'OK  ' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`);
}

const text = (i: number) => String(calls[i]?.body.text ?? '');
const chat = (i: number) => String(calls[i]?.body.chat_id ?? '');

Deno.test('защита и конфигурация', async () => {
  freshPair();
  let r = await post({ type: 'INSERT', record: { author: 'b' } }, { secret: 'nope' });
  ok('без верного секрета → 401', r.status === 401 && r.body.error === 'forbidden');

  freshPair({ TG_BOT_TOKEN: '' });
  r = await post({ type: 'INSERT', record: { author: 'b' } });
  ok('не хватает секрета → 500 и список missing', r.status === 500 && Array.isArray(r.body.missing));

  freshPair();
  const health = await handle(new Request('https://ref.supabase.co/functions/v1/tg-notify'));
  ok('GET → health', (await health.json()).ok === true);

  const wrongMethod = await handle(new Request('https://ref.supabase.co/functions/v1/tg-notify', { method: 'PUT' }));
  ok('PUT → 405', wrongMethod.status === 405);
});

Deno.test('обычное сообщение', async () => {
  const pair = freshPair();
  const r = await post({ type: 'INSERT', table: 'messages', record: { id: '1', author: 'b', body: 'секретный текст' } });
  ok('INSERT от b → одно сообщение', calls.length === 1 && r.body.kind === 'text');
  ok('получатель — второй участник', chat(0) === pair.a, chat(0));
  ok('текст переписки наружу не уходит', !JSON.stringify(calls).includes('секретный текст'));
  ok('текст уведомления нейтральный', text(0) === 'Пришло сообщение', text(0));
  const markup = calls[0].body.reply_markup as { inline_keyboard: { text: string; url: string }[][] };
  ok('кнопка «Открыть Чай» ведёт на APP_URL',
    markup.inline_keyboard[0][0].url === 'https://tea.example/app' &&
      markup.inline_keyboard[0][0].text === 'Открыть Чай');
});

Deno.test('фото, альбом, замороженная тема, заметка', async () => {
  const pair = freshPair();
  await post({ type: 'INSERT', record: { id: '2', author: 'a', image: 'sb:photo.jpg' } });
  ok('фото от a → b, «Пришло фото»', chat(0) === pair.b && text(0) === 'Пришло фото', `${chat(0)} ${text(0)}`);

  freshPair();
  await post({ type: 'INSERT', record: { id: '3', author: 'b', images: ['sb:a.jpg', 'sb:b.jpg'] } });
  ok('альбом → «Пришло фото»', text(0) === 'Пришло фото', text(0));

  freshPair();
  await post({ type: 'INSERT', record: { id: '4', author: 'b', frozen: { items: [] } } });
  ok('замороженная тема → «Пришло фото»', text(0) === 'Пришло фото', text(0));

  freshPair();
  await post({ type: 'INSERT', record: { id: '5', author: 'b', body: 'x', reactions: { __aside: true } } });
  ok('__aside → «Заметка мимо полотна»', text(0) === 'Заметка мимо полотна', text(0));
});

Deno.test('склейка в окне 45 секунд', async () => {
  const pair = freshPair();
  await post({ type: 'INSERT', record: { id: '6', author: 'b', body: 'раз' } });
  ok('первое сообщение серии уходит новым', calls.filter((c) => c.url.endsWith('sendMessage')).length === 1);

  calls.length = 0;
  const second = await post({ type: 'INSERT', record: { id: '7', author: 'b', body: 'два' } });
  const edits = calls.filter((c) => c.url.endsWith('editMessageText'));
  ok('второе подряд не шлётся заново', calls.every((c) => !c.url.endsWith('sendMessage')));
  ok('первое сообщение правится', edits.length === 1, String(edits[0]?.body.text ?? ''));
  ok('в правке счётчик', /и ещё 1$/.test(String(edits[0]?.body.text ?? '')));
  ok('ответ помечен как склейка', second.body.coalesced === true && second.body.count === 2);

  calls.length = 0;
  const third = await post({ type: 'INSERT', record: { id: '8', author: 'b', body: 'три' } });
  ok('третье подряд копит счётчик', third.body.count === 3);
  ok('правка не чаще раза в 8 с', calls.filter((c) => c.url.endsWith('editMessageText')).length === 0);

  /* у второго человека своё окно, хотя первый ещё внутри своего */
  calls.length = 0;
  await post({ type: 'INSERT', record: { id: '9', author: 'a', body: 'своё' } });
  ok('у другого получателя своя склейка', calls.length === 1 && chat(0) === pair.b, chat(0));
});

Deno.test('пропуски', async () => {
  freshPair();
  let r = await post({ type: 'UPDATE', record: { author: 'a', body: 'z' } });
  ok('UPDATE → skipped', r.body.skipped === 'not_insert' && calls.length === 0);

  freshPair();
  r = await post({ type: 'INSERT', record: { author: 'c' } });
  ok('чужой author → skipped', r.body.skipped === 'unknown_author');

  freshPair({ USER_2_TG_ID: '' });
  r = await post({ type: 'INSERT', record: { author: 'a' } });
  ok('нет ID получателя → skipped', r.body.skipped === 'no_recipient');

  const hh = String(new Date().getUTCHours()).padStart(2, '0');
  freshPair({ QUIET_HOURS: `${hh}:00-${hh}:59` });
  r = await post({ type: 'INSERT', record: { author: 'a' } });
  ok('тихие часы → skipped', r.body.skipped === 'quiet_hours' && calls.length === 0);

  freshPair({ QUIET_HOURS: '03:00-03:01 Europe/Moscow' });
  r = await post({ type: 'INSERT', record: { author: 'a' } });
  ok('чужой часовой пояс не ломает', typeof r.body.ok === 'boolean');
});

Deno.test('ошибки Telegram не роняют ответ', async () => {
  freshPair({ TG_API_BASE: 'http://127.0.0.1:1' });
  const r = await post({ type: 'INSERT', record: { author: 'b', body: 'y' } });
  ok('недоступный Telegram → sent:false', r.status === 200 && r.body.sent === false, String(r.body.error));
});

Deno.test('итог', async () => {
  await telegram.shutdown();
  ok('все проверки пройдены', failed === 0, failed ? `${failed} провалов` : '');
  if (failed) throw new Error(`${failed} провалов`);
});
