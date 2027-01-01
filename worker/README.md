# Уведомления в Telegram

> Тот же обработчик есть в виде **Supabase Edge Function** —
> `supabase/functions/tg-notify/`: деплой прямо в панели Supabase, без CLI и без
> Cloudflare. Логика, тексты и формат ответов совпадают; отличается только
> механизм склейки (там память изолята вместо Cache API).

Схема:

```
Сообщение в приложении
  → строка INSERT в public.messages (Supabase)
    → Database Webhook (HTTP POST, заголовок x-webhook-secret)
      → Cloudflare Worker (worker/tg-notify.js)
        → Telegram Bot API sendMessage → второму человеку
```

Воркер не пересылает текст сообщения. Наружу уходит только факт: «Пришло
сообщение», «Пришло фото» или «Заметка мимо полотна», плюс кнопка «Открыть Чай»
со ссылкой на приложение.

Секретов в репозитории нет. Токен бота, Telegram ID и общий секрет живут только
в Secrets воркера.

## Что понадобится

| Что | Где взять |
|---|---|
| `TG_BOT_TOKEN` | @BotFather → ваш бот → API Token (уже создан) |
| `USER_1_TG_ID`, `USER_2_TG_ID` | числовые ID (см. ниже), не `@username`. Необязательны: без ID у одного из двоих ему просто не шлётся |
| `WEBHOOK_SECRET` | придумать длинную строку, например `openssl rand -hex 24` |
| `APP_URL` | адрес приложения, например `https://tea-for-two.pages.dev` |
| `USER_1_AUTHOR`, `USER_2_AUTHOR` | значения колонки `author`: обычно `a` и `b` |

Обе уже нажали `/start` у бота — это обязательное условие: бот не может написать
первым.

### Как узнать Telegram ID

1. Отправьте боту любое сообщение (или `/start`).
2. Откройте в браузере:

   ```
   https://api.telegram.org/bot<ТОКЕН>/getUpdates
   ```

3. В ответе найдите `"from":{"id":123456789,...}` — это и есть ID. Первый
   `id` — тот, кто писал; попросите второго человека тоже написать боту и
   посмотрите второй `id`.

Альтернатива: написать боту @userinfobot — он отвечает своим ID.

### Кто есть кто в базе

Колонка `messages.author` хранит `a` или `b` (это `identity` устройства):

```sql
-- посмотреть, кто писал последним и под каким author
select author, count(*) from public.messages group by author;
```

Сопоставьте: `USER_1_AUTHOR=a` → `USER_1_TG_ID=<ID того, кто пишет как a>`.
Если перепутать, уведомления будут приходить тому же человеку, кто написал.

## Вариант 1. Отдельный воркер (проще)

```bash
cd worker
npm install -g wrangler        # если ещё не стоит
wrangler login

wrangler deploy                # создаст воркер tg-notify

wrangler secret put TG_BOT_TOKEN
wrangler secret put WEBHOOK_SECRET
wrangler secret put USER_1_TG_ID
wrangler secret put USER_2_TG_ID
wrangler secret put APP_URL

# это не секреты, но и не код — кладём переменными:
wrangler secret put USER_1_AUTHOR     # a
wrangler secret put USER_2_AUTHOR     # b
# необязательно:
wrangler secret put QUIET_HOURS       # 23:00-08:00 Europe/Moscow
```

Адрес воркера после деплоя: `https://tg-notify.<аккаунт>.workers.dev`.

Проверка, что он живой:

```bash
curl https://tg-notify.<аккаунт>.workers.dev/health
# {"ok":true,"service":"tg-notify","version":"v49"}
```

`/health` отвечает только на GET; POST на любой путь — это вебхук, поэтому URL в
Supabase можно указывать и корнем, и с путём `/tg-notify`.

`wrangler.toml` в этой папке уже настроен (`main = "tg-notify.js"`), менять в нём
ничего не нужно.

## Вариант 2. Встроить в существующий прокси-воркер

Если не хочется второго воркера — возьмите `embed-in-proxy.js`: там один маршрут
`/tg-notify`, который вызывает `tgNotify.fetch(request, env, ctx)`. Секреты
пропишите в тот же воркер (`wrangler secret put ... --name tea-proxy`), URL
вебхука будет `https://tea-proxy.<аккаунт>.workers.dev/tg-notify`.

## Подключение Database Webhook в Supabase

1. Supabase Dashboard → ваш проект → **Database** → **Webhooks** →
   **Create a new hook**.
2. Заполните:

   | Поле | Значение |
   |---|---|
   | Name | `tg-notify` |
   | Table | `public.messages` |
   | Events | **Insert** (только Insert) |
   | Type | **HTTP Request** |
   | Method | `POST` |
   | URL | `https://tg-notify.<аккаунт>.workers.dev` |
   | HTTP Headers | `Content-Type: application/json`<br>`x-webhook-secret: <тот же WEBHOOK_SECRET>` |

