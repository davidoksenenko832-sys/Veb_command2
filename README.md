
# Spyders Chat Anti-Fraud MVP

MVP состоит из статического фронтенда для GitHub Pages и лёгкого Node/Fastify-сервера для Render.

Cloudflare-версия размещает тот же статический фронтенд, документацию и панель статуса на Cloudflare Pages; API и Telegram webhook работают в Pages Functions (Workers runtime), а состояние и журнал — в D1. GitHub Pages + Render сохраняются как rollback, пока Cloudflare не настроен.

## Дерево проекта

```text
frontend/
  index.html
  docs/
  status/
  styles.css
  app.js
  config.js
functions/
  api/[[path]].js
cloudflare/
  migrations/0001_initial.sql
wrangler.toml
backend/
  src/
    server.js
    storage.js
    risk.js
    captcha.js
    circuit.js
  test/
    risk.test.js
  package.json
  .env.example
  render.env.example
render.yaml
README.md
```

## Переменные окружения backend

| Переменная | Назначение |
|---|---|
| `PORT` | Порт Render, по умолчанию `10000` |
| `ALLOWED_ORIGIN` | Единственный разрешённый GitHub Pages origin |
| `CORS_ALLOWED_ORIGINS` | Дополнительные точные origins через запятую |
| `TRUST_PROXY` | Доверять прокси-заголовкам; на Render оставьте `true` |
| `TURNSTILE_SECRET` | Серверный секрет Cloudflare Turnstile |
| `CAPTCHA_DISABLED` | Только для локальной разработки: `true` отключает проверку |
| `CLUSTER_SALT` | Длинный случайный секрет для HMAC cluster_id |
| `DATABASE_URL` | PostgreSQL URL; включает постоянное KV-хранилище и журнал событий |
| `AUDIT_RETENTION_DAYS` | Сколько дней хранить журнал (1–3650, по умолчанию 30) |
| `REDIS_URL` | Redis/Valkey URL, если PostgreSQL не настроен |
| `SNAPSHOT_PATH` | Альтернатива локальному JSON-снапшоту |
| `TELEGRAM_SERVICE_ACCOUNTS` | Telegram ID служебных аккаунтов через запятую |
| `TELEGRAM_WEBHOOK_SECRET` | Общий секрет заголовка webhook бота |

Секреты не помещаются во `frontend/config.js`. Публичными остаются только URL backend и Turnstile site key.

## Данные аккаунта

Поля `ageDays`, `reports` и `spamFlags` во фронтенде демонстрируют контракт. Для production они должны приходить серверу от Telegram-бота или сервера Telegram API по проверенному идентификатору. Не считайте query-параметры браузера достоверными.

## Деплой GitHub Pages

Проект уже содержит workflow `.github/workflows/deploy-pages.yml`. Он публикует папку `frontend` при push в `main` и поддерживает ручной запуск через `Actions → Deploy GitHub Pages → Run workflow`.

1. В настройках репозитория включите Pages с веткой `main` или GitHub Actions.
2. В `frontend/config.js` задайте HTTPS URL Render-сервиса и Turnstile site key.
3. Укажите точный origin страницы в `ALLOWED_ORIGIN`.
4. При публикации через Actions публикуйте папку `frontend` как корень сайта.

## Перенос сайта и API на Cloudflare Pages + D1

Pages Functions работают на Workers runtime, поэтому отдельный сервер Render для API не нужен. Существующий GitHub Pages/Render сайт останется доступен для отката; Cloudflare Pages получит отдельный адрес `https://spyders-chat.pages.dev`.

### Однократная настройка

1. В Cloudflare создай D1 database с именем `spyders-antifraud`.
2. В GitHub → Settings → Secrets and variables → Actions добавь repository secrets:
   - `CLOUDFLARE_API_TOKEN` — API token с правами Pages: Edit, Workers Scripts: Edit, D1: Read/Write.
   - `CLOUDFLARE_ACCOUNT_ID`.
   - `CLOUDFLARE_D1_DATABASE_ID` — UUID созданной D1 базы.
3. Запусти GitHub Actions → **Deploy Cloudflare Pages** → **Run workflow**. Workflow создаст Pages project `spyders-chat`, применит D1 migration и опубликует сайт.
4. В Cloudflare Pages → Settings → Variables and Secrets → Production добавь:
   - `CLUSTER_SALT` — случайный длинный секрет;
   - `TURNSTILE_SECRET` — secret именно того Turnstile widget, чей public site key находится в `frontend/config.js`;
   - `TELEGRAM_BOT_TOKEN` — актуальный токен бота;
   - `TELEGRAM_WEBHOOK_SECRET` — случайная строка из букв, цифр, `_` и `-`;
   - `TELEGRAM_SERVICE_ACCOUNTS` — необязательно, ID через запятую;
   - `DATACENTER_ASNS` — необязательно, доверенный список ASN через запятую.
5. В Turnstile widget разреши hostname `spyders-chat.pages.dev` (и старый `davidoksenenko832-sys.github.io`, пока используешь старую страницу).
6. После добавления переменных повторно запусти workflow. Следующие push в `main` будут деплоиться автоматически.

`wrangler.toml` содержит публичные настройки и placeholder D1 ID. Workflow заменяет placeholder на `CLOUDFLARE_D1_DATABASE_ID` только в своей среде выполнения. Секреты не коммитятся. Если подключишь собственный домен вместо `*.pages.dev`, добавь его hostname в `CLOUDFLARE_PAGES_HOSTNAMES` в `frontend/config.js`, чтобы фронтенд выбрал same-origin Pages API.

### Проверка и Telegram webhook

- Главная: `https://spyders-chat.pages.dev/`
- Документация: `https://spyders-chat.pages.dev/docs/`
- Статус API/D1/CAPTCHA/Telegram: `https://spyders-chat.pages.dev/status/`
- Health endpoint: `https://spyders-chat.pages.dev/api/ping`

