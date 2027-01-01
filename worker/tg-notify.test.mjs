/**
 * Тест воркера: `node worker/tg-notify.test.mjs` (ничего устанавливать не нужно).
 *
 * Подменяется только платформа: локальный сервер вместо api.telegram.org и
 * минимальный Cache API (в Node его нет). Код воркера — настоящий, из tg-notify.js.
 */

import http from 'node:http';
import worker from './tg-notify.js';

const calls = [];
const srv = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    calls.push({ url: req.url, body: body ? JSON.parse(body) : null });
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ ok: true, result: { message_id: 100 + calls.length } }));
  });
});
await new Promise((r) => srv.listen(0, r));

const store = new Map();
globalThis.caches = {
  default: {
    async match(req) {
      const v = store.get(req.url);
      return v ? new Response(v) : undefined;
    },
    async put(req, res) { store.set(req.url, await res.text()); },
  },
};

const ENV = {
  TG_BOT_TOKEN: 'TEST:token',
  WEBHOOK_SECRET: 's3cret',
  USER_1_AUTHOR: 'a',
  USER_1_TG_ID: '111',
  USER_2_AUTHOR: 'b',
  USER_2_TG_ID: '222',
  APP_URL: 'https://tea.example/app',
  TG_API_BASE: `http://127.0.0.1:${srv.address().port}`,
};

const post = async (body, { secret = 's3cret', env = ENV } = {}) => {
  const req = new Request('https://tg.test/', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-webhook-secret': secret },
    body: JSON.stringify(body),
  });
  const res = await worker.fetch(req, env, {});
  return { status: res.status, body: await res.json() };
};

let failed = 0;
const ok = (name, cond, extra = '') => {
  if (!cond) failed++;
  console.log(`${cond ? 'OK  ' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`);
};
const reset = () => { calls.length = 0; store.clear(); };
/* Внутри серии сообщений кэш чистить нельзя — в нём живёт состояние склейки. */
const clearCalls = () => { calls.length = 0; };

/* --- защита и конфигурация --- */
let r = await post({ type: 'INSERT', record: { author: 'b' } }, { secret: 'nope' });
ok('без верного секрета → 401', r.status === 401 && r.body.error === 'forbidden');

r = await post({ type: 'INSERT', record: { author: 'b' } }, { env: { ...ENV, TG_BOT_TOKEN: '' } });
ok('не хватает секрета → 500 и список missing', r.status === 500 && r.body.missing.includes('TG_BOT_TOKEN'));

/* --- обычное сообщение --- */
reset();
r = await post({ type: 'INSERT', table: 'messages', record: { id: '1', author: 'b', body: 'секретный текст' } });
ok('INSERT от b → одно сообщение', calls.length === 1 && r.body.kind === 'text');
ok('получатель — второй участник (первый человек)', String(calls[0].body.chat_id) === '111');
ok('текст сообщения наружу не уходит', !JSON.stringify(calls).includes('секретный текст'));
ok('текст уведомления нейтральный', calls[0].body.text === 'Пришло сообщение', calls[0].body.text);
ok('кнопка «Открыть Чай» ведёт на APP_URL',
  calls[0].body.reply_markup.inline_keyboard[0][0].url === 'https://tea.example/app' &&
  calls[0].body.reply_markup.inline_keyboard[0][0].text === 'Открыть Чай');

/* --- медиа и заметка мимо полотна --- */
reset();
await post({ type: 'INSERT', record: { id: '2', author: 'a', image: 'sb:photo.jpg' } });
ok('фото от a → b, «Пришло фото»', calls[0].body.chat_id === '222' && calls[0].body.text === 'Пришло фото');

reset();
await post({ type: 'INSERT', record: { id: '3', author: 'b', images: ['sb:a.jpg', 'sb:b.jpg'] } });
ok('альбом → «Пришло фото»', calls[0].body.text === 'Пришло фото');

reset();
await post({ type: 'INSERT', record: { id: '4', author: 'b', frozen: { items: [] } } });
ok('замороженная тема → «Пришло фото»', calls[0].body.text === 'Пришло фото');

reset();
await post({ type: 'INSERT', record: { id: '5', author: 'b', body: 'x', reactions: { __aside: true } } });
ok('__aside → «Заметка мимо полотна»', calls[0].body.text === 'Заметка мимо полотна', calls[0].body.text);

/* --- склейка --- */
reset();
await post({ type: 'INSERT', record: { id: '6', author: 'b', body: 'раз' } });
ok('первое сообщение серии уходит новым', calls.filter((c) => c.url.includes('sendMessage')).length === 1);

clearCalls();
const second = await post({ type: 'INSERT', record: { id: '7', author: 'b', body: 'два' } });
const edits = calls.filter((c) => c.url.includes('editMessageText'));
ok('второе подряд не шлётся заново', calls.every((c) => !c.url.includes('sendMessage')));
ok('первое сообщение правится', edits.length === 1, edits[0]?.body.text);
ok('в правке счётчик', /и ещё 1$/.test(edits[0]?.body.text || ''));
ok('ответ помечен как склейка', second.body.coalesced === true && second.body.count === 2);

clearCalls();
const third = await post({ type: 'INSERT', record: { id: '8', author: 'b', body: 'три' } });
ok('третье подряд копит счётчик', third.body.count === 3);
ok('правка не чаще раза в 8 с', calls.filter((c) => c.url.includes('editMessageText')).length === 0);

/* --- пропуски --- */
reset();
r = await post({ type: 'UPDATE', record: { author: 'a', body: 'z' } });
ok('UPDATE → skipped', r.body.skipped === 'not_insert' && calls.length === 0);

r = await post({ type: 'INSERT', record: { author: 'c' } });
ok('чужой author → skipped', r.body.skipped === 'unknown_author');

r = await post({ type: 'INSERT', record: { author: 'a' } }, { env: { ...ENV, USER_2_TG_ID: '' } });
ok('нет ID получателя → skipped', r.body.skipped === 'no_recipient');

const hh = String(new Date().getUTCHours()).padStart(2, '0');
r = await post({ type: 'INSERT', record: { author: 'a' } }, { env: { ...ENV, QUIET_HOURS: `${hh}:00-${hh}:59` } });
ok('тихие часы → skipped', r.body.skipped === 'quiet_hours' && calls.length === 0);

r = await post({ type: 'INSERT', record: { author: 'a' } }, { env: { ...ENV, QUIET_HOURS: '03:00-03:01 Europe/Moscow' } });
ok('чужой часовой пояс не ломает', typeof r.body.ok === 'boolean');

/* --- служебное --- */
const health = await worker.fetch(new Request('https://tg.test/health'), ENV, {});
ok('/health отвечает', (await health.json()).ok === true);

const wrongMethod = await worker.fetch(new Request('https://tg.test/', { method: 'GET' }), ENV, {});
ok('GET на корень — это health, а не 405', wrongMethod.status === 200);

srv.close();
console.log(failed ? `\n${failed} проверок не прошло` : '\nвсе проверки прошли');
process.exit(failed ? 1 : 0);
