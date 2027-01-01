import crypto from "node:crypto";

export async function registerTelegramWebhook(botToken, webhookUrl, secretToken) {
  if (!botToken) throw new Error("TELEGRAM_BOT_TOKEN is required to register the webhook");
  if (!URL.canParse(webhookUrl) || new URL(webhookUrl).protocol !== "https:") {
    throw new Error("TELEGRAM_WEBHOOK_URL must be an HTTPS URL");
  }
  if (!/^[A-Za-z0-9_-]{1,256}$/.test(secretToken || "")) {
    throw new Error("TELEGRAM_WEBHOOK_SECRET must contain 1-256 letters, digits, underscores, or hyphens");
  }

  const response = await fetch(`https://api.telegram.org/bot${botToken}/setWebhook`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      url: webhookUrl,
      secret_token: secretToken,
      allowed_updates: ["message", "my_chat_member"]
    }),
    signal: AbortSignal.timeout(10000)
  });
  const result = await response.json();
  if (!response.ok || !result.ok) {
    throw new Error(`Telegram setWebhook failed: ${result.description || response.status}`);
  }
}

export function verifyTelegramWebAppInitData(initData, botToken, now = Date.now()) {
  if (typeof initData !== "string" || !initData || !botToken) return null;

  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash || !/^[a-f0-9]{64}$/i.test(hash)) return null;

  const entries = [...params.entries()];
  if (new Set(entries.map(([key]) => key)).size !== entries.length) return null;

  const authDate = Number(params.get("auth_date"));
  const nowSeconds = Math.floor(now / 1000);
  if (!Number.isSafeInteger(authDate) || authDate > nowSeconds + 60 || nowSeconds - authDate > 86400) return null;

  const dataCheckString = entries
    .filter(([key]) => key !== "hash")
    .sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const secretKey = crypto.createHmac("sha256", "WebAppData").update(botToken).digest();
  const expectedHash = crypto.createHmac("sha256", secretKey).update(dataCheckString).digest();
  const receivedHash = Buffer.from(hash, "hex");
  if (receivedHash.length !== expectedHash.length || !crypto.timingSafeEqual(receivedHash, expectedHash)) return null;

  try {
    const user = JSON.parse(params.get("user") || "null");
    if (!user || !Number.isSafeInteger(user.id) || user.id <= 0) return null;
    return { id: String(user.id) };
  } catch {
    return null;
  }
}
