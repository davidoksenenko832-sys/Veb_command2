import Fastify from "fastify";
import cors from "@fastify/cors";
import crypto from "node:crypto";
import { JsonSnapshotStorage, MemoryStorage, RedisStorage } from "./storage.js";
import { buildClusterId, riskScore } from "./risk.js";
import { verifyCaptcha } from "./captcha.js";
import { applyCircuit } from "./circuit.js";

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
const app = Fastify({ trustProxy: String(process.env.TRUST_PROXY || "true").toLowerCase() === "true" });

const storage = process.env.REDIS_URL
  ? new RedisStorage(process.env.REDIS_URL)
  : process.env.SNAPSHOT_PATH
    ? new JsonSnapshotStorage(process.env.SNAPSHOT_PATH)
    : new MemoryStorage();
if (typeof storage.load === "function") await storage.load();

await app.register(cors, {
  origin(origin, callback) {
    callback(null, Boolean(origin && allowedOrigins.has(origin)));
  },
  methods: ["GET", "POST", "OPTIONS"],
  allowedHeaders: ["content-type", "x-telegram-bot-secret"]
});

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

app.get("/ping", async () => ({ status: "warm", service: "spyders-antifraud", now: new Date().toISOString() }));

app.post("/verify", async (request, reply) => {
  const body = request.body || {};
  if (!body.token || !body.telemetry) {
    return reply.code(400).send({ error: "invalid_request", message: "Не указан токен или телеметрия." });
  }

  const idemKey = `idem:verify:${body.token}`;
  const cached = await storage.get(idemKey);
  if (cached) return reply.code(200).send(cached);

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

  if (whitelist(body.account)) {
    const result = { action: "allow", whitelisted: true, clusterId, risk: 0 };
    await storage.set(idemKey, result);
    return result;
  }

  const accountKeyValue = accountKey(body.account?.id || body.token);
  const score = riskScore({ ...proxy, account: body.account, knownIp: cluster.spamAccounts.length > 0 });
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
  await storage.set(idemKey, result);
  return result;
});

app.post("/appeal", async (request, reply) => {
  const body = request.body || {};
  if (!body.token || !body.telemetry) {
    return reply.code(400).send({ error: "invalid_request", message: "Недостаточно данных для апелляции." });
  }
  if (!await verifyCaptcha(body.captchaToken, ipFrom(request), captchaEnabled)) {
    return reply.code(400).send({ error: "captcha_failed", message: "Капча не пройдена." });
  }
  if (whitelist(body.account)) {
    return { allowed: true, message: "Служебный аккаунт: апелляция принята." };
  }

  const proxy = proxyContext(request);
  const clusterId = buildClusterId({ telemetry: body.telemetry, ...proxy, salt: clusterSalt });
  const cluster = await storage.get(`cluster:${clusterId}`);
  if (cluster?.banned) {
    return reply.code(403).send({
      allowed: false,
      action: "bot_farm",
      message: countryMessage(proxy.country)
    });
  }
  return { allowed: true, action: "manual_review", message: "Апелляция принята к ручной проверке." };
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
