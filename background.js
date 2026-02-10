function getBrowserLanguage() {
  const lang = navigator.language || navigator.userLanguage || "en";
  return lang.slice(0, 2).toLowerCase();
}

// ---------- MAIN ----------
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.action !== "sendURL") return;

  chrome.storage.sync.get(["apikey", "language"], async (cfg) => {
    if (!cfg.apikey) {
      sendResponse({ error: "ERR_API_KEY_NOT_CONFIGURED" });
      return;
    }

    const language = cfg.language || getBrowserLanguage();
    const params = new URLSearchParams();
    params.append("url", msg.url);
    params.append("language", language);
    params.append("apikey", cfg.apikey);

    try {
      const res = await fetch(
        "https://server1.killbait.com/api/public/queueURL",
        {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: params.toString(),
        }
      );

      if (!res.ok) {
        const text = await res.text();
        const errorKey = mapApiError(res.status, text);
        sendResponse({ error: errorKey });
        return;
      }

      const text = await res.text();

      let message = "";
      let data = null;

      try {
        data = JSON.parse(text);

        incrementDailyCounter(data.countToday);

        switch (data.status) {
          case "A":
          case "N":
            message = null;
            break;
          case "H":
            message = "NEWS_IN_ARCHIVE";
            break;
          case "D":
            message = "INFO_DISCARDED";
            break;
          default:
            message = "ERR_UNKNOWN";
        }
      } catch (e) {
        const ridText = text.trim();
        const ridPattern =
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

        if (ridPattern.test(ridText)) {
          message = "INFO_PENDING_PROCESS";
          data = { rid: ridText };
        } else {
          message = "❌ Respuesta inesperada del servidor.";
        }
      }

      sendResponse({ message, data });
    } catch (e) {
      sendResponse({ error: e.message });
    }
  });

  return true; 
});

chrome.storage.local.get(["day", "count"], (data) => {
  if (data.day === todayKey()) {
    updateBadge(data.count || 0);
  } else {
    chrome.storage.local.set({ day: todayKey(), count: 0 });
    updateBadge(0);
  }
});

function mapApiError(status, text) {
  const code = (text || "").trim();

  if (status === 400) {
    switch (code) {
      case "URL_NOT_VALID":
        return "ERR_URL_NOT_VALID";
      case "LANGUAGE_NOT_VALID":
        return "ERR_LANGUAGE_NOT_VALID";
      case "API_KEY_NOT_VALID":
        return "ERR_API_KEY_NOT_VALID";
      case "ONLY_TEN_URLS_BY_DAY":
        return "ERR_ONLY_TEN_URLS_BY_DAY";
      default:
        return "ERR_BAD_REQUEST";
    }
  }

  switch (status) {
    case 406:
      return "ERR_NOT_ACCEPTABLE";
    case 417:
      return "ERR_MEDIA_UNDER_REVIEW";
    case 409:
      return "ERR_ALREADY_EXISTS";
    case 500:
      return "ERR_INTERNAL";
    default:
      return "ERR_UNKNOWN";
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === "KB_APIKEY" && msg.apikey) {
    chrome.storage.sync.get("apikey", (data) => {
      if (!data.apikey) {
        chrome.storage.sync.set({ apikey: msg.apikey }, () => {
          sendResponse({ ok: true, source: "web" });
        });
      } else {
        sendResponse({ ok: false, reason: "already-set" });
      }
    });

    return true;
  }
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.tabs.query({ url: "*://killbait.com/*" }, (tabs) => {
    for (const tab of tabs) {
      if (!tab.id) continue;

      chrome.scripting
        .executeScript({
          target: { tabId: tab.id },
          files: ["content-script.js"],
        })
        .catch((err) => {
          console.warn("No se pudo inyectar en tab", tab.id, err.message);
        });
    }
  });
});

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

function updateBadge(count) {
  chrome.action.setBadgeText({ text: count > 0 ? String(count) : "" });

  chrome.action.setBadgeBackgroundColor({
    color: count >= 10 ? "#d00" : count >= 7 ? "#f90" : "#0a0",
  });
}

function incrementDailyCounter(count) {
  const today = todayKey();
  chrome.storage.local.set({ day: today, count }, () => {
    updateBadge(count);
  });
}

function checkAndResetDailyCounter() {
  const today = todayKey();

  chrome.storage.local.get(["day", "count"], (data) => {
    if (data.day !== today) {
      chrome.storage.local.set({ day: today }, () => {
        chrome.storage.local.remove("count");
        updateBadge(0);
      });
    } else {
      updateBadge(data.count || 0);
    }
  });
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === "RESET_DAY") {
    checkAndResetDailyCounter();
  }
});

chrome.runtime.onStartup.addListener(() => {
  chrome.storage.local.get(["count"], (data) => {
    updateBadge(data.count || 0);
  });
});
