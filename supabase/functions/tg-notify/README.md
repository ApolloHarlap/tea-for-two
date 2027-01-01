# Уведомления в Telegram через Supabase Edge Function

Тот же обработчик, что `worker/tg-notify.js`, но живёт внутри Supabase — без
Cloudflare и без CLI. Создаётся и деплоится прямо в панели.

```
Сообщение в приложении
  → строка INSERT в public.messages (Supabase)
    → Database Webhook (HTTP POST, заголовок x-webhook-secret)
      → Edge Function tg-notify
        → Telegram Bot API sendMessage → второму человеку
```

Текст сообщения наружу не уходит: только «Пришло сообщение», «Пришло фото» или
«Заметка мимо полотна», плюс кнопка «Открыть Чай».

## 1. Создать функцию в панели

1. Откройте [supabase.com/dashboard](https://supabase.com/dashboard) → свой проект.
2. В левом меню **Edge Functions**.
3. **Deploy a new function** → **Via Editor**
   (в новых проектах: кнопка **+** / **Create a new function**, затем вкладка
   **Via Editor**).
4. **Function name**: `tg-notify` — ровно так, латиницей.
5. В редакторе выделите всё (Ctrl/Cmd+A) и замените шаблон целиком на код из
   `index.ts` этой папки.
6. **Verify JWT** — выключите.
   Тумблер называется `Verify JWT` (старые проекты) или
   `Enforce JWT Verification` (новые); он есть на экране создания функции и в
   `Edge Functions → tg-notify → Settings`. Supabase Database Webhook не умеет
   подписывать JWT, поэтому с включённой проверкой функция ответит
   `401 Missing authorization header`. Защита от чужих вызовов у нас своя —
   заголовок `x-webhook-secret`.
   *Альтернатива, если выключать не хочется:* оставить проверку включённой и
   добавить в вебхук заголовок `Authorization: Bearer <anon public key>`.
7. **Deploy** (кнопка справа сверху).

Адрес функции после деплоя:

```
https://<project-ref>.supabase.co/functions/v1/tg-notify
```

## 2. Секреты

**Project Settings → Edge Functions → Secrets** (или
**Edge Functions → Secrets → Add new secret**), по одной строке на секрет:

| Имя | Значение |
|---|---|
| `TG_BOT_TOKEN` | токен бота от @BotFather |
| `WEBHOOK_SECRET` | длинная строка, придумать самому (`openssl rand -hex 24`) |
| `USER_1_AUTHOR` | `a` |
| `USER_1_TG_ID` | Telegram ID первого человека |
| `USER_2_AUTHOR` | `b` |
| `USER_2_TG_ID` | Telegram ID второго человека |
| `APP_URL` | адрес приложения для кнопки «Открыть Чай» |
| `QUIET_HOURS` | необязательно: `23:00-08:00 Europe/Moscow` |

Telegram ID — это **число**, не `@username`. Узнать: попросить обоих написать
боту `/start`, затем открыть
`https://api.telegram.org/bot<ТОКЕН>/getUpdates` и взять `"from":{"id":...}`.
Кому какой — по колонке `author` в таблице `messages`:

```sql
select author, count(*) from public.messages group by author;
```

`USER_1_AUTHOR=a` должен смотреть на того, кто пишет как `a`, иначе уведомления
будут приходить самому автору.

`TG_BOT_TOKEN` и `WEBHOOK_SECRET` — секреты; в репозитории их нет и быть не
должно.

## 3. Проверка

Откройте адрес функции в браузере (это GET, он же health-check):

```json
{"ok":true,"service":"tg-notify","runtime":"supabase-edge","version":"v49","url":"/functions/v1/tg-notify"}
```

Если пришло `401 Missing authorization header` — включена проверка JWT, см. шаг
1.6. Если `500 {"error":"misconfigured","missing":[...]}` — не хватает секретов
из шага 2.

Ручной вызов вебхука:

```bash
curl -X POST https://<project-ref>.supabase.co/functions/v1/tg-notify \
  -H "content-type: application/json" \
  -H "x-webhook-secret: $WEBHOOK_SECRET" \
  -d '{"type":"INSERT","record":{"author":"b","body":"тест"}}'
```

Ответ `{"ok":true,"kind":"text","sent":true,"messageId":123}` означает, что
сообщение ушло в Telegram.

## 4. Подключить Database Webhook

1. **Database → Webhooks → Create a new hook**.
2. Заполнить:

   | Поле | Значение |
   |---|---|
   | Name | `tg-notify` |
   | Table | `public.messages` |
   | Events | **Insert** (только Insert) |
   | Type | **HTTP Request** |
   | Method | `POST` |
   | URL | `https://<project-ref>.supabase.co/functions/v1/tg-notify` |
   | HTTP Headers | `Content-Type: application/json`<br>`x-webhook-secret: <тот же WEBHOOK_SECRET>` |

3. **Create webhook**. Supabase включит `pg_net` сам.

Написать сообщение из приложения — в Telegram должно прийти «Пришло сообщение»
с кнопкой «Открыть Чай». Написать три подряд — придёт одно, текст обновится на
«Пришло сообщение и ещё 2».

Логи: **Edge Functions → tg-notify → Logs** (там же видны ответы с причиной —
`chat not found`, `bot was blocked by the user`).

## Как функция себя ведёт

| Событие | Что придёт |
|---|---|
| обычное сообщение | «Пришло сообщение» |
| фото, альбом, замороженная тема | «Пришло фото» |
| заметка «мимо полотна» (`reactions.__aside === true`) | «Заметка мимо полотна» |
| `author` не из пары | ничего, `{"skipped":"unknown_author"}` |
| у получателя нет `USER_x_TG_ID` | ничего, `{"skipped":"no_recipient"}` |
| попало в `QUIET_HOURS` | ничего, `{"skipped":"quiet_hours"}` |
| второе сообщение в течение 45 с | новое не шлётся, первое правится на «…и ещё N» |

Склейка живёт в памяти изолята (`Map` по Telegram ID получателя), окно 45
секунд, правка не чаще раза в 8 секунд. Изолят может быть перезапущен или
запрос может попасть в другой экземпляр — тогда просто придёт ещё одно
уведомление: ничего не теряется, лишних таблиц и секретов не нужно. Если нужна
строгая склейка на нескольких экземплярах — это единственное место, которое
стоит перенести в таблицу.

## Отличия от Cloudflare-версии (`worker/tg-notify.js`)

| | Worker | Edge Function |
|---|---|---|
| Склейка | Cache API (общий для всех изолятов) | память изолята (best-effort) |
| Health | GET `/health` или `/` | любой GET |
| Запуск | `wrangler deploy` | панель → Via Editor → Deploy |
| Секреты | `wrangler secret put` | Project Settings → Edge Functions → Secrets |

Логика, тексты, проверки и формат ответов совпадают.

## Тест

```bash
deno test --allow-env --allow-net supabase/functions/tg-notify/
```

7 тестов, 24 проверки: секрет, типы сообщений, склейка, тихие часы, пропуски,
недоступный Telegram. Подменяется только `api.telegram.org` — код функции
настоящий. `deno lint` проходит чисто; `deno fmt` не гоняем, потому что в
проекте одинарные кавычки.

## Если не работает

| Симптом | Причина |
|---|---|
| `401 Missing authorization header` | включена проверка JWT — выключить или добавить `Authorization: Bearer <anon key>` в вебхук |
| `401 forbidden` | `WEBHOOK_SECRET` в секретах и в заголовке вебхука различаются |
| `500 {"error":"misconfigured"}` | не задан секрет, в ответе есть список `missing` |
| `{"ok":true,"skipped":"unknown_author"}` | `USER_1_AUTHOR`/`USER_2_AUTHOR` не совпадают с `record.author` |
| `{"ok":true,"skipped":"no_recipient"}` | пустой Telegram ID у получателя |
| `{"sent":false,"error":"chat not found"}` | человек не нажимал `/start` или ID неверный |
| `{"sent":false,"error":"bot was blocked by the user"}` | бот заблокирован — разблокировать в Telegram |
| ничего не приходит, ошибок нет | вебхук слушает не те события (нужен **Insert**) или сработали `QUIET_HOURS` |
| приходит только первое сообщение из серии | так и задумано: окно склейки 45 с |

Отключить: **Database → Webhooks** → выключить или удалить хук. Функцию можно
оставить — без вызовов она ничего не делает.
