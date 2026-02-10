const btnClearHistory = document.getElementById("clearHistory");
const btnRefreshHistory = document.getElementById("refreshHistory");

document.addEventListener("DOMContentLoaded", () => {
  if (!window.T) return;

  document.getElementById("pageTitle").textContent = T.historyPageTitle;
  document.getElementById("mainTitle").textContent = T.historyMainTitle;
  document.getElementById("activeTitle").textContent = T.historyActiveTitle;
  document.getElementById("discardedTitle").textContent =
    T.historyDiscardedTitle;
  btnClearHistory.textContent = window.T.CLEAR_HISTORY;
  btnRefreshHistory.textContent = window.T.REFRESH_HISTORY;

  btnClearHistory.addEventListener("click", () => {
    if (!confirm(T.CLEAR_HISTORY + "?")) return;

    chrome.storage.local.set({ newsHistory: {} }, () => {
      renderHistoryTable(document.getElementById("historyActive"), []);
      renderHistoryTable(document.getElementById("historyDiscarded"), []);
      checkHistoryButton();
      alert(T.HISTORY_CLEARED + " ✅");
    });
  });

  btnRefreshHistory.addEventListener("click", () => {
    window.location.reload();
  });
});

function renderHistoryTable(container, items) {
  if (!items || items.length === 0) {
    container.innerHTML = `<p class="empty-history">${T.historyEmpty}</p>`;
    return;
  }

  const lang = getBrowserLanguage();

  const headers =
    lang === "es"
      ? [
        "",
        "Noticia original:",
        "Resumen:",
        "Idioma:",
        "Categoría:",
        "Decisión IA:",
        "Motivo IA:",
        "Decisión final (usuarios):",
        "Estado:",
        "Fecha de comprobación:",
      ]
      : [
        "",
        "Original news:",
        "Summary:",
        "Language:",
        "Category:",
        "AI decision:",
        "AI Reason:",
        "Final decision (users):",
        "Status:",
        "Check date:",
      ];

  let html = `<table><tr>`;
  headers.forEach((h, i) => {
    html += `<th style="text-align:left;padding-left:8px">${h}</th>`;
  });
  html += `</tr>`;

  items.forEach((item) => {
    html += `
        <tr>
          <td>${item.url_image ? `<img src="${item.url_image}" width="50">` : ""
      }</td>
          <td><a href="${item.original_url}" target="_blank">${item.original_title || item.original_url
      }</a></td>
          <td><a href="${item.url}" target="_blank">${item.title || item.url
      }</a></td>
          <td><a href="https://killbait.com/?language=${item.language
      }" target="_blank">${item.language === "es" ? "Español" : "English"
      }</a></td>
          <td><a href="https://killbait.com/posts/published?category=${item.category || ""
      }" target="_blank">${item.category || ""}</a></td>
          <td style="text-align:center;">
          ${item.status === "P"
        ? "⏳"
        : item.isclickbait_ia === null
          ? "❌"
          : item.isclickbait_ia
            ? "🔴"
            : "🟢"
      }
        </td>
        <td>${item.reason || ""}</td>
        <td style="text-align:center;">
          ${item.status === "P"
        ? "⏳"
        : item.isclickbait_users === null
          ? "❌"
          : item.isclickbait_users
            ? "🔴"
            : "🟢"
      }
        </td>
        
          <td>${mapStatus(item.status, item.isclickbait_users)}</td>
          <td>${item.checked_at ? new Date(item.checked_at).toLocaleString() : ""
      }</td>
        </tr>
      `;
  });

  html += "</table>";
  container.innerHTML = html;
}

function renderHistoryTables()
{
  chrome.storage.local.get(["newsHistory"], (data) => {
    const history = Object.values(data.newsHistory || []);

    history.sort((a, b) => new Date(b.checked_at) - new Date(a.checked_at));

    const active = history.filter(
      (item) => item.status !== "D" && item.status != "X"
    );
    const discarded = history.filter(
      (i) => i.status === "D" || i.status === "X"
    );

    renderHistoryTable(document.getElementById("historyActive"), active);

    renderHistoryTable(document.getElementById("historyDiscarded"), discarded);
  });
}



