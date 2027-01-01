import test from "node:test";
import assert from "node:assert/strict";
import { MemoryStorage, PostgresStorage } from "../src/storage.js";

test("deleting a storage key removes it from get and list", async () => {
  const storage = new MemoryStorage();
  await storage.set("pending-membership:42:-1001", { userId: "42", chatId: "-1001" });

  await storage.delete("pending-membership:42:-1001");

  assert.equal(await storage.get("pending-membership:42:-1001"), null);
  assert.deepEqual(await storage.list("pending-membership:42:"), []);
});

test("PostgreSQL audit entries persist only approved event fields", async () => {
  const calls = [];
  const pool = {
    query: async (sql, values) => {
      calls.push({ sql, values });
      return { rows: [] };
    },
    end: async () => {}
  };
  const storage = new PostgresStorage("postgres://unused", 30, pool);

  await storage.appendAudit({
    eventType: "verification",
    outcome: "allow",
    clusterId: "cluster-hash",
    risk: 12,
    country: "US",
    subjectHash: "user-hash",
    ip: "203.0.113.1",
    fingerprint: "raw-fingerprint",
    captchaToken: "secret-token"
  });

  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].values, ["verification", "allow", "cluster-hash", 12, "US", "user-hash"]);
  assert.doesNotMatch(calls[0].sql, /raw-fingerprint|203\.0\.113\.1|secret-token/);
});
