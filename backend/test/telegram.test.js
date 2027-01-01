import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { verifyTelegramWebAppInitData } from "../src/telegram.js";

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
