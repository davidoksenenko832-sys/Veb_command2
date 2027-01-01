(() => {
  "strict";

  const messages = {
    ru: {
      docTitle: "Spyders Chat — проверка", badge: "ЗАЩИТА ЧАТА",
      verifyEyebrow: "ПРОВЕРКА УЧАСТНИКА", verifyTitle: "Подтвердите доступ",
      verifyLead: "Короткая проверка помогает защитить чат от спама. Мы не запрашиваем пароль или номер телефона.",
      telegramTitle: "Пользуетесь Telegram?", telegramText: "Откройте Mini App для проверки с привязкой к аккаунту или продолжите здесь.",
      telegramButton: "Открыть @BOTCHFATHER", warmStart: "Подключаемся к серверу проверки…",
      warmRetry: "Сервер запускается — повтор подключения {attempt}/8…", warmReady: "Сервер проверки готов",
      warmWarming: "Сервер отвечает и завершает запуск…", warmFailed: "Сервер пока недоступен. Попробуйте позже.",
      telemetryPending: "Подготавливаем данные браузера…", telemetryReady: "Проверка браузера подготовлена · экран {screen}",
      captchaLabel: "Виджет CAPTCHA", verifyCountdown: "Проверка через {seconds} сек.", verifyAction: "Пройти проверку",
      resultAllowed: "Проверка пройдена. Можно возвращаться в чат.", resultLimited: "Проверка завершена, но для аккаунта действует ограничение.",
      errorGeneric: "Не удалось выполнить проверку. Попробуйте ещё раз.", errorCaptcha: "CAPTCHA не пройдена. Выполните задание ещё раз.",
      errorInvalid: "Не хватает данных для проверки. Обновите страницу и попробуйте снова.",
      errorTelegram: "Данные Telegram недействительны. Переоткройте Mini App из Telegram.",
      errorServer: "Сервис временно столкнулся с ошибкой. Попробуйте позже.",
      errorDenied: "Апелляция отклонена: отпечаток совпадает с ограниченной группой.",
      appealEyebrow: "ПОВТОРНАЯ ПРОВЕРКА", appealTitle: "Запросить пересмотр",
      appealLead: "Пройдите проверку ещё раз. Мы сравним обновлённые данные браузера с ограниченной группой.",
      appealButton: "Отправить апелляцию", appealSending: "Отправляем запрос…",
      appealAccepted: "Запрос принят на ручную проверку.", appealDenied: "Апелляция отклонена: отпечаток совпадает с ограниченной группой.",
      appealFailed: "Не удалось отправить апелляцию. Попробуйте позже.", backButton: "Назад",
      chatLink: "Открыть чат Spyders в Telegram", footer: "SPYDERS CHAT · БЕЗОПАСНОСТЬ СООБЩЕСТВА",
      privacy: "Без паролей и номеров телефонов",
      helpLink: "Помощь", statusLink: "Статус сервиса"
    },
    en: {
      docTitle: "Spyders Chat — Verification", badge: "CHAT SECURITY",
      verifyEyebrow: "MEMBER CHECK", verifyTitle: "Verify your access",
      verifyLead: "A quick check helps keep the community clear of spam. We never ask for your password or phone number.",
      telegramTitle: "Using Telegram?", telegramText: "Open the Mini App for an account-linked check, or continue here.",
      telegramButton: "Open @BOTCHFATHER", warmStart: "Connecting to the verification server…",
      warmRetry: "Server is waking up — reconnecting ({attempt}/8)…", warmReady: "Verification server is ready",
      warmWarming: "Server is responding and finishing startup…", warmFailed: "The server is unavailable right now. Please try again later.",
      telemetryPending: "Preparing browser details…", telemetryReady: "Browser check prepared · screen {screen}",
      captchaLabel: "CAPTCHA widget", verifyCountdown: "Check available in {seconds}s", verifyAction: "Verify access",
      resultAllowed: "Check passed. You can return to the chat.", resultLimited: "Check complete, but an account restriction is active.",
      errorGeneric: "Could not complete the check. Please try again.", errorCaptcha: "CAPTCHA was not accepted. Please complete it again.",
      errorInvalid: "Some verification data is missing. Refresh and try again.",
      errorTelegram: "Telegram data is invalid. Reopen the Mini App from Telegram.",
      errorServer: "The service encountered an error. Please try again later.",
      errorDenied: "Appeal denied: this fingerprint matches a restricted group.",
      appealEyebrow: "REVIEW REQUEST", appealTitle: "Request a review",
      appealLead: "Complete the check again. We will compare the updated browser signal with the restricted group.",
      appealButton: "Send review request", appealSending: "Sending your request…",
      appealAccepted: "Your request was accepted for manual review.", appealDenied: "Appeal denied: this fingerprint matches a restricted group.",
      appealFailed: "Could not send the appeal. Please try again later.", backButton: "Back",
      chatLink: "Open Spyders chat in Telegram", footer: "SPYDERS CHAT · COMMUNITY SAFETY",
      privacy: "No passwords or phone numbers collected",
      helpLink: "Help", statusLink: "Service status"
    },
    uk: {
      docTitle: "Spyders Chat — перевірка", badge: "ЗАХИСТ ЧАТУ",
      verifyEyebrow: "ПЕРЕВІРКА УЧАСНИКА", verifyTitle: "Підтвердьте доступ",
      verifyLead: "Коротка перевірка допомагає захистити чат від спаму. Ми не запитуємо пароль або номер телефону.",
      telegramTitle: "Користуєтеся Telegram?", telegramText: "Відкрийте Mini App для перевірки з прив’язкою до облікового запису або продовжте тут.",
      telegramButton: "Відкрити @BOTCHFATHER", warmStart: "Підключаємося до сервера перевірки…",
      warmRetry: "Сервер запускається — повторне підключення {attempt}/8…", warmReady: "Сервер перевірки готовий",
      warmWarming: "Сервер відповідає та завершує запуск…", warmFailed: "Сервер зараз недоступний. Спробуйте пізніше.",
      telemetryPending: "Готуємо дані браузера…", telemetryReady: "Перевірку браузера підготовлено · екран {screen}",
      captchaLabel: "Віджет CAPTCHA", verifyCountdown: "Перевірка за {seconds} с", verifyAction: "Пройти перевірку",
      resultAllowed: "Перевірку пройдено. Можна повертатися до чату.", resultLimited: "Перевірку завершено, але для облікового запису діє обмеження.",
      errorGeneric: "Не вдалося виконати перевірку. Спробуйте ще раз.", errorCaptcha: "CAPTCHA не пройдена. Виконайте завдання ще раз.",
      errorInvalid: "Не вистачає даних для перевірки. Оновіть сторінку та спробуйте знову.",
      errorTelegram: "Дані Telegram недійсні. Відкрийте Mini App з Telegram ще раз.",
      errorServer: "У сервісі сталася помилка. Спробуйте пізніше.",
      errorDenied: "Апеляцію відхилено: відбиток збігається з обмеженою групою.",
      appealEyebrow: "ПОВТОРНА ПЕРЕВІРКА", appealTitle: "Запросити перегляд",
      appealLead: "Пройдіть перевірку ще раз. Ми порівняємо оновлені дані браузера з обмеженою групою.",
      appealButton: "Надіслати апеляцію", appealSending: "Надсилаємо запит…",
      appealAccepted: "Запит прийнято на ручний розгляд.", appealDenied: "Апеляцію відхилено: відбиток збігається з обмеженою групою.",
      appealFailed: "Не вдалося надіслати апеляцію. Спробуйте пізніше.", backButton: "Назад",
      chatLink: "Відкрити чат Spyders у Telegram", footer: "SPYDERS CHAT · БЕЗПЕКА СПІЛЬНОТИ",
      privacy: "Без паролів і номерів телефонів",
      helpLink: "Допомога", statusLink: "Стан сервісу"
    },
    pl: {
      docTitle: "Spyders Chat — weryfikacja", badge: "BEZPIECZNY CZAT",
      verifyEyebrow: "WERYFIKACJA UCZESTNIKA", verifyTitle: "Potwierdź dostęp",
      verifyLead: "Krótka weryfikacja pomaga chronić czat przed spamem. Nigdy nie prosimy o hasło ani numer telefonu.",
      telegramTitle: "Korzystasz z Telegrama?", telegramText: "Otwórz Mini App, aby powiązać weryfikację z kontem, lub kontynuuj tutaj.",
      telegramButton: "Otwórz @BOTCHFATHER", warmStart: "Łączenie z serwerem weryfikacji…",
      warmRetry: "Serwer się uruchamia — ponawianie połączenia ({attempt}/8)…", warmReady: "Serwer weryfikacji jest gotowy",
      warmWarming: "Serwer odpowiada i kończy uruchamianie…", warmFailed: "Serwer jest teraz niedostępny. Spróbuj ponownie później.",
      telemetryPending: "Przygotowywanie danych przeglądarki…", telemetryReady: "Dane przeglądarki gotowe · ekran {screen}",
      captchaLabel: "Widżet CAPTCHA", verifyCountdown: "Weryfikacja za {seconds} s", verifyAction: "Rozpocznij weryfikację",
      resultAllowed: "Weryfikacja zakończona. Możesz wrócić do czatu.", resultLimited: "Weryfikacja zakończona, ale konto jest objęte ograniczeniem.",
      errorGeneric: "Nie udało się ukończyć weryfikacji. Spróbuj ponownie.", errorCaptcha: "CAPTCHA nie została zaakceptowana. Wykonaj ją ponownie.",
      errorInvalid: "Brakuje danych weryfikacyjnych. Odśwież stronę i spróbuj ponownie.",
      errorTelegram: "Dane Telegrama są nieprawidłowe. Otwórz Mini App ponownie z Telegrama.",
      errorServer: "Wystąpił błąd usługi. Spróbuj ponownie później.",
      errorDenied: "Apelacja odrzucona: ten odcisk pasuje do zablokowanej grupy.",
      appealEyebrow: "WNIOSEK O PONOWNĄ WERYFIKACJĘ", appealTitle: "Poproś o ponowne rozpatrzenie",
      appealLead: "Wykonaj weryfikację ponownie. Porównamy zaktualizowane dane przeglądarki z ograniczoną grupą.",
      appealButton: "Wyślij odwołanie", appealSending: "Wysyłanie wniosku…",
      appealAccepted: "Wniosek przyjęto do ręcznego rozpatrzenia.", appealDenied: "Apelacja odrzucona: ten odcisk pasuje do zablokowanej grupy.",
      appealFailed: "Nie udało się wysłać odwołania. Spróbuj ponownie później.", backButton: "Wróć",
      chatLink: "Otwórz czat Spyders w Telegramie", footer: "SPYDERS CHAT · BEZPIECZNA SPOŁECZNOŚĆ",
      privacy: "Bez haseł i numerów telefonów",
      helpLink: "Pomoc", statusLink: "Status usługi"
    }
  };
  const supportedLocales = Object.keys(messages);
  const locale = (navigator.languages || [navigator.language])
    .map((language) => String(language || "").toLowerCase().split("-")[0])
    .find((language) => supportedLocales.includes(language)) || "en";
  const t = (key, values = {}) => {
    let text = messages[locale][key] || messages.en[key] || key;
    for (const [name, value] of Object.entries(values)) {
      text = text.replaceAll(`{${name}}`, String(value));
    }
    return text;
  };
  document.documentElement.lang = locale;
  document.title = t("docTitle");
  document.querySelectorAll("[data-i18n]").forEach((element) => {
    element.textContent = t(element.dataset.i18n);
  });
  document.querySelectorAll("[data-i18n-aria]").forEach((element) => {
    element.setAttribute("aria-label", t(element.dataset.i18nAria));
  });

  const cfg = window.SPYDERS_CONFIG || {};
  const apiBase = String(cfg.API_BASE || "").replace(/\/$/, "");
  const apiPrefix = String(cfg.API_PREFIX || "").replace(/\/$/, "");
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
    $("verify-button").textContent = timerElapsed
      ? t("verifyAction")
      : t("verifyCountdown", { seconds: Math.max(timerRemaining, 0) });
  }

  function errorMessage(error) {
    if (error?.data?.action === "bot_farm") return t("errorDenied");
    const keyByCode = {
      captcha_failed: "errorCaptcha",
      invalid_request: "errorInvalid",
      telegram_required: "errorTelegram",
      invalid_telegram_init_data: "errorTelegram",
      telegram_not_configured: "errorTelegram",
      internal_error: "errorServer"
    };
    return t(keyByCode[error?.data?.error] || "errorGeneric");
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
    $("telemetry-status").textContent = t("telemetryPending");
    telemetry = {
      ua: navigator.userAgent,
      language: navigator.language,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      screen: `${screen.width}x${screen.height}x${screen.colorDepth}`,
      fingerprint: await fingerprintCanvas()
    };
    $("telemetry-status").textContent = t("telemetryReady", { screen: telemetry.screen });
  }

  async function warmServer(attempt = 1) {
    const status = $("warm-status");
    status.className = "status warming";
    status.textContent = attempt === 1 ? t("warmStart") : t("warmRetry", { attempt });
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(`${apiBase}${apiPrefix}/ping`, { mode: "cors", signal: controller.signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      status.className = "status ready";
      status.textContent = data.status === "warming" ? t("warmWarming") : t("warmReady");
    } catch (error) {
      if (attempt < 8) {
        setTimeout(() => warmServer(attempt + 1), 1500 * attempt);
      } else {
        status.className = "status";
        status.textContent = t("warmFailed");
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
    const response = await fetch(`${apiBase}${apiPrefix}${path}`, {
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
        telemetry
      });
      if (result.action === "cluster_ban") {
        showAppeal();
      } else if (result.action === "limit") {
        $("verify-error").textContent = t("resultLimited");
      } else {
        $("verify-error").textContent = t("resultAllowed");
        $("telegram-link").hidden = false;
      }
    } catch (err) {
      $("verify-error").textContent = errorMessage(err);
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
    $("appeal-button").disabled = captchaRequired;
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
    $("appeal-result").textContent = t("appealSending");
    $("appeal-button").disabled = true;
    try {
      const result = await api("/appeal", {
        token: sessionId(),
        captchaToken: captchaToken(appealWidgetId),
        initData: telegramWebApp?.initData || undefined,
        telemetry
      });
      $("appeal-result").textContent = result.allowed ? t("appealAccepted") : t("appealDenied");
    } catch (err) {
      $("appeal-result").textContent = errorMessage(err);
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

  const openedInTelegram = Boolean(telegramWebApp?.initData);
  $("telegram-prompt").hidden = openedInTelegram;
  if (openedInTelegram) {
    telegramWebApp.ready();
    telegramWebApp.expand();
  }
  collectTelemetry();
  warmServer();
  loadCaptcha();
  updateVerifyButton();
  const countdown = setInterval(() => {
    timerRemaining -= 1;
    updateVerifyButton();
    if (timerRemaining <= 0) {
      clearInterval(countdown);
      timerElapsed = true;
      updateVerifyButton();
    }
  }, 1000);
})();
