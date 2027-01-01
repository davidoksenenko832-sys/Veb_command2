(() => {
  const locale = String(navigator.language || "en").toLowerCase().split("-")[0];
  const copy = {
    en: { checking: "Checking services…", ok: "Operational", down: "Unavailable", na: "Not reported by legacy API", summaryOk: "All reported systems are operational.", summaryDown: "One or more systems could not be reached.", api: "Verification API", db: "Database", captcha: "CAPTCHA", telegram: "Telegram bot", checked: "Last checked" },
    ru: { checking: "Проверяем сервисы…", ok: "Работает", down: "Недоступен", na: "Старая версия API не сообщает", summaryOk: "Все проверенные системы работают.", summaryDown: "Не удалось связаться с одной или несколькими системами.", api: "API проверки", db: "База данных", captcha: "CAPTCHA", telegram: "Telegram-бот", checked: "Последняя проверка" },
    uk: { checking: "Перевіряємо сервіси…", ok: "Працює", down: "Недоступний", na: "Стара версія API не повідомляє", summaryOk: "Усі перевірені системи працюють.", summaryDown: "Не вдалося зв’язатися з однією або кількома системами.", api: "API перевірки", db: "База даних", captcha: "CAPTCHA", telegram: "Telegram-бот", checked: "Остання перевірка" },
    pl: { checking: "Sprawdzanie usług…", ok: "Działa", down: "Niedostępna", na: "Starsze API nie udostępnia danych", summaryOk: "Wszystkie raportowane systemy działają.", summaryDown: "Nie udało się połączyć z co najmniej jedną usługą.", api: "API weryfikacji", db: "Baza danych", captcha: "CAPTCHA", telegram: "Bot Telegram", checked: "Ostatnie sprawdzenie" }
  };
  const text = copy[locale] || copy.en;
  const config = window.SPYDERS_CONFIG || {};
  const base = String(config.API_BASE || "").replace(/\/$/, "");
  const prefix = String(config.API_PREFIX || "").replace(/\/$/, "");
  const $ = (id) => document.getElementById(id);
  $("status-summary").textContent = text.checking;

  fetch(`${base}${prefix}${prefix ? "/status" : "/ping"}`, { mode: "cors" })
    .then(async (response) => {
      if (!response.ok) throw new Error("status");
      return response.json();
    })
    .then((data) => {
      const up = data.status === "warm" || data.status === "operational";
      $("api-status").textContent = `${text.api}: ${up ? text.ok : text.down}`;
      $("database-status").textContent = `${text.db}: ${data.database ? (data.database === "connected" ? text.ok : text.down) : text.na}`;
      $("captcha-status").textContent = `${text.captcha}: ${typeof data.captchaConfigured === "boolean" ? (data.captchaConfigured ? text.ok : text.down) : text.na}`;
      $("telegram-status").textContent = `${text.telegram}: ${typeof data.telegramConfigured === "boolean" ? (data.telegramConfigured ? text.ok : text.down) : text.na}`;
      $("status-summary").textContent = up ? text.summaryOk : text.summaryDown;
      $("checked-at").textContent = `${text.checked}: ${new Date().toLocaleString()}`;
    })
    .catch(() => {
      $("status-summary").textContent = text.summaryDown;
      for (const id of ["api-status", "database-status", "captcha-status", "telegram-status"]) {
        $(id).textContent = `${id === "api-status" ? text.api : id === "database-status" ? text.db : id === "captcha-status" ? text.captcha : text.telegram}: ${text.down}`;
      }
    });
})();
