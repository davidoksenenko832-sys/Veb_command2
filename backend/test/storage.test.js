import test from "node:test";
import assert from "node:assert/strict";
import { MemoryStorage } from "../src/storage.js";

test("deleting a storage key removes it from get and list", async () => {
  const storage = new MemoryStorage();
  await storage.set("pending-membership:42:-1001", { userId: "42", chatId: "-1001" });

  await storage.delete("pending-membership:42:-1001");

  assert.equal(await storage.get("pending-membership:42:-1001"), null);
  assert.deepEqual(await storage.list("pending-membership:42:"), []);
});
