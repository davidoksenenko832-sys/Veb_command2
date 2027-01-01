import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { onRequest, verifyTelegramInitData } from "../../functions/api/[[path]].js";

function fakeDatabase() {
  return {
    prepare() {
      return {
        bind() { return this; },
        first: async () => ({ ok: 1 }),
        all: async () => ({ results: [] }),
        run: async () => ({ success: true })
      };
    }
  };
}

test("Cloudflare status endpoint checks D1 and returns allowed origin", async () => {
  const request = new Request("https://spyders-chat.pages.dev/api/status", {
    headers: { Origin: "https://spyders-chat.pages.dev" }
  });
  const response = await onRequest({
    request,
    env: { DB: fakeDatabase(), ALLOWED_ORIGIN: "https://spyders-chat.pages.dev" }
  });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("access-control-allow-origin"), "https://spyders-chat.pages.dev");
  assert.equal(body.status, "operational");
  assert.equal(body.database, "connected");
});

test("Cloudflare API rejects unknown origins", async () => {
  const response = await onRequest({
    request: new Request("https://spyders-chat.pages.dev/api/ping", {
      headers: { Origin: "https://attacker.example" }
    }),
    env: { DB: fakeDatabase(), ALLOWED_ORIGIN: "https://spyders-chat.pages.dev" }
  });

  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: "origin_not_allowed" });
});

test("Cloudflare verify returns captcha error instead of reaching scoring without a token", async () => {
  const db = {
    prepare() {
      return {
        bind() { return this; },
        first: async () => null,
        all: async () => ({ results: [] }),
        run: async () => ({ success: true })
      };
    }
  };
  const response = await onRequest({
    request: new Request("https://spyders-chat.pages.dev/api/verify", {
      method: "POST",
      headers: {
        Origin: "https://spyders-chat.pages.dev",
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ token: "check", telemetry: { ua: "test" } })
    }),
    env: { DB: db, ALLOWED_ORIGIN: "https://spyders-chat.pages.dev" }
  });

  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: "captcha_failed", message: "CAPTCHA verification failed." });
});

test("Cloudflare verify accepts anonymous requests after CAPTCHA when D1 is available", async () => {
  const statements = [];
  const db = {
    prepare(sql) {
      const statement = {
        values: [],
        bind(...values) { this.values = values; return this; },
        first: async () => {
          if (sql.includes("SELECT spam_count, banned")) return { spam_count: 0, banned: 0 };
          return null;
        },
        all: async () => ({ results: [] }),
        run: async () => { statements.push({ sql, values: statement.values }); return { success: true }; }
      };
      return statement;
    }
  };
  const response = await onRequest({
    request: new Request("https://spyders-chat.pages.dev/api/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token: "anonymous-session",
        captchaToken: "test-token",
        telemetry: { ua: "test-browser", language: "en", timezone: "UTC", screen: "1280x800", fingerprint: "hash" }
      })
    }),
    env: { DB: db, ALLOWED_ORIGIN: "https://spyders-chat.pages.dev", CAPTCHA_DISABLED: "true", CLUSTER_SALT: "test-salt" }
  });
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.action, "allow");
  assert.ok(statements.some(({ sql }) => sql.includes("INSERT INTO audit_events")));
});

test("Cloudflare Mini App signature validation accepts signed Telegram initData", async () => {
  const token = "123456:example-token";
  const params = new URLSearchParams({
    auth_date: String(Math.floor(Date.now() / 1000)),
    query_id: "query-1",
    user: JSON.stringify({ id: 987654321 })
  });
  const data = [...params.entries()]
    .sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const secret = crypto.createHmac("sha256", "WebAppData").update(token).digest();
  params.set("hash", crypto.createHmac("sha256", secret).update(data).digest("hex"));

  assert.deepEqual(await verifyTelegramInitData(params.toString(), token), { id: "987654321" });
});
