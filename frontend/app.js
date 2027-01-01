(() => {
  "strict";

  const cfg = window.SPYDERS_CONFIG || {};
  const apiBase = String(cfg.API_BASE || "").replace(/\/$/, "");
  const telegramWebApp = window.Telegram?.WebApp;
  const $ = (id) => document.getElementById(id);
  let telemetry = null;
  let timerRemaining = 5;
  let timerElapsed = false;
  let verifyCaptchaSolved = false;
  let appealCaptchaSolved = false;
  let verifyWidgetId = null;
  let appealWidgetId = null;
  const captchaRequired = Boolean(
    cfg.TURNSTILE_SITE_KEY && !cfg.TURNSTILE_SITE_KEY.startsWith("replace")
  );

  function updateVerifyButton() {
    $("verify-button").disabled = !timerElapsed || (captchaRequired && !verifyCaptchaSolved);
  }

  function sessionId() {
    const key = "spyders_session_id";
    let value = localStorage.getItem(key);
    if (!value) {
      value = crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      localStorage.setItem(key, value);
    }
    return value;
  }

  async function fingerprintCanvas() {
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 360;
      canvas.height = 120;
      const ctx = canvas.getContext("2d");
      ctx.textBaseline = "top";
      ctx.font = "16px Arial";
      ctx.fillStyle = "#123456";
      ctx.fillText("Spyders antifraud 13-Б", 2, 2);
      ctx.fillStyle = "#654321";
      ctx.fillRect(20, 40, 120, 15);
      const gl = canvas.getContext("webgl") || canvas.getContext("experimental-webgl");
      let renderer = "none";
      if (gl) {
        const ext = gl.getExtension("WEBGL_debug_renderer_info");
        renderer = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "masked";
      }
      const input = `${navigator.userAgent}|${canvas.toDataURL()}|${renderer}`;
      const bytes = new TextEncoder().encode(input);
      const digest = await crypto.subtle.digest("SHA-256", bytes);
      return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
    } catch {
      return "canvas-unavailable";
    }
  }

  async function collectTelemetry() {
    telemetry = {
      ua: navigator.userAgent,
      language: navigator.language,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      screen: `${screen.width}x${screen.height}x${screen.colorDepth}`,
      fingerprint: await fingerprintCanvas()
    };
    $("telemetry-status").textContent =
      `UA, язык, часовой пояс и безопасный canvas-хэш собраны. Экран: ${telemetry.screen}`;
  }

  async function warmServer(attempt = 1) {
    const status = $("warm-status");
    status.className = "status warming";
    status.textContent = attempt === 1 ? "Прогрев проверочного сервера…" : `Повтор прогрева (${attempt}/8)… сервер просыпается`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(`${apiBase}/ping`, { mode: "cors", signal: controller.signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      status.className = "status ready";
      status.textContent = data.status === "warming" ? "Сервер отвечает, тёплое состояние устанавливается…" : "Проверочный сервер готов";
    } catch (error) {
      if (attempt < 8) {
        setTimeout(() => warmServer(attempt + 1), 1500 * attempt);
      } else {
        status.className = "status";
        status.textContent = "Сервер не ответил за разумное время. Повторите проверку позже.";
      }
    } finally {
      clearTimeout(timeout);
    }
  }

  function loadCaptcha() {
    if (!cfg.TURNSTILE_SITE_KEY || cfg.TURNSTILE_SITE_KEY.startsWith("replace")) {
      return;
    }
    const script = document.createElement("script");
    script.src = cfg.TURNSTILE_SCRIPT || "https://challenges.cloudflare.com/turnstile/v0/api.js";
    script.async = true;
    script.defer = true;
    script.onload = () => {
      if (window.turnstile) {
        verifyWidgetId = window.turnstile.render("#captcha", {
          sitekey: cfg.TURNSTILE_SITE_KEY,
          callback: () => {
            verifyCaptchaSolved = true;
            updateVerifyButton();
          },
          "expired-callback": () => {
            verifyCaptchaSolved = false;
            updateVerifyButton();
          },
          "error-callback": () => {
            verifyCaptchaSolved = false;
            updateVerifyButton();
          }
        });
      }
    };
    document.head.appendChild(script);
  }

  function captchaToken(widgetId) {
    if (widgetId === null) return "";
    return window.turnstile?.getResponse(widgetId) || "";
  }

  async function api(path, body) {
    const response = await fetch(`${apiBase}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    const data = await response.json().catch(() => ({ error: "invalid_response" }));
    if (!response.ok) throw { status: response.status, data };
    return data;
  }

  async function verify() {
    $("verify-error").textContent = "";
    const button = $("verify-button");
    button.disabled = true;
    try {
      const result = await api("/verify", {
        token: sessionId(),
        captchaToken: captchaToken(verifyWidgetId),
        initData: telegramWebApp?.initData || undefined,
        telemetry,
        account: {
          id: new URLSearchParams(location.search).get("tg") || undefined,
          ageDays: Number(new URLSearchParams(location.search).get("age") || 0),
          reports: Number(new URLSearchParams(location.search).get("reports") || 0),
          spamFlags: Number(new URLSearchParams(location.search).get("spam") || 0)
        }
      });
      if (result.action === "cluster_ban") {
        showAppeal();
      } else if (result.action === "limit") {
        $("verify-error").textContent = "Проверка пройдена: действует временное ограничение.";
      } else {
        $("verify-error").textContent = "Проверка пройдена. Можно возвратиться в чат.";
        $("telegram-link").hidden = false;
      }
    } catch (err) {
      $("verify-error").textContent = err.data?.message || "Не удалось выполнить проверку.";
      if (err.data?.error === "captcha_failed" && window.turnstile && verifyWidgetId !== null) {
        verifyCaptchaSolved = false;
        window.turnstile.reset(verifyWidgetId);
      }
      updateVerifyButton();
    }
  }

  function showAppeal() {
    $("verify-view").hidden = true;
    $("appeal-view").hidden = false;
    if (window.turnstile && appealWidgetId === null) {
      appealWidgetId = window.turnstile.render("#appeal-captcha", {
        sitekey: cfg.TURNSTILE_SITE_KEY,
        callback: () => {
          appealCaptchaSolved = true;
          $("appeal-button").disabled = false;
        },
        "expired-callback": () => {
          appealCaptchaSolved = false;
          $("appeal-button").disabled = captchaRequired;
        },
        "error-callback": () => {
          appealCaptchaSolved = false;
          $("appeal-button").disabled = captchaRequired;
        }
      });
    }
  }

  async function submitAppeal() {
    $("appeal-result").textContent = "Отправляем повторную проверку…";
    $("appeal-button").disabled = true;
    try {
      const result = await api("/appeal", {
        token: sessionId(),
        captchaToken: captchaToken(appealWidgetId),
        initData: telegramWebApp?.initData || undefined,
        telemetry,
        account: { id: new URLSearchParams(location.search).get("tg") || undefined }
      });
      $("appeal-result").textContent = result.allowed
        ? "Апелляция принята к ручной проверке."
        : result.message;
    } catch (err) {
      $("appeal-result").textContent = err.data?.message || "Апелляцию сейчас нельзя отправить.";
      if (err.data?.error === "captcha_failed" && window.turnstile && appealWidgetId !== null) {
        appealCaptchaSolved = false;
        window.turnstile.reset(appealWidgetId);
      }
      $("appeal-button").disabled = captchaRequired && !appealCaptchaSolved;
    }
  }

  $("verify-button").addEventListener("click", verify);
  $("appeal-button").addEventListener("click", submitAppeal);
  $("back-button").addEventListener("click", () => location.reload());
  $("telegram-link").addEventListener("click", (event) => {
    if (telegramWebApp?.openTelegramLink) {
      event.preventDefault();
      telegramWebApp.openTelegramLink(event.currentTarget.href);
    }
  });

  telegramWebApp?.ready();
  telegramWebApp?.expand();
  collectTelemetry();
  warmServer();
  loadCaptcha();
  const countdown = setInterval(() => {
    timerRemaining -= 1;
    $("timer").textContent = String(Math.max(timerRemaining, 0));
    if (timerRemaining <= 0) {
      clearInterval(countdown);
      timerElapsed = true;
      $("verify-button").textContent = "Пройти проверку";
      updateVerifyButton();
    }
  }, 1000);
})();
