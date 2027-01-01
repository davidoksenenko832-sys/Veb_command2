import Fastify from "fastify";
import cors from "@fastify/cors";
import crypto from "node:crypto";
import { JsonSnapshotStorage, MemoryStorage, PostgresStorage, RedisStorage } from "./storage.js";
import { buildClusterId, riskScore } from "./risk.js";
import { verifyCaptcha } from "./captcha.js";
import { applyCircuit } from "./circuit.js";
import { registerTelegramWebhook, verifyTelegramWebAppInitData } from "./telegram.js";

const port = Number(process.env.PORT || 10000);
const pagesOrigin = "https://davidoksenenko832-sys.github.io";
const defaultOrigin = process.env.ALLOWED_ORIGIN || pagesOrigin;
const allowedOrigins = new Set([
  pagesOrigin,
  defaultOrigin,
  ...(process.env.CORS_ALLOWED_ORIGINS || "").split(",").map((v) => v.trim()).filter(Boolean)
]);
const captchaEnabled = String(process.env.CAPTCHA_DISABLED || "false").toLowerCase() !== "true";
const clusterSalt = process.env.CLUSTER_SALT || "development-salt-change-me";
const miniAppUrl = process.env.TELEGRAM_MINI_APP_URL || "https://davidoksenenko832-sys.github.io/Veb_command2/";
const telegramChatUrl = "https://t.me/spydersch";
const app = Fastify({ trustProxy: String(process.env.TRUST_PROXY || "true").toLowerCase() === "true" });

const storage = process.env.DATABASE_URL
  ? new PostgresStorage(process.env.DATABASE_URL, Number(process.env.AUDIT_RETENTION_DAYS || 30))
  : process.env.REDIS_URL
    ? new RedisStorage(process.env.REDIS_URL)
    : process.env.SNAPSHOT_PATH
      ? new JsonSnapshotStorage(process.env.SNAPSHOT_PATH)
      : new MemoryStorage();
if (typeof storage.initialize === "function") await storage.initialize();
if (typeof storage.load === "function") await storage.load();
let telegramUsername;

async function writeAudit(event) {
  if (typeof storage.appendAudit === "function") {
    await storage.appendAudit(event);
    return;
  }
  app.log.info({ audit: event }, "antifraud audit event");
}

function subjectHash(id) {
  return id ? crypto.createHmac("sha256", clusterSalt).update(String(id)).digest("hex") : null;
}

