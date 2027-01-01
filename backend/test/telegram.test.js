import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { registerTelegramWebhook, verifyTelegramWebAppInitData } from "../src/telegram.js";

const botToken = "123456:example-token";
const now = 1_700_000_000_000;

function signedInitData(authDate = Math.floor(now / 1000)) {
  const fields = new URLSearchParams({
    auth_date: String(authDate),
    query_id: "query-1",
    user: JSON.stringify({ id: 987654321, first_name: "Test" })
  });
  const dataCheckString = [...fields.entries()]
    .sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const secretKey = crypto.createHmac("sha256", "WebAppData").update(botToken).digest();
  const hash = crypto.createHmac("sha256", secretKey).update(dataCheckString).digest("hex");
  fields.set("hash", hash);
  return fields.toString();
}

test("validates Telegram Mini App data and returns the signed user ID", () => {
  assert.deepEqual(verifyTelegramWebAppInitData(signedInitData(), botToken, now), { id: "987654321" });
});

test("rejects altered, expired, and duplicate Mini App data", () => {
  const valid = signedInitData();
  assert.equal(verifyTelegramWebAppInitData(`${valid}&query_id=forged`, botToken, now), null);
  assert.equal(verifyTelegramWebAppInitData(signedInitData(Math.floor(now / 1000) - 86401), botToken, now), null);
  assert.equal(verifyTelegramWebAppInitData(`${valid}&auth_date=1700000000`, botToken, now), null);
});

test("registers the Telegram webhook with the configured URL and secret", async () => {
  const originalFetch = globalThis.fetch;
  let request;
  globalThis.fetch = async (url, options) => {
    request = { url, options };
    return { ok: true, json: async () => ({ ok: true, result: true }) };
  };
  try {
    await registerTelegramWebhook(botToken, "https://example.onrender.com/telegram/webhook", "safe_secret-123");
    assert.match(request.url, /\/setWebhook$/);
    assert.deepEqual(JSON.parse(request.options.body), {
      url: "https://example.onrender.com/telegram/webhook",
      secret_token: "safe_secret-123",
      allowed_updates: ["message", "my_chat_member"]
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("rejects webhook secrets Telegram does not accept", async () => {
  await assert.rejects(
    registerTelegramWebhook(botToken, "https://example.onrender.com/telegram/webhook", "invalid/secret"),
    /TELEGRAM_WEBHOOK_SECRET/
  );
});
