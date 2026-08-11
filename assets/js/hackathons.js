
/* ----------  (hackathons.html) ---------- */
function renderListingRows(filterMode, query) {
  const el = document.getElementById("listing-rows");
  if (!el) return;
  const q = (query || "").toLowerCase();

  API.getEvents().then((events) => {
    const items = events.filter((e) => {
      const modeOk = filterMode === "All" || e.mode === filterMode;
      const queryOk =
        !q ||
        e.name.toLowerCase().includes(q) ||
        e.theme.toLowerCase().includes(q);
      return modeOk && queryOk;
    });

    const countEl = document.getElementById("result-count");
    if (countEl) countEl.textContent = items.length;

    if (!items.length) {
      el.innerHTML = `<p style="color:var(--ink-faint); font-size:13.5px; padding:24px 0;">No hackathons match that search yet — try another keyword.</p>`;
      return;
    }

    el.innerHTML = items
      .map(
        (e) => `
      <a class="list-row" href="event.html?id=${e.id}">
        <div class="thumb">
          ${
            e.logo
              ? `<img src="../image/${e.logo}" alt="${e.name} logo" class="thumb-logo" onerror="this.replaceWith(document.getElementById('list-fallback-${e.id}'))" />`
              : ""
          }
          <span id="list-fallback-${e.id}" class="thumb-fallback"${e.logo ? ' style="display:none"' : ""}>${e.initials}</span>
        </div>
        <div class="info">
          <h4>${e.name}</h4>
          <div class="meta">
            <span><i>${modeIcon(e.mode)}</i>${e.mode}</span>
            <span><i>#</i>${e.theme}</span>
            <span><i>🗓</i>${e.date}</span>
            <span><i>📍</i>${e.location}</span>
          </div>
        </div>
        <div class="right">
          <div class="prize">${e.prize}</div>
          <div class="meta">team of ${e.teamSize}</div>
        </div>
      </a>
    `,
      )
      .join("");
  });
}

function initListingFilters() {
  const rail = document.getElementById("filter-rail");
  const searchInput = document.getElementById("listing-search");
  if (!rail && !searchInput) return;

  let activeMode = "All";

  // Prefill from ?search= if the nav search box sent us here.
  const params = new URLSearchParams(window.location.search);
  const initialQuery = params.get("search") || "";
  if (searchInput && initialQuery) searchInput.value = initialQuery;

  if (rail) {
    rail.querySelectorAll(".filter-opt[data-mode]").forEach((opt) => {
      opt.addEventListener("click", () => {
        rail
          .querySelectorAll(".filter-opt[data-mode]")
          .forEach((o) => o.classList.remove("active"));
        opt.classList.add("active");
        activeMode = opt.dataset.mode;
        renderListingRows(activeMode, searchInput ? searchInput.value : "");
      });
    });
  }

  if (searchInput) {
    searchInput.addEventListener("input", () => {
      renderListingRows(activeMode, searchInput.value);
    });
  }

  renderListingRows(activeMode, initialQuery);
}

document.addEventListener("DOMContentLoaded", () => {
  initListingFilters();
});
