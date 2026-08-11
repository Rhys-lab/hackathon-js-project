const EVENT_TAB_ORDER = [
  ["overview", "Overview"],
  ["participants", "Participants"],
  ["rules", "Rules"],
  ["updates", "Updates"],
  ["gallery", "Gallery"],
];

function renderEventHero(event) {
  const hero = document.getElementById("event-hero-content");
  if (!hero) return;

  hero.innerHTML = `
    <div class="event-hero-top">
      <div class="event-title-block">
        <p class="eyebrow">${event.id}</p>
        <h1>${event.name}</h1>
        <div class="meta-row">
          <span><i>${modeIcon(event.mode)}</i>${event.mode} · ${event.location}</span>
          <span><i>🗓</i>${event.date}, 2026</span>
          <span><i>👥</i>Teams of ${event.teamSize}</span>
          <span><i>🏆</i>${event.prize} prize pool</span>
        </div>
      </div>
      <div class="event-cta-block">
        <button
          class="btn btn-outline"
          data-save-btn
          data-saved="false"
          data-event-id="${event.id}"
          data-event-name="${event.name}"
        >
          Save
        </button>
        <a href="#register" class="btn btn-primary">Register now</a>
      </div>
    </div>
  `;
}

function renderEventSidebar(event, detail) {
  const sidebar = document.getElementById("event-sidebar");
  if (!sidebar) return;

  sidebar.innerHTML = `
    <div class="side-card">
      <h5>Quick facts</h5>
      <div class="stat-line"><span>Format</span><b>${detail.format}</b></div>
      <div class="stat-line"><span>Duration</span><b>${detail.duration}</b></div>
      <div class="stat-line"><span>Registered</span><b>${detail.registered}</b></div>
      <div class="stat-line"><span>Prize pool</span><b>${event.prize}</b></div>
      <div class="stat-line"><span>Entry fee</span><b>${detail.entryFee}</b></div>
    </div>
    <div class="side-card">
      <h5>Timeline</h5>
      ${detail.timeline
        .map(
          (t) => `
        <div class="timeline-item${t.done ? " done" : ""}">
          <span class="dot"></span>
          <div>
            <div class="t">${t.label}</div>
            <div class="d">${t.date}</div>
          </div>
        </div>
      `,
        )
        .join("")}
    </div>
    <button id="register" type="button" class="btn btn-primary btn-block">Register now</button>
  `;

  initEventRegisterButton(event);
}

function initEventRegisterButton(event) {
  const btn = document.getElementById("register");
  if (!btn) return;

  const user = window.AUTH ? AUTH.getCurrentUser() : null;
  if (user && user.joinedEvents.some((e) => e.eventId === event.id)) {
    btn.textContent = "Registered ✓";
    btn.disabled = true;
  }

  btn.addEventListener("click", () => {
    if (!window.AUTH) return;
    const current = AUTH.getCurrentUser();
    if (!current) {
      const back = encodeURIComponent(
        window.location.pathname.split("/").pop() + window.location.search,
      );
      window.location.href = `login.html?redirect=${back}`;
      return;
    }
    openEventRegisterModal(event, current, btn);
  });
}

/* ---------------- simple hackathon registration form (name / email / team) ---------------- */
function openEventRegisterModal(event, user, triggerBtn) {
  let overlay = document.getElementById("regModalOverlay");
  if (overlay) overlay.remove();

  overlay = document.createElement("div");
  overlay.id = "regModalOverlay";
  overlay.className = "modal-overlay";
  overlay.innerHTML = `
    <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="regModalTitle">
      <button type="button" class="modal-close" data-modal-close aria-label="Close">✕</button>
      <h3 id="regModalTitle">Register for ${event.name}</h3>
      <p class="modal-sub">Just a few details — takes a few seconds.</p>
      <form id="regForm">
        <div class="field">
          <label for="regName">Name</label>
          <input type="text" id="regName" value="${user.name}" required />
        </div>
        <div class="field">
          <label for="regEmail">Email</label>
          <input type="email" id="regEmail" value="${user.email}" required />
        </div>
        <div class="field">
          <label for="regTeam">Team name <span style="color: var(--ink-faint); font-weight: 400">(optional)</span></label>
          <input type="text" id="regTeam" placeholder="e.g. Night Owls" />
        </div>
        <button type="submit" class="btn btn-primary btn-block">Confirm registration</button>
      </form>
    </div>
  `;
  document.body.appendChild(overlay);

  function closeModal() {
    overlay.remove();
  }
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) closeModal();
  });
  overlay
    .querySelector("[data-modal-close]")
    .addEventListener("click", closeModal);

  overlay.querySelector("#regForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const teamName = document.getElementById("regTeam").value;
    const { already } = AUTH.registerForEvent(
      user,
      event.id,
      event.name,
      teamName,
    );
    triggerBtn.textContent = already ? "Registered ✓" : "Registered ✓ (+50 XP)";
    triggerBtn.disabled = true;
    closeModal();
  });
}

function renderEventTabs(tabsData) {
  const tabsContainer = document.getElementById("event-tabs");
  const panel = document.getElementById("event-panel");
  if (!tabsContainer || !panel) return;
  tabsContainer.innerHTML = EVENT_TAB_ORDER.map(
    ([key, label], i) =>
      `<button class="event-tab${i === 0 ? " active" : ""}" data-tab="${key}">${label}</button>`,
  ).join("");

  function paint(key) {
    const data = tabsData[key];
    if (!data) return;

    if (key === "gallery") {
      const photos = data.photos || [];
      panel.innerHTML = `
        <h3>${data.title}</h3>
        <p>${data.body[0]}</p>
        <div class="gallery-grid">${
          photos.length
            ? photos
                .map(
                  (p) => `
                <div class="gallery-photo">
                  <img src="../image/${p}" alt="${data.title} photo" onerror="this.parentElement.classList.add('gallery-photo-empty'); this.remove();" />
                </div>
              `,
                )
                .join("")
            : Array.from({ length: 6 })
                .map(() => "<div></div>")
                .join("")
        }</div>
      `;
    } else {
      panel.innerHTML =
        `<h3>${data.title}</h3>` + data.body.map((p) => `<p>${p}</p>`).join("");
    }
  }

  tabsContainer.querySelectorAll(".event-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      tabsContainer
        .querySelectorAll(".event-tab")
        .forEach((t) => t.classList.remove("active"));
      tab.classList.add("active");
      paint(tab.dataset.tab);
    });
  });

  paint("overview");
}

function initEventPage() {
  const hero = document.getElementById("event-hero-content");
  const tabsContainer = document.getElementById("event-tabs");
  const panel = document.getElementById("event-panel");
  if (!hero || !tabsContainer || !panel) return; // not on event.html

  const params = new URLSearchParams(window.location.search);
  const eventId = params.get("id") || "aurora-online-2026";

  Promise.all([API.getEventById(eventId), API.getEventDetail(eventId)]).then(
    ([event, detail]) => {
      if (!event || !detail) {
        panel.innerHTML = `
          <h3>Event not found</h3>
          <p>We couldn't find a hackathon with id "${eventId}". Try browsing all hackathons instead.</p>
        `;
        return;
      }
      renderEventHero(event);
      renderEventSidebar(event, detail);
      renderEventTabs(detail.tabs);
      initSaveButtons(); 
    },
  );
}

document.addEventListener("DOMContentLoaded", () => {
  initEventPage();
});
