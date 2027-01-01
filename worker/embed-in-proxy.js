/**
 * Фрагмент для ВСТРАИВАНИЯ в уже существующий воркер (у нас это курьер
 * tea-proxy, через который приложение ходит в Supabase).
 *
 * Что сделать:
 *   1. положить рядом файл tg-notify.js из этой папки;
 *   2. добавить в свой воркер маршрут (см. ниже) — один if перед остальной логикой;
 *   3. прописать те же секреты (TG_BOT_TOKEN, WEBHOOK_SECRET, USER_1_AUTHOR,
 *      USER_1_TG_ID, USER_2_AUTHOR, USER_2_TG_ID, APP_URL) в этот воркер:
 *      wrangler secret put TG_BOT_TOKEN --name tea-proxy   (и так далее)
 *   4. задеплоить: wrangler deploy
 *
 * В Supabase URL вебхука тогда будет путь этого маршрута:
 *   https://tea-proxy.<аккаунт>.workers.dev/tg-notify
 */

import tgNotify from './tg-notify.js';

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    /* --- наш маршрут: только он, остальное уходит в прежнюю логику --- */
    if (url.pathname === '/tg-notify') {
      return tgNotify.fetch(request, env, ctx);
    }

    /* --- дальше — то, что в воркере уже было --- */
    // return proxyToSupabase(request, env);
    return new Response('not found', { status: 404 });
  },
};

/* ------------------------------------------------------------------ *
 * Вариант без модулей (если воркер — один файл и импорты не хочется):
 * скопировать в него тело функции из tg-notify.js и вызвать так же:
 *
 *   if (url.pathname === '/tg-notify') return tgNotifyFetch(request, env, ctx);
 *
 * Функция ничего не знает о воркере-хосте: читает только request и env,
 * поэтому конфликтов с существующими переменными не будет, если имена
 * секретов (TG_*, USER_*_*, WEBHOOK_SECRET, APP_URL) не заняты.
 * ------------------------------------------------------------------ */