async function telegramApi(method, payload) {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!botToken) throw new Error("TELEGRAM_BOT_TOKEN is not configured");
  const response = await fetch(`https://api.telegram.org/bot${botToken}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10000)
  });
  const result = await response.json();
  if (!response.ok || !result.ok) {
    throw new Error(`Telegram ${method} failed: ${result.description || response.status}`);
  }
  return result.result;
}

async function getBotUsername() {
  if (!telegramUsername) {
    const bot = await telegramApi("getMe", {});
    if (!bot.username) throw new Error("Telegram bot username is unavailable");
    telegramUsername = bot.username;
  }
  return telegramUsername;
}

function pendingMembershipPrefix(userId) {
  return `pending-membership:${userId}:`;
}

async function releasePendingMemberships(userId) {
  const prefix = pendingMembershipPrefix(userId);
  const memberships = await storage.list(prefix);
  for (const membership of memberships) {
    const chat = await telegramApi("getChat", { chat_id: membership.chatId });
    if (!chat.permissions) {
      throw new Error(`Default chat permissions unavailable for chat ${membership.chatId}`);
    }
    await telegramApi("restrictChatMember", {
      chat_id: membership.chatId,
      user_id: Number(userId),
      permissions: chat.permissions,
      use_independent_chat_permissions: true
    });
    await storage.delete(`${prefix}${membership.chatId}`);
    await writeAudit({
      eventType: "member_unrestricted",
      outcome: "verified",
      subjectHash: subjectHash(userId)
    });
  }
}

async function markTelegramVerified(userId) {
  await releasePendingMemberships(userId);
  await storage.set(`verified:${userId}`, { expiresAt: Date.now() + 86400000 });
}

await app.register(cors, {
  origin(origin, callback) {
    callback(null, Boolean(origin && allowedOrigins.has(origin)));
  },
  methods: ["GET", "POST", "OPTIONS"],
  allowedHeaders: ["content-type", "x-telegram-bot-secret"]
});

app.addHook("onClose", async () => {
  if (typeof storage.close === "function") await storage.close();
});

if (storage instanceof PostgresStorage) {
  const cleanupTimer = setInterval(() => {
    storage.cleanupAudit().catch((error) => app.log.error({ err: error }, "database cleanup failed"));
  }, 24 * 60 * 60 * 1000);
  cleanupTimer.unref();
}

function ipFrom(request) {
  const headers = request.headers;
  const candidate =
    headers["cf-connecting-ip"] ||
    headers["fly-client-ip"] ||
    headers["x-real-ip"] ||
    (String(headers["x-forwarded-for"] || "").split(",")[0].trim());
  return String(candidate || request.ip || "0.0.0.0").slice(0, 64);
}

function proxyContext(request) {
  const headers = request.headers;
  return {
    ip: ipFrom(request),
    asn: String(headers["x-asn"] || "unknown").slice(0, 80),
    country: String(headers["cf-ipcountry"] || headers["x-vercel-ip-country"] || headers["x-country-code"] || "").toUpperCase().slice(0, 2)
  };
}

function whitelist(account) {
  const ids = (process.env.TELEGRAM_SERVICE_ACCOUNTS || "").split(",").map((v) => v.trim()).filter(Boolean);
  return account?.id && ids.includes(String(account.id));
}

function accountKey(token) {
  return `account:${crypto.createHash("sha256").update(String(token)).digest("hex")}`;
}

function countryMessage(country) {
  const messages = {
    RU: "Апелляция отклонена: отпечаток попал в уже забаненную сетевую группу «бот-фабрика».",
    UA: "Апеляція відхилена: відбиток потрапив до мережевої групи «ботофабрика».",
    BY: "Апеляцыя адхілена: адбітак трапіў у сеткавую групу «бот-фабрыка».",
    US: "Appeal denied: this fingerprint matches a previously restricted bot-farm cluster."
  };
  return messages[country] || "Апелляция отклонена: отпечаток совпадает с забаненной сетью.";
}

function miniAppAccount(initData, reply) {
  if (initData === undefined || initData === null || initData === "") return null;
  if (typeof initData !== "string") {
    reply.code(401).send({ error: "invalid_telegram_init_data", message: "Данные Telegram недействительны." });
    return undefined;
  }
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!botToken) {
    reply.code(503).send({ error: "telegram_not_configured", message: "Telegram Mini App пока не настроен." });
    return undefined;
  }
  const user = verifyTelegramWebAppInitData(initData, botToken);
  if (!user) {
    reply.code(401).send({ error: "invalid_telegram_init_data", message: "Данные Telegram устарели или недействительны." });
    return undefined;
  }
  return { id: user.id };
}

app.get("/ping", async () => ({ status: "warm", service: "spyders-antifraud", now: new Date().toISOString() }));

app.post("/verify", async (request, reply) => {
  const body = request.body || {};
  if (!body.token || !body.telemetry) {
    return reply.code(400).send({ error: "invalid_request", message: "Не указан токен или телеметрия." });
  }
  const telegramAccount = miniAppAccount(body.initData, reply);
  if (telegramAccount === undefined) return;
  const account = telegramAccount || undefined;

  const idemIdentity = `${body.token}|${telegramAccount?.id || "web"}`;
  const idemKey = `idem:verify:${crypto.createHash("sha256").update(idemIdentity).digest("hex")}`;
  const cached = await storage.get(idemKey);
  if (cached) {
    if (cached.action === "allow" && telegramAccount) {
      await markTelegramVerified(telegramAccount.id);
    }
    return reply.code(200).send(cached);
  }

  if (!await verifyCaptcha(body.captchaToken, ipFrom(request), captchaEnabled)) {
    return reply.code(400).send({ error: "captcha_failed", message: "Капча не пройдена." });
  }

  const proxy = proxyContext(request);
  const clusterId = buildClusterId({ telemetry: body.telemetry, ...proxy, salt: clusterSalt });
  const clusterKey = `cluster:${clusterId}`;
  const cluster = await storage.get(clusterKey) || {
    clusterId,
    ttlUntil: Date.now() + 24 * 60 * 60 * 1000,
    spamAccounts: [],
    limitedAccounts: [],
    banned: false
  };

  if (cluster.ttlUntil < Date.now()) {
    cluster.spamAccounts = [];
    cluster.limitedAccounts = [];
    cluster.banned = false;
    cluster.ttlUntil = Date.now() + 24 * 60 * 60 * 1000;
  }

  if (whitelist(account)) {
    const result = { action: "allow", whitelisted: true, clusterId, risk: 0 };
    if (telegramAccount) {
      await markTelegramVerified(telegramAccount.id);
    }
    await writeAudit({
      eventType: "verification",
      outcome: result.action,
      clusterId,
      risk: result.risk,
      country: proxy.country || null,
      subjectHash: subjectHash(telegramAccount?.id)
    });
    await storage.set(idemKey, result);
    return result;
  }

  const accountKeyValue = accountKey(account?.id || body.token);
  const score = riskScore({ ...proxy, account, knownIp: cluster.spamAccounts.length > 0 });
  const spam = score >= 50;

  if (spam) applyCircuit(cluster, accountKeyValue);

  await storage.set(clusterKey, cluster);

  const action = cluster.banned ? "cluster_ban" : cluster.spamAccounts.length > 0 ? "limit" : "allow";
  const result = {
    action,
    clusterId,
    risk: score,
    clusterSpamCount: cluster.spamAccounts.length,
    country: proxy.country || null
  };
  if (result.action === "allow" && telegramAccount) {
    await markTelegramVerified(telegramAccount.id);
  }
  await writeAudit({
    eventType: "verification",
    outcome: result.action,
    clusterId,
    risk: score,
    country: proxy.country || null,
    subjectHash: subjectHash(telegramAccount?.id)
  });
  await storage.set(idemKey, result);
  return result;
});

app.post("/appeal", async (request, reply) => {
  const body = request.body || {};
  if (!body.token || !body.telemetry) {
    return reply.code(400).send({ error: "invalid_request", message: "Недостаточно данных для апелляции." });
  }
  const telegramAccount = miniAppAccount(body.initData, reply);
  if (telegramAccount === undefined) return;
  const account = telegramAccount || undefined;
  if (!await verifyCaptcha(body.captchaToken, ipFrom(request), captchaEnabled)) {
    return reply.code(400).send({ error: "captcha_failed", message: "Капча не пройдена." });
  }
  if (whitelist(account)) {
    return { allowed: true, message: "Служебный аккаунт: апелляция принята." };
  }

  const proxy = proxyContext(request);
  const clusterId = buildClusterId({ telemetry: body.telemetry, ...proxy, salt: clusterSalt });
  const cluster = await storage.get(`cluster:${clusterId}`);
  if (cluster?.banned) {
    await writeAudit({
      eventType: "appeal",
      outcome: "bot_farm",
      clusterId,
      country: proxy.country || null,
      subjectHash: subjectHash(telegramAccount?.id)
    });
    return reply.code(403).send({
      allowed: false,
      action: "bot_farm",
      message: countryMessage(proxy.country)
    });
  }
  await writeAudit({
    eventType: "appeal",
    outcome: "manual_review",
    clusterId,
    country: proxy.country || null,
    subjectHash: subjectHash(telegramAccount?.id)
  });
  return { allowed: true, action: "manual_review", message: "Апелляция принята к ручной проверке." };
});

app.post("/telegram/webhook", async (request, reply) => {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const webhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!botToken || !webhookSecret) {
    return reply.code(503).send({ error: "telegram_bot_not_configured" });
  }
  if (request.headers["x-telegram-bot-api-secret-token"] !== webhookSecret) {
    return reply.code(401).send({ error: "unauthorized" });
  }

  const sendBotStartLink = async (chatId) => {
    const username = await getBotUsername();
    await telegramApi("sendMessage", {
      chat_id: chatId,
      text: "Чтобы открыть мини-приложение, запусти бота в личных сообщениях.",
      reply_markup: {
        inline_keyboard: [[{
          text: "Открыть бота",
          url: `https://t.me/${username}?start=app`
        }]]
      }
    });
  };

  const update = request.body || {};
  const membershipUpdate = update.my_chat_member;
  if (membershipUpdate && ["group", "supergroup"].includes(membershipUpdate.chat?.type)) {
    const oldStatus = membershipUpdate.old_chat_member?.status;
    const newStatus = membershipUpdate.new_chat_member?.status;
    if (!["member", "administrator"].includes(oldStatus) && ["member", "administrator"].includes(newStatus)) {
      await sendBotStartLink(membershipUpdate.chat.id);
    }
  }

  const message = update.message;
  if (message && ["group", "supergroup"].includes(message.chat?.type)) {
    for (const user of message.new_chat_members || []) {
      if (user.is_bot || whitelist({ id: String(user.id) })) continue;

      const userId = String(user.id);
      const chatId = String(message.chat.id);
      const verified = await storage.get(`verified:${userId}`);
      if (verified?.expiresAt > Date.now()) continue;

      const prefix = pendingMembershipPrefix(userId);
      await storage.set(`${prefix}${chatId}`, {
        userId,
        chatId,
        chatTitle: message.chat.title || "",
        joinedAt: Date.now()
      });
      await telegramApi("restrictChatMember", {
        chat_id: message.chat.id,
        user_id: user.id,
        permissions: {
          can_send_messages: false,
          can_send_audios: false,
          can_send_documents: false,
          can_send_photos: false,
          can_send_videos: false,
          can_send_video_notes: false,
          can_send_voice_notes: false,
          can_send_polls: false,
          can_send_other_messages: false,
          can_add_web_page_previews: false
        },
        until_date: Math.floor(Date.now() / 1000) + 86400,
        use_independent_chat_permissions: true
      });
      await writeAudit({
        eventType: "member_restricted",
        outcome: "pending_verification",
        subjectHash: subjectHash(userId)
      });
      await telegramApi("sendMessage", {
        chat_id: message.chat.id,
        text: `${user.first_name || "Новый участник"}, пройди проверку в Telegram-боте, чтобы писать в чате.`,
        reply_markup: {
          inline_keyboard: [[{
            text: "Открыть бота и пройти проверку",
            url: `https://t.me/${await getBotUsername()}?start=verify`
          }]]
        }
      });
    }
  }

  const text = typeof message?.text === "string" ? message.text.trim() : "";
  const command = text.split(/\s+/, 1)[0].split("@", 1)[0];
  if (message && ["/start", "/app"].includes(command)) {
    if (message.chat?.type === "private") {
      const pending = await storage.list(pendingMembershipPrefix(String(message.from.id)));
      await telegramApi("sendMessage", {
        chat_id: message.chat.id,
        text: pending.length
          ? "Ты временно ограничен в чате. Пройди проверку в мини-приложении, чтобы снять ограничение."
          : "Привет! Открой мини-приложение для проверки или перейди в чат Spyders.",
        reply_markup: {
          inline_keyboard: [
            [{ text: "Открыть мини-приложение", web_app: { url: miniAppUrl } }],
            [{ text: "Вступить в чат Spyders", url: telegramChatUrl }]
          ]
        }
      });
    } else {
      await sendBotStartLink(message.chat.id);
    }
  }

  return { ok: true };
});

