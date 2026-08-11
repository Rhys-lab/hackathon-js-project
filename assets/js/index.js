/* ---------- home page grids ---------- */
function renderEventCards(containerId, mode, limit) {
  const el = document.getElementById(containerId);
  if (!el) return;

  API.getEvents().then((events) => {
    const items = events.filter((e) => e.mode === mode).slice(0, limit || 3);

    el.innerHTML = items
      .map(
        (e) => `
      <article class="event-card" data-id="${e.id}">
        <div class="cover">
          <span class="mode-badge">${modeIcon(e.mode)} ${e.mode}</span>
          ${
            e.logo
              ? `<img src="../image/${e.logo}" alt="${e.name} logo" class="cover-logo" onerror="this.replaceWith(document.getElementById('fallback-${e.id}'))" />`
              : ""
          }
          <span id="fallback-${e.id}" class="cover-fallback"${e.logo ? ' style="display:none"' : ""}>${e.initials}</span>
        </div>
        <div class="body">
          <div class="tag-row">
            <span class="tag">${e.theme}</span>
            <span class="tag">${e.teamSize} people</span>
          </div>
          <h4>${e.name}</h4>
          <div class="meta">🗓 ${e.date} · ${e.location}</div>
          <div class="foot">
            <span class="prize">${e.prize} <small>prize pool</small></span>
            <a class="btn btn-ghost btn-sm" href="event.html?id=${e.id}">View</a>
          </div>
        </div>
      </article>
    `,
      )
      .join("");
  });
}

/* ---------- 4b. trust logos — vertical marquee ---------- */
function renderTrustLogos() {
  const track = document.getElementById("trustTrack");
  if (!track) return;

  API.getTrustLogos().then((logos) => {
    const itemsHTML = logos
      .map(
        (l) => `
      <div class="trust-logo">
        <img src="../image/${l.file}" alt="${l.name}" />
      </div>
    `,
      )
      .join("");

    track.innerHTML = itemsHTML + itemsHTML;
  });
}

document.addEventListener("DOMContentLoaded", () => {
  renderTrustLogos();
  renderEventCards("online-grid", "Online", 4);
  renderEventCards("onground-grid", "Onground", 4);
});
