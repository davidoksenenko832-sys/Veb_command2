const DAY = 24 * 60 * 60 * 1000;
const TELEGRAM_API = "https://api.telegram.org";

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...headers }
  });
}

function allowedOrigin(request, env) {
  const origin = request.headers.get("Origin");
  if (!origin) return true;
  const requestOrigin = new URL(request.url).origin;
  return origin === requestOrigin || origin === env.ALLOWED_ORIGIN;
}

function corsHeaders(request, env) {
  const origin = request.headers.get("Origin");
  return {
    "access-control-allow-origin": origin || env.ALLOWED_ORIGIN,
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "content-type, x-telegram-bot-api-secret-token, x-telegram-setup-secret, x-telegram-bot-secret",
    vary: "Origin"
  };
}

function addHeaders(response, headers) {
  const merged = new Headers(response.headers);
  for (const [name, value] of Object.entries(headers)) merged.set(name, value);
  return new Response(response.body, { status: response.status, headers: merged });
}

async function digest(value) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function hmac(value, secret) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function verifyTelegramInitData(initData, botToken) {
  if (typeof initData !== "string" || !initData || !botToken) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash || !/^[a-f0-9]{64}$/i.test(hash)) return null;
  const entries = [...params.entries()];
  if (new Set(entries.map(([key]) => key)).size !== entries.length) return null;

  const authDate = Number(params.get("auth_date"));
  const nowSeconds = Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(authDate) || authDate > nowSeconds + 60 || nowSeconds - authDate > 86400) return null;

  const data = entries
    .filter(([key]) => key !== "hash")
    .sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const secretKey = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode("WebAppData"),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const secret = await crypto.subtle.sign("HMAC", secretKey, new TextEncoder().encode(botToken));
  const signingKey = await crypto.subtle.importKey(
    "raw",
    secret,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const expected = new Uint8Array(await crypto.subtle.sign("HMAC", signingKey, new TextEncoder().encode(data)));
  const provided = new Uint8Array(hash.match(/../g).map((part) => Number.parseInt(part, 16)));
  if (expected.length !== provided.length) return null;
  let mismatch = 0;
  for (let index = 0; index < expected.length; index += 1) mismatch |= expected[index] ^ provided[index];
  if (mismatch) return null;

  try {
    const user = JSON.parse(params.get("user") || "null");
    return user && Number.isSafeInteger(user.id) && user.id > 0 ? { id: String(user.id) } : null;
  } catch {
    return null;
  }
}

async function telegram(env, method, payload) {
  if (!env.TELEGRAM_BOT_TOKEN) throw new Error("Telegram bot is not configured");
  const response = await fetch(`${TELEGRAM_API}/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload)
  });
  const result = await response.json();
  if (!response.ok || !result.ok) throw new Error(`Telegram ${method}: ${result.description || response.status}`);
  return result.result;
}

async function kvGet(db, key) {
  const row = await db.prepare(
    "SELECT value FROM antifraud_kv WHERE key = ? AND expires_at > ?"
  ).bind(key, Date.now()).first();
  return row ? JSON.parse(row.value) : null;
}

async function kvSet(db, key, value, ttl = DAY) {
  await db.prepare(
    `INSERT INTO antifraud_kv (key, value, expires_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, expires_at = excluded.expires_at`
  ).bind(key, JSON.stringify(value), Date.now() + ttl).run();
}

async function kvDelete(db, key) {
  await db.prepare("DELETE FROM antifraud_kv WHERE key = ?").bind(key).run();
}

async function kvList(db, prefix) {
  const result = await db.prepare(
    "SELECT key, value FROM antifraud_kv WHERE key LIKE ? AND expires_at > ?"
  ).bind(`${prefix.replaceAll("%", "\\%").replaceAll("_", "\\_")}%`, Date.now()).all();
  return (result.results || []).map((row) => ({ key: row.key, ...JSON.parse(row.value) }));
}

async function audit(db, env, event) {
  await db.prepare(
    `INSERT INTO audit_events (created_at, event_type, outcome, cluster_id, risk, country, subject_hash)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    Date.now(),
    event.eventType,
    event.outcome,
    event.clusterId || null,
    Number.isInteger(event.risk) ? event.risk : null,
    event.country || null,
    event.subjectHash || null
  ).run();

  const days = Math.min(3650, Math.max(1, Number(env.AUDIT_RETENTION_DAYS) || 30));
  await env.DB.prepare("DELETE FROM audit_events WHERE created_at < ?").bind(Date.now() - days * DAY).run();
  await env.DB.prepare("DELETE FROM antifraud_kv WHERE expires_at <= ?").bind(Date.now()).run();
  await env.DB.prepare(
    "DELETE FROM clusters WHERE expires_at <= ?"
  ).bind(Date.now()).run();
  await env.DB.prepare(
    "DELETE FROM cluster_members WHERE cluster_id NOT IN (SELECT cluster_id FROM clusters)"
  ).run();
}

function getAccount(telegramUser) {
  return telegramUser ? { id: telegramUser.id } : undefined;
}

async function accountFromBody(body, env) {
  if (body.initData === undefined || body.initData === null || body.initData === "") return { user: null };
  if (typeof body.initData !== "string") return { error: "invalid_telegram_init_data", status: 401 };
  if (!env.TELEGRAM_BOT_TOKEN) return { error: "telegram_not_configured", status: 503 };
  const user = await verifyTelegramInitData(body.initData, env.TELEGRAM_BOT_TOKEN);
  return user ? { user } : { error: "invalid_telegram_init_data", status: 401 };
}

async function verifyCaptcha(token, request, env) {
  if (String(env.CAPTCHA_DISABLED).toLowerCase() === "true") return true;
  if (!token || !env.TURNSTILE_SECRET) return false;
  const params = new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token });
  const ip = request.headers.get("CF-Connecting-IP");
  if (ip) params.set("remoteip", ip);
  const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: params
  });
  if (!response.ok) return false;
  const result = await response.json();
  return result.success === true;
}