app.post("/webhook/telegram", async (request, reply) => {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!secret || request.headers["x-telegram-bot-secret"] !== secret) {
    return reply.code(401).send({ error: "unauthorized" });
  }
  const body = request.body || {};
  const allowed = new Set(["mute", "unmute", "ban_cluster"]);
  if (!allowed.has(body.action)) {
    return reply.code(400).send({ error: "invalid_action" });
  }
  if ((body.action === "mute" || body.action === "ban_cluster") && !body.accountId && !body.clusterId) {
    return reply.code(400).send({ error: "target_required" });
  }

  if (body.action === "ban_cluster" && body.clusterId) {
    const cluster = await storage.get(`cluster:${body.clusterId}`) || { clusterId: body.clusterId, spamAccounts: [], limitedAccounts: [], ttlUntil: Date.now() + 86400000 };
    cluster.banned = true;
    await storage.set(`cluster:${body.clusterId}`, cluster);
  }
  if (body.action === "mute" && body.accountId) {
    await storage.set(`action:mute:${body.accountId}`, {
      active: true,
      chatId: body.chatId || null,
      until: body.until || null
    });
  }
  if (body.action === "unmute" && body.accountId) {
    await storage.set(`action:mute:${body.accountId}`, {
      active: false,
      chatId: body.chatId || null,
      until: null
    });
  }
  return {
    ok: true,
    action: body.action,
    chatId: body.chatId,
    accountId: body.accountId,
    clusterId: body.clusterId || null
  };
});

app.setErrorHandler((error, request, reply) => {
  request.log.error({ err: error }, "request failed");
  reply.code(error.statusCode || 500).send({ error: "internal_error", message: "Внутренняя ошибка сервиса." });
});

await app.listen({ port, host: "0.0.0.0" });

const telegramBotToken = process.env.TELEGRAM_BOT_TOKEN;
const telegramWebhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
const telegramWebhookUrl = process.env.TELEGRAM_WEBHOOK_URL;
if (telegramBotToken && telegramWebhookSecret && telegramWebhookUrl) {
  try {
    await registerTelegramWebhook(telegramBotToken, telegramWebhookUrl, telegramWebhookSecret);
    app.log.info("Telegram webhook registered");
  } catch (error) {
    app.log.error({ err: error }, "Telegram webhook registration failed");
  }
} else if (telegramBotToken || telegramWebhookSecret || telegramWebhookUrl) {
  app.log.warn("Telegram webhook not registered: set TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET, and TELEGRAM_WEBHOOK_URL");
}