function getBrowserLanguage() {
  const lang = navigator.language || navigator.userLanguage || "en";
  return lang.slice(0, 2).toLowerCase();
}

function mapStatus(status, isclickbait_users) {
  const isSpanish = getBrowserLanguage() == "es";

  const labels = isSpanish
    ? {
      checked: "Comprobada",
      pending: "En proceso",
      discarded: "Descartada",
      unverifiable: "No comprobable",
    }
    : {
      checked: "Checked",
      pending: "Processing",
      discarded: "Discarded",
      unverifiable: "Unverifiable",
    };

  switch (status) {
    case "A":
    case "N":
    case "H":
      return labels.checked;
    case "P":
      return labels.pending;
    case "D":
      if (isclickbait_users) {
        return labels.discarded;
      } else {
        return labels.unverifiable;
      }
    case "X":
      return labels.unverifiable;
    default:
      return status;
  }
}

async function recheckPendingNews() {
  chrome.storage.sync.get(["apikey"], async (cfg) => {
    if (!cfg.apikey) return;

    chrome.storage.local.get(["newsHistory"], async (data) => {
      const newsHistory = data.newsHistory || {};
      const pendingItems = Object.values(newsHistory).filter(
        (item) => item.status === "P"
      );

      if (pendingItems.length === 0) return;

      let changed = false;

      for (const item of pendingItems) {
        try {
          const res = await fetch(
            `https://server1.killbait.com/api/public/checkURL` +
            `?ridpost=${encodeURIComponent(item.rid)}` +
            `&apikey=${encodeURIComponent(cfg.apikey)}`
          );

          if (res.status === 406) {
            item.status = "D";
            changed = true;
            continue;
          }

          if (!res.ok) continue;

          const text = await res.text();

          try {
            const json = JSON.parse(text);

            if (json.status === "D") {
              item.status = "D";
              changed = true;
              continue;
            }

            Object.assign(item, {
              url: json.url || item.url,
              title: json.title || item.title,
              original_url: json.original_url || item.original_url,
              original_title: json.original_title || item.original_title,
              language: json.language || item.language,
              category: json.category || item.category,
              url_image: json.url_image || item.url_image,
              isclickbait_ia: json.isclickbait_ia ?? item.isclickbait_ia,
              isclickbait_users:
                json.isclickbait_users ?? item.isclickbait_users,
              reason: json.reason || item.reason,
              status: json.status,
              checked_at: new Date().toISOString(),
            });

            changed = true;
          } catch {
            continue;
          }
        } catch (e) {
          continue;
        }
      }

      if (changed) {
        chrome.storage.local.set({ newsHistory }, () => {
          renderHistoryTables();
        });
      }
    });
  });
}

document.addEventListener("DOMContentLoaded", () => {
  renderHistoryTables();
  recheckPendingNews();
  const legends = [
    { id: "legendPending", text: T.pending },
    { id: "legendNotClickbait", text: T.notClickbait },
    { id: "legendClickbait", text: T.clickbait },
    { id: "legendNotCheckable", text: T.NOT_CHECKABLE_MEDIA },

    { id: "legendPendingDiscarded", text: T.pending },
    { id: "legendNotClickbaitDiscarded", text: T.notClickbait },
    { id: "legendClickbaitDiscarded", text: T.clickbait },
    { id: "legendNotCheckableDiscarded", text: T.NOT_CHECKABLE_MEDIA },
  ];

  legends.forEach((l) => {
    const el = document.getElementById(l.id);
    if (el) el.textContent = l.text;
  });

  checkHistoryButton();
});

function checkHistoryButton() {
  chrome.storage.local.get(["newsHistory"], (data) => {
    const hasHistory =
      data.newsHistory && Object.keys(data.newsHistory).length > 0;
    btnClearHistory.disabled = !hasHistory;
  });
}