function normalizedFingerprint(telemetry = {}) {
  return JSON.stringify({
    ua: String(telemetry.ua || "").slice(0, 500),
    language: String(telemetry.language || "").toLowerCase(),
    timezone: String(telemetry.timezone || "").toLowerCase(),
    screen: String(telemetry.screen || "").replace(/[^0-9x]/g, ""),
    fingerprint: String(telemetry.fingerprint || "").slice(0, 128)
  });
}

async function makeClusterId(telemetry, request, env) {
  const fingerprint = await digest(normalizedFingerprint(telemetry));
  const ip = request.headers.get("CF-Connecting-IP") || "0.0.0.0";
  const asn = request.cf?.asn ? String(request.cf.asn) : "unknown";
  const country = String(request.cf?.country || "").toUpperCase();
  const network = asn !== "unknown" ? `asn:${asn}` : `ip:${ip}`;
  const clusterId = await hmac(`${fingerprint}|${network}|${country}`, env.CLUSTER_SALT || "development-salt");
  return { clusterId, asn, country };
}

function isWhitelisted(env, account) {
  const ids = String(env.TELEGRAM_SERVICE_ACCOUNTS || "").split(",").map((id) => id.trim());
  return Boolean(account?.id && ids.includes(account.id));
}

async function evaluateCluster(db, clusterId, accountHash, spam) {
  const now = Date.now();
  const expiresAt = now + DAY;
  const ensure = db.prepare(
    `INSERT INTO clusters (cluster_id, spam_count, banned, expires_at)
     VALUES (?, 0, 0, ?)
     ON CONFLICT(cluster_id) DO UPDATE SET spam_count = 0, banned = 0, expires_at = excluded.expires_at
     WHERE clusters.expires_at <= ?`
  ).bind(clusterId, expiresAt, now);
  if (spam) {
    await db.batch([
      ensure,
      db.prepare(
        "INSERT INTO cluster_members (cluster_id, account_hash, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING"
      ).bind(clusterId, accountHash, now),
      db.prepare(
        `UPDATE clusters SET
           spam_count = (SELECT COUNT(*) FROM cluster_members WHERE cluster_id = ?),
           banned = CASE WHEN (SELECT COUNT(*) FROM cluster_members WHERE cluster_id = ?) >= 6 THEN 1 ELSE banned END
         WHERE cluster_id = ?`
      ).bind(clusterId, clusterId, clusterId)
    ]);
  } else {
    await ensure.run();
  }
  return db.prepare("SELECT spam_count, banned FROM clusters WHERE cluster_id = ?").bind(clusterId).first();
}