3. **Create webhook**. Supabase создаст триггер на `pg_net` — расширение
   включается само.

Тело запроса Supabase:

```json
{
  "type": "INSERT",
  "table": "messages",
  "schema": "public",
  "record": { "id": "...", "author": "b", "body": "...", "image": "", "reactions": {} },
  "old_record": null
}
```

Воркер берёт `record.author`, находит пару и шлёт уведомление **второму**
человеку. Всё остальное (`body`, тексты) игнорируется.

## Проверка

1. `wrangler tail tg-notify` — смотреть логи в реальном времени.
2. Напишите сообщение из приложения со второго устройства (или вставьте строку
   в таблицу через SQL Editor):

   ```sql
   insert into public.messages (id, topic_id, author, body, ts)
   values (gen_random_uuid(), '<id темы>', 'b', 'проверка', extract(epoch from now())::bigint * 1000);
   ```

3. В Telegram должно прийти «Пришло сообщение» с кнопкой «Открыть Чай».
4. Если написать три сообщения подряд — придёт одно, а текст обновится на
   «Пришло сообщение и ещё 2».

Ручная проверка самого воркера без Supabase:

```bash
curl -X POST https://tg-notify.<аккаунт>.workers.dev \
  -H "content-type: application/json" \
  -H "x-webhook-secret: $WEBHOOK_SECRET" \
  -d '{"type":"INSERT","record":{"author":"b","body":"тест"}}'
```

Тест самого воркера — без сети, без секретов, без установки зависимостей:

```bash
node worker/tg-notify.test.mjs
```

Он поднимает локальную заглушку вместо `api.telegram.org` и прогоняет реальный
код из `tg-notify.js`: секрет, типы сообщений, склейку, тихие часы.

## Как воркер себя ведёт

| Событие | Что придёт |
|---|---|
| обычное сообщение | «Пришло сообщение» |
| фото (одно или альбом), замороженная тема | «Пришло фото» |
| заметка «мимо полотна» (`reactions.__aside === true`) | «Заметка мимо полотна» |
| `author` не совпал ни с одним из пары | ничего, ответ `{"skipped":"unknown_author"}` |
| второй человек не задан (`USER_2_TG_ID` пустой) | ничего, `{"skipped":"no_recipient"}` |
| попало в `QUIET_HOURS` | ничего, `{"skipped":"quiet_hours"}` |
| второе сообщение в течение 45 с | новое не шлётся, первое правится на «…и ещё N» |

Антиспам: состояние склейки лежит в Cache API (`caches.default`) 5 минут. Окно
45 секунд, правка не чаще раза в 8 секунд — Telegram не любит частые
`editMessageText`. Ключ кэша — ID получателя, поэтому у каждого человека своё
окно.

Тихие часы: `QUIET_HOURS="23:00-08:00"` (по UTC) или
`"23:00-08:00 Europe/Moscow"`. Окно может переходить через полночь.

## Безопасность

- `x-webhook-secret` проверяется сравнением без раннего выхода; без заголовка
  воркер отвечает `401`.
- Секреты не попадают ни в код, ни в логи: в ответах только `ok` и причина
  пропуска, токен нигде не печатается.
- Текст сообщения наружу не уходит — только тип. Даже если перехватить
  уведомление, содержимого переписки в нём нет.
- Кнопка «Открыть Чай» ведёт на `APP_URL`; сам `APP_URL` — обычная ссылка, но
  приложение всё равно просит вход.

## Если не работает

| Симптом | Причина |
|---|---|
| `401 forbidden` в логах Supabase | `WEBHOOK_SECRET` в воркере и в заголовке вебхука различаются |
| `{"error":"misconfigured"}` | не хватает секрета — в ответе есть список `missing` |
| `{"ok":true,"skipped":"unknown_author"}` | `USER_1_AUTHOR`/`USER_2_AUTHOR` не совпадают с `record.author` |
| `{"ok":true,"skipped":"no_recipient"}` | пустой Telegram ID у получателя |
| `{"sent":false,"error":"chat not found"}` | человек не нажимал `/start` или ID неверный |
| `{"sent":false,"error":"Forbidden: bot was blocked by the user"}` | бот заблокирован — разблокировать в Telegram |
| ничего не приходит, ошибок нет | вебхук слушает не те события (нужен **Insert**), либо `QUIET_HOURS` |
| приходит только первое сообщение из серии | так и задумано: окно склейки 45 с |

Отключить: Supabase → Database → Webhooks → выключить или удалить хук. Воркер
можно оставить — без вызовов он ничего не делает.

## Стоимость

Free-план Cloudflare Workers: 100 000 запросов в сутки. Один вебхук — один
запрос, так что лимит недостижим для переписки на двоих.
