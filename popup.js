const result = document.getElementById("result");
const btnSend = document.getElementById("send");
const btnConfig = document.getElementById("config");
const btnHistory = document.getElementById("openHistory");


document.addEventListener("DOMContentLoaded", () => {
  btnSend.textContent = "🔍 " + T.send;
  btnConfig.textContent = "⚙️ " + T.config;
  btnHistory.textContent = "📜 " + T.HISTORY;
});

btnHistory.addEventListener("click", () => {
  chrome.tabs.create({
    url: chrome.runtime.getURL("history.html"),
  });
});


function render(msg, cls = "") {
  result.className = `status ${cls}`;
  result.innerHTML = msg;
}

(async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab.url.includes("//killbait.com/")) {
    btnSend.disabled = true;
    render(`ℹ️ ${T.alreadyKillbait}`, "warn");
  }
})();

btnSend.addEventListener("click", async () => {
  render(`⏳ ${T.sending}`, "loading");

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

  chrome.runtime.sendMessage({ action: "sendURL", url: tab.url }, (res) => {
    if (!res) {
      render(`ℹ️ ${T.NO_SERVER_RESPONSE}`, "error");
      return;
    }

    if (res.error) {
      const msg = T[res.error] || T.ERR_UNKNOWN;
      render("❌ " + msg, "error");
      return;
    }

    if (res.data && res.data.rid) {
      chrome.storage.local.get(["newsHistory"], (data) => {
        const newsHistory = data.newsHistory || {};
        const d = res.data;

        const now = new Date().toISOString();
        const item = newsHistory[d.rid] || {};

        const originalUrl = d.original_url ?? tab.url;
        const isNonCheckable =
          originalUrl.startsWith("https://www.youtube.com/") ||
          originalUrl.startsWith("https://tiktok.com") ||
          originalUrl.startsWith("https://www.tiktok.com/");

        if (isNonCheckable) {
          item.rid = d.rid;
          item.original_url = originalUrl;
          item.original_title = "";
          item.url = "";
          item.title = "";
          item.language = d.language ?? getBrowserLanguage();
          item.status = "X";
          item.category = "";
          item.url_image = "";
          item.isclickbait_ia = null;
          item.isclickbait_users = null;
          item.reason = T.INFO_NOT_CHECKABLE_MEDIA;
          item.checked_at = now;
        } else {
          item.rid = d.rid;
          item.original_url = originalUrl;
          item.original_title = d.original_title ?? originalUrl;
          item.url = d.url ?? item.url ?? "";
          item.title = d.title ?? item.title ?? "";
          item.language = d.language ?? item.language ?? getBrowserLanguage();

          if (item.status !== "X") {
            item.status = d.status ?? item.status ?? "P";
          }

          item.category = d.category ?? item.category ?? "";
          item.url_image = d.url_image ?? item.url_image ?? "";
          item.isclickbait_ia = d.isclickbait_ia ?? item.isclickbait_ia ?? null;
          item.isclickbait_users =
            d.isclickbait_users ?? item.isclickbait_users ?? null;
          item.reason = d.reason ?? item.reason ?? "";
          item.checked_at = now;
        }

        newsHistory[d.rid] = item;
        chrome.storage.local.set({ newsHistory });
      });
    }

    let html = "";
    if (res.message) {
      // Traduce la clave usando T
      const translatedMessage = T[res.message] || res.message;
      html += translatedMessage + "<br>";
    }

    const d = res.data;
    if (d && d.title && d.url) {
      html += `<strong><a href="${d.url}" target="_blank">${d.title}</a></strong><br>`;
    }

    if (d && d.reason) {
      html +=
        '<div style="margin-top:10px">' +
        (d.isclickbait_ia
          ? `🔴 ${T.clickbaitIA}:`
          : `🟢 ${T.notClickbaitIA}:`) +
        `</div><div style="margin-top:10px"><em>${d.reason}</em></div>`;
    }

    if (d && d.reason && d.rid) {
      html += `
            <div class="kb-vote-buttons" style="margin-top:10px; display:flex; gap:6px; flex-wrap:wrap;">
              <button style="cursor:pointer;" class="kb-btn kb-yes" data-vote="true" data-rid="${
                d.rid
              }">
               👎 ${T.isClickbait}
              </button>
              <button style="cursor:pointer;" class="kb-btn kb-no" data-vote="false" data-rid="${
                d.rid
              }">
               👍 ${T.notClickbait}
              </button>
              <button style="cursor:pointer;" class="kb-btn kb-summary" data-url="${
                d.url
              }">
                📊 ${T.summary || "Resumen"}
              </button>
            </div>
          `;
    }

    // Si no hay nada que mostrar, ponemos mensaje pendiente
    if (!html && !res.message) {
      html = `ℹ️ ${T.pending}`;
    }

    render(html, "ok");
  });
});

document.getElementById("config").addEventListener("click", () => {
  if (chrome.runtime.openOptionsPage) {
    chrome.runtime.openOptionsPage();
  } else {
    window.open(chrome.runtime.getURL("options.html"));
  }
});

function getBrowserLanguage() {
  const lang = navigator.language || navigator.userLanguage || "en";
  return lang.slice(0, 2).toLowerCase();
}

document.addEventListener("click", async (e) => {
  const btn = e.target.closest("button");
  if (!btn) return;

  if (btn.classList.contains("kb-yes") || btn.classList.contains("kb-no")) {
    const vote = btn.dataset.vote === "true";
    const rid = btn.dataset.rid;

    chrome.storage.sync.get(["apikey"], async ({ apikey }) => {
      if (!apikey) {
        render(`❌ ${T.API_KEY_NOT_VALID}`, "error");
        return;
      }

      try {
        const body = new URLSearchParams({
          ridpost: rid,
          apikey: apikey,
          vote: vote,
        });

        const res = await fetch(
          "https://server1.killbait.com/api/public/clickbaitVote",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/x-www-form-urlencoded",
            },
            body: body.toString(),
          }
        );

        if (res.status === 200) {
          render(`✅ ${T.VOTE_OK}`, "ok");
        } else if (res.status === 400) {
          render(`❌ ${T.API_KEY_NOT_VALID}`, "error");
        } else if (res.status === 406) {
          render(`❌ ${T.ERR_NOT_ACCEPTABLE}`, "error");
        } else {
          render(`❌ ${T.ERR_INTERNAL}`, "error");
        }
      } catch (e) {
        render(`❌ ${T.ERR_INTERNAL}`, "error");
      }
    });
  }

  if (btn.classList.contains("kb-summary")) {
    const url = btn.dataset.url;
    if (url) {
      chrome.tabs.create({ url });
    }
  }
});

chrome.runtime.sendMessage({
  type: "RESET_DAY",
});