async function restorePendingMemberships(db, env, userId) {
  const prefix = `pending:${userId}:`;
  const pending = await kvList(db, prefix);
  for (const membership of pending) {
    const chat = await telegram(env, "getChat", { chat_id: membership.chatId });
    const permissions = chat.permissions || {
      can_send_messages: true,
      can_send_audios: true,
      can_send_documents: true,
      can_send_photos: true,
      can_send_videos: true,
      can_send_video_notes: true,
      can_send_voice_notes: true,
      can_send_polls: true,
      can_send_other_messages: true,
      can_add_web_page_previews: true
    };
    await telegram(env, "restrictChatMember", {
      chat_id: membership.chatId,
      user_id: Number(userId),
      permissions,
      use_independent_chat_permissions: true
    });
    await kvDelete(db, membership.key);
    await audit(db, env, {
      eventType: "member_unrestricted",
      outcome: "verified",
      subjectHash: await hmac(userId, env.CLUSTER_SALT || "development-salt")
    });
  }
}

async function handleVerify(request, env, headers) {
  const body = await request.json().catch(() => null);
  if (!body?.token || !body?.telemetry) return json({ error: "invalid_request" }, 400, headers);
  const accountResult = await accountFromBody(body, env);
  if (accountResult.error) return json({ error: accountResult.error }, accountResult.status, headers);
  const account = getAccount(accountResult.user);
  const identity = await digest(`${body.token}|${account?.id || "web"}`);
  const idemKey = `idem:${identity}`;
  const cached = await kvGet(env.DB, idemKey);
  if (cached) {
    if (cached.action === "allow" && account) await restorePendingMemberships(env.DB, env, account.id);
    return json(cached, 200, headers);
  }
  if (!await verifyCaptcha(body.captchaToken, request, env)) {
    return json({ error: "captcha_failed", message: "CAPTCHA verification failed." }, 400, headers);
  }

  const { clusterId, asn, country } = await makeClusterId(body.telemetry, request, env);
  const known = await env.DB.prepare("SELECT spam_count, expires_at FROM clusters WHERE cluster_id = ?").bind(clusterId).first();
  const accountInfo = account || {};
  const datacenterAsns = new Set(String(env.DATACENTER_ASNS || "").split(",").map((value) => value.trim()).filter(Boolean));
  let risk = datacenterAsns.has(asn) ? 35 : 0;
  if (known?.expires_at > Date.now() && known.spam_count > 0) risk += 30;
  if (Number(accountInfo.ageDays || 0) < 14) risk += 20;
  if (Number(accountInfo.reports || 0) >= 3) risk += 25;
  if (Number(accountInfo.spamFlags || 0) >= 1) risk += 30;
  if (!country) risk += 5;
  risk = Math.min(risk, 100);

  const accountHash = await hmac(account?.id || body.token, env.CLUSTER_SALT || "development-salt");
  const cluster = await evaluateCluster(env.DB, clusterId, accountHash, risk >= 50);
  const action = cluster.banned ? "cluster_ban" : cluster.spam_count > 0 ? "limit" : "allow";
  const result = { action, clusterId, risk, clusterSpamCount: cluster.spam_count, country: country || null };
  if (action === "allow" && account) {
    await restorePendingMemberships(env.DB, env, account.id);
    await kvSet(env.DB, `verified:${account.id}`, { expiresAt: Date.now() + DAY });
  }
  await audit(env.DB, env, {
    eventType: "verification",
    outcome: action,
    clusterId,
    risk,
    country,
    subjectHash: account ? await hmac(account.id, env.CLUSTER_SALT || "development-salt") : null
  });
  await kvSet(env.DB, idemKey, result);
  return json(result, 200, headers);
}

