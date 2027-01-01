
# Spyders Chat Anti-Fraud MVP

MVP состоит из статического фронтенда для GitHub Pages и лёгкого Node/Fastify-сервера для Render.

## Дерево проекта

```text
frontend/
  index.html
  styles.css
  app.js
  config.js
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
