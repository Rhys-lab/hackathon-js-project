/* ---------- profile.html ---------- */
function initProfilePage() {
  const content = document.getElementById("profileContent");
  if (!content) return; // not on profile.html

  const user = AUTH.requireLogin();
  if (!user) return; // requireLogin() already redirected to login.html

  const { level, intoLevel, xpForNext, pct } = AUTH.levelInfo(user.xp || 0);

  content.innerHTML = `
    <div class="profile-head">
      <div class="profile-avatar">${AUTH.initials(user.name)}</div>
      <div>
        <h1 style="font-size: 26px">${user.name}</h1>
        <p style="color: var(--ink-soft); margin: 4px 0 0">${user.email}</p>
        <div class="profile-level-chip">Level ${level} builder</div>
      </div>
    </div>
    <div class="xp-bar-wrap">
      <div class="xp-bar-labels">
        <span>${intoLevel} / ${xpForNext} XP to next level</span>
        <span>${user.xp || 0} XP total</span>
      </div>
      <div class="xp-bar-track">
        <div class="xp-bar-fill" style="width: ${pct}%"></div>
      </div>
    </div>
  `;

  const list = document.getElementById("historyList");
  const events = [...(user.joinedEvents || [])].sort(
    (a, b) => new Date(b.registeredAt) - new Date(a.registeredAt),
  );

  if (events.length === 0) {
    list.innerHTML = `<div class="empty-note">You haven't registered for any hackathons yet — <a href="hackathons.html" style="color: var(--accent); font-weight: 600">browse hackathons</a> to get started.</div>`;
  } else {
    list.innerHTML = events
      .map(
        (e) => `
          <div class="history-row">
            <span class="name">${e.eventName}${e.teamName ? ` <span style="color: var(--ink-faint); font-weight: 400">— ${e.teamName}</span>` : ""}</span>
            <span class="date">Registered ${new Date(e.registeredAt).toLocaleDateString()}</span>
          </div>
        `,
      )
      .join("");
  }

  /* achievements / badges */
  const regCount = events.length;
  const badges = [
    {
      icon: "🎬",
      label: "First steps",
      earned: regCount >= 1,
      hint: "Register for your first hackathon",
    },
    {
      icon: "🚀",
      label: "On a streak",
      earned: regCount >= 3,
      hint: "Register for 3 hackathons",
    },
    {
      icon: "🏗️",
      label: "Serial builder",
      earned: regCount >= 5,
      hint: "Register for 5 hackathons",
    },
    {
      icon: "⭐",
      label: "Level 2 builder",
      earned: (user.xp || 0) >= 100,
      hint: "Reach 100 XP",
    },
    {
      icon: "🔥",
      label: "Level 5 builder",
      earned: (user.xp || 0) >= 400,
      hint: "Reach 400 XP",
    },
  ];
  document.getElementById("badgesGrid").innerHTML = badges
    .map(
      (b) => `
        <div class="admin-stat" style="opacity: ${b.earned ? "1" : "0.45"}" title="${b.hint}">
          <div class="k" style="font-size: 22px">${b.icon}</div>
          <div class="v" style="font-size: 14px">${b.label}${b.earned ? "" : " 🔒"}</div>
        </div>
      `,
    )
    .join("");

  /* saved / bookmarked events */
  const savedEvents = [...(user.savedEvents || [])].sort(
    (a, b) => new Date(b.savedAt) - new Date(a.savedAt),
  );
  const savedList = document.getElementById("savedList");

  if (savedList) {
    if (savedEvents.length === 0) {
      savedList.innerHTML = `<div class="empty-note">You haven't saved any hackathons yet — hit "Save" on an event page to bookmark it here.</div>`;
    } else {
      savedList.innerHTML = savedEvents
        .map(
          (e) => `
            <div class="history-row">
              <span class="name">
                <a href="event.html?id=${e.eventId}" style="color: inherit">${e.eventName}</a>
              </span>
              <span class="date">Saved ${new Date(e.savedAt).toLocaleDateString()}</span>
            </div>
          `,
        )
        .join("");
    }
  }

  /* upcoming events (registered, not yet started) */
  API.getEvents().then((allEvents) => {
    const joinedIds = new Set(events.map((e) => e.eventId));
    const upcoming = allEvents.filter((e) => joinedIds.has(e.id));
    const upcomingEl = document.getElementById("upcomingList");

    if (upcoming.length === 0) {
      upcomingEl.innerHTML = `<div class="empty-note">No upcoming events on your calendar yet.</div>`;
    } else {
      upcomingEl.innerHTML = upcoming
        .map(
          (e) => `
            <div class="history-row">
              <span class="name">
                <a href="event.html?id=${e.id}" style="color: inherit">${e.name}</a>
              </span>
              <span class="date">${e.date}, 2026 · ${e.mode}</span>
            </div>
          `,
        )
        .join("");
    }
  });
}

document.addEventListener("DOMContentLoaded", () => {
  initProfilePage();
});
