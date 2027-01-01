// Public values only. Never put server secrets here.
const publicConfig = window.SPYDERS_CONFIG || {};
const cloudflarePages = location.hostname.endsWith(".pages.dev") ||
  (publicConfig.CLOUDFLARE_PAGES_HOSTNAMES || []).includes(location.hostname);
window.SPYDERS_CONFIG = {
  ...publicConfig,
  API_BASE: cloudflarePages ? "" : "https://spyders-antifraud.onrender.com",
  API_PREFIX: cloudflarePages ? "/api" : "",
  TURNSTILE_SITE_KEY: "0x4AAAAAAHMQheWgys7kJoFO",
  TURNSTILE_SCRIPT: "https://challenges.cloudflare.com/turnstile/v0/api.js"
};
