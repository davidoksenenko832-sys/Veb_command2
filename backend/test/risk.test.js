import test from "node:test";
import assert from "node:assert/strict";
import { buildClusterId, normalizedFingerprint, riskScore } from "../src/risk.js";
import { applyCircuit } from "../src/circuit.js";

test("normalized fingerprint is stable and hash-shaped", () => {
  const telemetry = { ua: "Browser", language: "ru-RU", timezone: "Europe/Moscow", screen: "1920x1080x24", fingerprint: "abc" };
  assert.equal(normalizedFingerprint(telemetry), normalizedFingerprint(telemetry));
  assert.match(normalizedFingerprint(telemetry), /^[a-f0-9]{64}$/);
});

test("cluster id changes with salt and normalized network", () => {
  const telemetry = { ua: "Browser", fingerprint: "abc" };
  const first = buildClusterId({ telemetry, ip: "203.0.113.1", asn: "AS64500", country: "US", salt: "salt-a" });
  const second = buildClusterId({ telemetry, ip: "203.0.113.2", asn: "AS64500", country: "US", salt: "salt-a" });
  const otherSalt = buildClusterId({ telemetry, ip: "203.0.113.1", asn: "AS64500", country: "US", salt: "salt-b" });
  assert.equal(first, second);
  assert.notEqual(first, otherSalt);
});

test("risk score combines fresh account, reports and datacenter signals", () => {
  const score = riskScore({
    ip: "203.0.113.1",
    asn: "Hosting/Datacenter",
    country: "US",
    account: { ageDays: 2, reports: 4, spamFlags: 1 },
    knownIp: true
  });
  assert.equal(score, 100);
});

test("risk score handles anonymous web verification", () => {
  assert.equal(riskScore({ ip: "203.0.113.1", asn: "unknown", country: "US", account: null }), 20);
});

test("circuit limits accounts one to five and bans the sixth", () => {
  const cluster = { banned: false, spamAccounts: [], limitedAccounts: [], ttlUntil: Date.now() + 86400000 };
  for (let i = 1; i <= 5; i += 1) {
    assert.equal(applyCircuit(cluster, `account-${i}`), "limit");
  }
  assert.equal(cluster.banned, false);
  assert.equal(applyCircuit(cluster, "account-6"), "cluster_ban");
  assert.equal(cluster.banned, true);
  assert.equal(cluster.spamAccounts.length, 6);
});