Для одноразовой регистрации Telegram webhook вызови локально, подставив secret из Cloudflare Pages Environment (не отправляй его в чат):

```bash
curl -X POST \
  -H "X-Telegram-Setup-Secret: <TELEGRAM_WEBHOOK_SECRET>" \
  https://spyders-chat.pages.dev/api/telegram/setup
```

Webhook endpoint будет `https://spyders-chat.pages.dev/api/telegram/webhook`; join moderation требует, чтобы бот был администратором с правом Restrict members. D1 audit удаляет записи старше `AUDIT_RETENTION_DAYS` во время записи следующего audit event. Без подключённых GitHub secrets Cloudflare workflow пропускает deploy и не мешает прежнему GitHub Pages deploy.

## Деплой Render

1. Создайте Web Service с root directory `backend`, Runtime `Node`.
2. Build command: `npm ci`.
3. Start command: `npm start`.
4. Задайте переменные окружения из `.env.example`.
5. Для сохранения кластеров и аудита подключите managed PostgreSQL и задайте `DATABASE_URL` в Render → Environment. Подойдёт PostgreSQL-подключение от Supabase или Neon с TLS (`sslmode=require`). PostgreSQL имеет приоритет над `REDIS_URL`. Без `DATABASE_URL` остаются Redis, JSON-снапшот или память. На Free Tier Render локальный JSON не переживает уничтожение инстанса.
6. Прокси заголовки используются для IP/ASN/страны.

Готовый шаблон сервиса находится в `render.yaml`. Секреты и `DATABASE_URL` задавайте в Render Dashboard, не коммитьте их в YAML или репозиторий.

При заданном `DATABASE_URL` сервер автоматически создаёт таблицы при старте. PostgreSQL-журнал хранит время события, тип, результат, risk score, страну, cluster hash и HMAC-хэш Telegram ID. Он не сохраняет IP, сырые отпечатки браузера, CAPTCHA-токены или исходный Telegram ID. Записи старше `AUDIT_RETENTION_DAYS` удаляются при старте и затем ежедневно. Без PostgreSQL события остаются только в stdout/platform logs и не записываются в постоянный audit table.

## Telegram-бот и Mini App

Бот обрабатывает `/start` и `/app` в личных сообщениях, показывает кнопку запуска Mini App и ссылку на чат. При добавлении бота в группу он отправляет ссылку на запуск бота в личке. Новых участников бот ограничивает до проверки; после успешной проверки из Telegram Mini App восстанавливает стандартные права чата. На сайте также можно пройти обычную веб-проверку. Если Mini App запущен в Telegram, сервер проверяет подпись `initData` и использует только подписанный ID пользователя. При старте Render-сервис автоматически вызывает Telegram `setWebhook`, используя переменные окружения.

1. Создайте бота через [@BotFather](https://t.me/BotFather), добавьте его в группу и назначьте администратором с правом ограничивать участников. Новая проверка ограничивает отправку сообщений максимум на 24 часа; после успешной проверки из Telegram Mini App восстанавливаются стандартные права группы.
2. В Render задайте `TELEGRAM_BOT_TOKEN` (новый токен из BotFather) и `TURNSTILE_SECRET`. `TELEGRAM_MINI_APP_URL`, `TELEGRAM_WEBHOOK_URL` и `ALLOWED_ORIGIN` уже заполнены в Blueprint.
3. Сгенерируйте `TELEGRAM_WEBHOOK_SECRET` локально командой `openssl rand -hex 32` и добавьте его в Render. При следующем старте приложение само установит webhook с обновлениями `message` и `my_chat_member`.
4. Не публикуйте токен бота или webhook secret. Если бот/секрет уже публиковали, сначала отзовите/замените их в BotFather/Render.

## API и webhook Telegram

- `GET /ping` — warm-up.
- `POST /verify` — проверка капчи и risk/action.
- `POST /appeal` — повторная проверка и сравнение с banned cluster.
- `POST /telegram/webhook` — входящий Telegram Bot API webhook.
- `POST /webhook/telegram` — `mute`, `unmute` или `ban_cluster`.

Пример mute:

```json
{
  "action": "mute",
  "chatId": "-100123",
  "accountId": "42",
  "until": "2026-01-31T12:00:00Z"
}
```

Передавайте заголовок `X-Telegram-Bot-Secret: <TELEGRAM_WEBHOOK_SECRET>`.

## Локальный запуск

```bash
cd backend
npm ci
cp .env.example .env
npm start

# Второй терминал
cd frontend
python3 -m http.server 4173
```

Для локального теста временно установите `CAPTCHA_DISABLED=true`. Не используйте этот режим в production.

## Тест-кейс: 6 спамеров

1. Запустите backend и frontend.
2. Исключите тестовые аккаунты из `TELEGRAM_SERVICE_ACCOUNTS`.
3. Для шести аккаунтов из одной сети отправьте `/verify` с одинаковыми `telemetry`, разными `token` и идентификаторами, а также `ageDays=1`, `reports=4`, `spamFlags=1`.
4. Первые пять проверок должны вернуть `action: "limit"`.
5. Шестая проверка должна вернуть `action: "cluster_ban"`.
6. Повтор того же `token` должен вернуть тот же ответ без нового зачёта.
7. На фронтенде откройте апелляцию. Совпадение fingerprint/network/ASN с забаненным cluster должно вернуть HTTP 403 с `action: "bot_farm"`.
8. Служебный аккаунт с ID из `TELEGRAM_SERVICE_ACCOUNTS` должен вернуть `action: "allow"` и `whitelisted: true`.

Unit-тесты:

```bash
cd backend
npm test
```