async function handleAppeal(request, env, headers) {
  const body = await request.json().catch(() => null);
  if (!body?.token || !body?.telemetry) return json({ error: "invalid_request" }, 400, headers);
  const accountResult = await accountFromBody(body, env);
  if (accountResult.error) return json({ error: accountResult.error }, accountResult.status, headers);
  const account = getAccount(accountResult.user);
  if (!await verifyCaptcha(body.captchaToken, request, env)) {
    return json({ error: "captcha_failed", message: "CAPTCHA verification failed." }, 400, headers);
  }
  const { clusterId, country } = await makeClusterId(body.telemetry, request, env);
  const cluster = await env.DB.prepare("SELECT banned FROM clusters WHERE cluster_id = ?").bind(clusterId).first();
  const subjectHash = account ? await hmac(account.id, env.CLUSTER_SALT || "development-salt") : null;
  if (cluster?.banned) {
    await audit(env.DB, env, { eventType: "appeal", outcome: "bot_farm", clusterId, country, subjectHash });
    return json({ allowed: false, action: "bot_farm", message: "Appeal denied: this fingerprint matches a restricted group." }, 403, headers);
  }
  await audit(env.DB, env, { eventType: "appeal", outcome: "manual_review", clusterId, country, subjectHash });
  return json({ allowed: true, action: "manual_review", message: "Appeal accepted for manual review." }, 200, headers);
}

