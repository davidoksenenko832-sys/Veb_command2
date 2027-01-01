import crypto from "node:crypto";

export function normalizedFingerprint(telemetry = {}) {
  return crypto.createHash("sha256")
    .update(JSON.stringify({
      ua: String(telemetry.ua || "").slice(0, 500),
      language: String(telemetry.language || "").toLowerCase(),
      timezone: String(telemetry.timezone || "").toLowerCase(),
      screen: String(telemetry.screen || "").replace(/[^0-9x]/g, ""),
      fingerprint: String(telemetry.fingerprint || "").slice(0, 128)
    }))
    .digest("hex");
}

export function buildClusterId({ telemetry, ip, asn, country, salt }) {
  const fingerprint = normalizedFingerprint(telemetry);
  let ipNetwork = ip;
  if (ip.includes(".")) {
    const parts = ip.split(".");
    ipNetwork = `${parts.slice(0, 3).join(".")}.0/24`;
  } else if (ip.includes(":")) {
    ipNetwork = `${ip.split(":").slice(0, 4).join(":")}::/64`;
  }
  const network = asn && asn !== "unknown"
    ? `asn:${asn}`
    : `network:${ipNetwork}`;
  return crypto.createHmac("sha256", salt)
    .update(`${fingerprint}|${network}|${country}`)
    .digest("hex");
}

export function riskScore({ ip, asn, country, account = {}, knownIp = false }) {
  account ||= {};
  let score = 0;
  if (/datacenter|hosting/i.test(asn || "")) score += 35;
  if (knownIp) score += 30;
  if (Number(account.ageDays || 0) < 14) score += 20;
  if (Number(account.reports || 0) >= 3) score += 25;
  if (Number(account.spamFlags || 0) >= 1) score += 30;
  if (!country) score += 5;
  return Math.min(100, score);
}