async function handleTelegramWebhook(request, env) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_WEBHOOK_SECRET) return json({ error: "telegram_not_configured" }, 503);
  if (request.headers.get("X-Telegram-Bot-Api-Secret-Token") !== env.TELEGRAM_WEBHOOK_SECRET) {
    return json({ error: "unauthorized" }, 401);
  }
  const update = await request.json();
  const updateId = update.update_id;
  const updateKey = updateId === undefined ? null : `telegram-update:${updateId}`;
  if (updateKey && await kvGet(env.DB, updateKey)) return json({ ok: true, duplicate: true });

  const message = update.message;
  if (message && ["group", "supergroup"].includes(message.chat?.type)) {
    for (const user of message.new_chat_members || []) {
      if (user.is_bot || String(env.TELEGRAM_SERVICE_ACCOUNTS || "").split(",").includes(String(user.id))) continue;
      const verified = await kvGet(env.DB, `verified:${user.id}`);
      if (verified?.expiresAt > Date.now()) continue;
      const chatId = String(message.chat.id);
      const userId = String(user.id);
      await kvSet(env.DB, `pending:${userId}:${chatId}`, {
        userId,
        chatId,
        chatTitle: message.chat.title || "",
        joinedAt: Date.now()
      });
      await telegram(env, "restrictChatMember", {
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
      await audit(env.DB, env, {
        eventType: "member_restricted",
        outcome: "pending_verification",
        subjectHash: await hmac(userId, env.CLUSTER_SALT || "development-salt")
      });
      const bot = await telegram(env, "getMe", {});
      await telegram(env, "sendMessage", {
        chat_id: message.chat.id,
        text: `${user.first_name || "New member"}, open the bot and complete verification before chatting.`,
        reply_markup: {
          inline_keyboard: [[{
            text: "Open bot and verify",
            url: `https://t.me/${bot.username}?start=verify`
          }]]
        }
      });
    }
  }

  const text = typeof message?.text === "string" ? message.text.trim() : "";
  const command = text.split(/\s+/, 1)[0].split("@", 1)[0];
  if (message && ["/start", "/app"].includes(command)) {
    if (message.chat?.type === "private") {
      const pending = await kvList(env.DB, `pending:${message.from.id}:`);
      await telegram(env, "sendMessage", {
        chat_id: message.chat.id,
        text: pending.length
          ? "You are temporarily restricted in the group. Complete the Mini App check to restore chat permissions."
          : "Welcome! Open the Mini App to verify or visit the Spyders chat.",
        reply_markup: {
          inline_keyboard: [
            [{ text: "Open verification Mini App", web_app: { url: env.TELEGRAM_MINI_APP_URL } }],
            [{ text: "Open Spyders chat", url: "https://t.me/spydersch" }]
          ]
        }
      });
    }
  }

  if (updateKey) await kvSet(env.DB, updateKey, { processed: true }, 7 * DAY);
  return json({ ok: true });
}

async function setupTelegramWebhook(request, env) {
  if (!env.TELEGRAM_WEBHOOK_SECRET ||
      request.headers.get("X-Telegram-Setup-Secret") !== env.TELEGRAM_WEBHOOK_SECRET) {
    return json({ error: "unauthorized" }, 401);
  }
  const webhookUrl = new URL("/api/telegram/webhook", request.url).toString();
  const result = await telegram(env, "setWebhook", {
    url: webhookUrl,
    secret_token: env.TELEGRAM_WEBHOOK_SECRET,
    allowed_updates: ["message", "my_chat_member"]
  });
  return json({ ok: true, result, webhookUrl });
}

async function handleTelegramActionWebhook(request, env) {
  if (!env.TELEGRAM_WEBHOOK_SECRET ||
      request.headers.get("X-Telegram-Bot-Secret") !== env.TELEGRAM_WEBHOOK_SECRET) {
    return json({ error: "unauthorized" }, 401);
  }
  const body = await request.json().catch(() => null);
  const allowed = new Set(["mute", "unmute", "ban_cluster"]);
  if (!allowed.has(body?.action)) return json({ error: "invalid_action" }, 400);
  if ((body.action === "mute" || body.action === "unmute") && (!body.accountId || !body.chatId)) {
    return json({ error: "target_required" }, 400);
  }
  if (body.action === "mute" && body.until && !Number.isFinite(Date.parse(body.until))) {
    return json({ error: "invalid_until" }, 400);
  }
  if (body.action === "ban_cluster" && !body.clusterId) {
    return json({ error: "target_required" }, 400);
  }

  if (body.action === "ban_cluster") {
    const now = Date.now();
    await env.DB.prepare(
      `INSERT INTO clusters (cluster_id, spam_count, banned, expires_at)
       VALUES (?, 0, 1, ?)
       ON CONFLICT(cluster_id) DO UPDATE SET banned = 1, expires_at = excluded.expires_at`
    ).bind(body.clusterId, now + DAY).run();
  } else {
    const chat = body.action === "unmute"
      ? await telegram(env, "getChat", { chat_id: body.chatId })
      : null;
    const permissions = body.action === "mute"
      ? {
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
        }
      : chat.permissions || {
          can_send_messages: true,
          can_send_audios: true,
          can_send_documents: true,
          can_send_photos: true,
          can_send_videos: true,
          can_send_video_notes: true,
          can_send_voice_notes: true,
          can_send_polls: true,
          can_send_other_messages: true,
          can_add_web_page_previews: true
        };
    await telegram(env, "restrictChatMember", {
      chat_id: body.chatId,
      user_id: Number(body.accountId),
      permissions,
      until_date: body.action === "mute" && body.until
        ? Math.floor(new Date(body.until).getTime() / 1000)
        : undefined,
      use_independent_chat_permissions: true
    });
  }

  return json({ ok: true, action: body.action, clusterId: body.clusterId || null });
}

export async function onRequest({ request, env }) {
  const headers = corsHeaders(request, env);
  if (!allowedOrigin(request, env)) return json({ error: "origin_not_allowed" }, 403, headers);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (!env.DB) return json({ error: "database_not_configured" }, 503, headers);

  const path = new URL(request.url).pathname;
  try {
    if (path === "/api/ping" && request.method === "GET") {
      await env.DB.prepare("SELECT 1").first();
      return json({ status: "warm", service: "spyders-antifraud-cloudflare", now: new Date().toISOString() }, 200, headers);
    }
    if (path === "/api/status" && request.method === "GET") {
      await env.DB.prepare("SELECT 1").first();
      return json({
        status: "operational",
        database: "connected",
        captchaConfigured: Boolean(env.TURNSTILE_SECRET),
        telegramConfigured: Boolean(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_WEBHOOK_SECRET),
        now: new Date().toISOString()
      }, 200, headers);
    }
    if (path === "/api/verify" && request.method === "POST") return addHeaders(await handleVerify(request, env, headers), headers);
    if (path === "/api/appeal" && request.method === "POST") return addHeaders(await handleAppeal(request, env, headers), headers);
    if (path === "/api/telegram/webhook" && request.method === "POST") return addHeaders(await handleTelegramWebhook(request, env, headers), headers);
    if (path === "/api/telegram/setup" && request.method === "POST") return addHeaders(await setupTelegramWebhook(request, env, headers), headers);
    if (path === "/api/webhook/telegram" && request.method === "POST") return addHeaders(await handleTelegramActionWebhook(request, env), headers);
    return json({ error: "not_found" }, 404, headers);
  } catch (error) {
    console.error("Cloudflare API request failed", error?.message || "unknown");
    return json({ error: "internal_error", message: "Temporary service error." }, 500, headers);
  }
}
