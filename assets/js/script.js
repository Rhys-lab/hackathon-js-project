window.AUTH = (() => {
  const USERS_KEY = "mchack_users";
  const SESSION_KEY = "mchack_session";
  const LOGINLOG_KEY = "mchack_login_logs";

  /* ---------------- low-level storage helpers ---------------- */
  function readJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      console.warn("AUTH: failed to read", key, e);
      return fallback;
    }
  }
  function writeJSON(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  function getUsers() {
    return readJSON(USERS_KEY, []);
  }
  function saveUsers(users) {
    writeJSON(USERS_KEY, users);
  }
  function getLoginLogs() {
    return readJSON(LOGINLOG_KEY, []);
  }
  function saveLoginLogs(logs) {
    writeJSON(LOGINLOG_KEY, logs);
  }

  /* ---------------- seed a demo admin + demo user on first run ---------------- */
  function seed() {
    const users = getUsers();
    if (users.length > 0) return;

    const now = new Date().toISOString();
    saveUsers([
      {
        id: "admin-1",
        name: "Site Admin",
        email: "admin@mchack.dev",
        password: "admin123",
        role: "admin",
        xp: 0,
        joinedEvents: [],
        savedEvents: [],
        createdAt: now,
      },
      {
        id: "demo-1",
        name: "Demo Builder",
        email: "demo@mchack.dev",
        password: "demo1234",
        role: "user",
        xp: 120,
        joinedEvents: [
          {
            eventId: "nightowl-2026",
            eventName: "NightOwl Hack",
            registeredAt: now,
          },
        ],
        savedEvents: [],
        createdAt: now,
      },
    ]);
  }

  /* ---------------- session ---------------- */
  function getSession() {
    return readJSON(SESSION_KEY, null);
  }
  function setSession(userId) {
    writeJSON(SESSION_KEY, { userId });
  }
  function clearSession() {
    localStorage.removeItem(SESSION_KEY);
  }

  function getCurrentUser() {
    const session = getSession();
    if (!session) return null;
    const users = getUsers();
    return users.find((u) => u.id === session.userId) || null;
  }

  function isAdmin(user) {
    return !!user && user.role === "admin";
  }

  /* ---------------- xp / leveling ---------------- */
  const XP_PER_LEVEL = 100; // flat curve: every 100 xp = 1 level, simple for a demo

  function levelInfo(xp) {
    const level = Math.floor(xp / XP_PER_LEVEL) + 1;
    const intoLevel = xp % XP_PER_LEVEL;
    const pct = Math.round((intoLevel / XP_PER_LEVEL) * 100);
    return { level, intoLevel, xpForNext: XP_PER_LEVEL, pct };
  }

  /* ---------------- signup / login / logout ---------------- */
  function normalizeEmail(email) {
    return String(email || "")
      .trim()
      .toLowerCase();
  }

  function signup({ name, email, password, role }) {
    name = String(name || "").trim();
    email = normalizeEmail(email);
    role = role === "admin" ? "admin" : "user"; // only these two roles exist in this demo

    if (!name || !email || !password) {
      throw new Error("Please fill in your name, email, and password.");
    }
    if (password.length < 6) {
      throw new Error("Password must be at least 6 characters.");
    }

    const users = getUsers();
    if (users.some((u) => u.email === email)) {
      throw new Error("An account with that email already exists.");
    }

    const user = {
      id:
        "u-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      name,
      email,
      password, // demo only, see notice at top of file
      role,
      xp: 0,
      joinedEvents: [],
      savedEvents: [],
      createdAt: new Date().toISOString(),
    };
    users.push(user);
    saveUsers(users);
    setSession(user.id);
    recordLogin(user);
    return user;
  }

  function login({ email, password }) {
    email = normalizeEmail(email);
    const users = getUsers();
    const user = users.find((u) => u.email === email);
    if (!user || user.password !== password) {
      throw new Error("Incorrect email or password.");
    }
    setSession(user.id);
    recordLogin(user);
    return user;
  }

  function logout() {
    clearSession();
  }

  //---------------- login history (for the admin dashboard) -

  async function recordLogin(user) {
    const entry = {
      id:
        "log-" +
        Date.now().toString(36) +
        Math.random().toString(36).slice(2, 6),
      userId: user.id,
      name: user.name,
      email: user.email,
      timestamp: new Date().toISOString(),
      userAgent: navigator.userAgent,
      location: "Looking up…",
    };
    const logs = getLoginLogs();
    logs.unshift(entry);
    saveLoginLogs(logs.slice(0, 200)); // keep the log from growing forever

    try {
      const res = await fetch("https://ipapi.co/json/");
      if (res.ok) {
        const data = await res.json();
        const location = [data.city, data.region, data.country_name]
          .filter(Boolean)
          .join(", ");
        entry.location = location || "Unknown location";
        entry.ip = data.ip || null;
      } else {
        entry.location = "Unknown location";
      }
    } catch (e) {
      entry.location = "Unknown location";
    }

    const latest = getLoginLogs();
    const idx = latest.findIndex((l) => l.id === entry.id);
    if (idx !== -1) {
      latest[idx] = entry;
      saveLoginLogs(latest);
    }
  }

  /* ---------------- event registration (feeds the profile page) ---------------- */
  function registerForEvent(user, eventId, eventName, teamName) {
    const users = getUsers();
    const fresh = users.find((u) => u.id === user.id);
    if (!fresh) throw new Error("Session expired — please log in again.");

    const already = fresh.joinedEvents.some((e) => e.eventId === eventId);
    if (already) return { user: fresh, already: true };

    fresh.joinedEvents.push({
      eventId,
      eventName,
      teamName: String(teamName || "").trim() || "Solo / no team yet",
      registeredAt: new Date().toISOString(),
    });
    fresh.xp = (fresh.xp || 0) + 50; // small XP reward per registration
    saveUsers(users);
    return { user: fresh, already: false };
  }

  /* ---------------- saved / bookmarked events (feeds the profile page) ---------------- */
  function toggleSavedEvent(user, eventId, eventName) {
    const users = getUsers();
    const fresh = users.find((u) => u.id === user.id);
    if (!fresh) throw new Error("Session expired — please log in again.");

    fresh.savedEvents = fresh.savedEvents || []; // older accounts may predate this field

    const idx = fresh.savedEvents.findIndex((e) => e.eventId === eventId);
    let saved;
    if (idx !== -1) {
      fresh.savedEvents.splice(idx, 1); // already saved -> unsave
      saved = false;
    } else {
      fresh.savedEvents.push({
        eventId,
        eventName,
        savedAt: new Date().toISOString(),
      });
      saved = true;
    }

    saveUsers(users);
    return { user: fresh, saved };
  }

  function isEventSaved(user, eventId) {
    if (!user) return false;
    return (user.savedEvents || []).some((e) => e.eventId === eventId);
  }

  /* ---------------- shared nav rendering (login button <-> avatar menu) ---------------- */
  function initials(name) {
    return String(name || "?")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() || "")
      .join("");
  }

  function renderAuthNav() {
    const slots = document.querySelectorAll("[data-auth-slot]");
    if (!slots.length) return;
    const user = getCurrentUser();

    slots.forEach((slot) => {
      if (!user) {
        const back = encodeURIComponent(
          window.location.pathname.split("/").pop() + window.location.search,
        );
        slot.innerHTML = `<a href="login.html?redirect=${back}" class="btn btn-primary btn-sm">Log in / Sign up</a>`;
        return;
      }

      slot.innerHTML = `
        <div class="auth-menu">
          <button class="auth-avatar-btn" data-auth-toggle>
            <span class="auth-avatar">${initials(user.name)}</span>
            <span class="auth-name">${user.name}</span>
          </button>
          <div class="auth-dropdown" data-auth-dropdown hidden>
            <a href="profile.html">My profile</a>
            ${isAdmin(user) ? '<a href="admin/index.html">Admin dashboard</a>' : ""}
            <button type="button" data-auth-logout>Log out</button>
          </div>
        </div>
      `;

      const toggle = slot.querySelector("[data-auth-toggle]");
      const dropdown = slot.querySelector("[data-auth-dropdown]");
      toggle.addEventListener("click", (e) => {
        e.stopPropagation();
        dropdown.hidden = !dropdown.hidden;
      });
      slot.querySelector("[data-auth-logout]").addEventListener("click", () => {
        logout();
        window.location.href = "index.html";
      });
      document.addEventListener("click", () => {
        dropdown.hidden = true;
      });
    });
  }

  function applyAuthGates() {
    const user = getCurrentUser();
    document.querySelectorAll("[data-auth-required]").forEach((el) => {
      el.style.display = user ? "" : "none";
    });
  }

  function requireLogin() {
    const user = getCurrentUser();
    if (!user) {
      const back = encodeURIComponent(
        window.location.pathname.split("/").pop(),
      );
      window.location.href = `login.html?redirect=${back}`;
      return null;
    }
    return user;
  }

  function requireAdmin() {
    const user = requireLogin();
    if (!user) return null;
    if (!isAdmin(user)) {
      return null; // caller renders an access-denied state
    }
    return user;
  }

  seed();

  return {
    getUsers,
    saveUsers,
    getLoginLogs,
    getSession,
    getCurrentUser,
    isAdmin,
    levelInfo,
    signup,
    login,
    logout,
    registerForEvent,
    toggleSavedEvent,
    isEventSaved,
    renderAuthNav,
    applyAuthGates,
    requireLogin,
    requireAdmin,
    initials,
  };
})();

/* ---------- 1. static data ---------- */
const EVENTS_DATA = [
  {
    id: "aurora-online-2026",
    name: "Aurora Build Sprint",
    mode: "Online",
    theme: "Climate Tech",
    location: "Worldwide",
    date: "Aug 14 – Aug 16",
    prize: "$12,000",
    teamSize: "1–4",
    initials: "AB",
    logo: "logos/1.jpg",
  },
  {
    id: "nightowl-2026",
    name: "NightOwl Hack",
    mode: "Online",
    theme: "Dev Tools",
    location: "Worldwide",
    date: "Aug 22 – Aug 23",
    prize: "$6,500",
    teamSize: "1–3",
    initials: "NO",
    logo: "logos/2.jpg",
  },
  {
    id: "signal-2026",
    name: "Signal//Health",
    mode: "Online",
    theme: "HealthTech",
    location: "Worldwide",
    date: "Sep 5 – Sep 7",
    prize: "$9,000",
    teamSize: "2–4",
    initials: "SH",
    logo: "logos/3.jpg",
  },
  {
    id: "campus-kl-2026",
    name: "Campus Circuit KL",
    mode: "Onground",
    theme: "Open Innovation",
    location: "Kuala Lumpur, MY",
    date: "Sep 12 – Sep 13",
    prize: "$5,000",
    teamSize: "2–5",
    initials: "CK",
    logo: "logos/4.jpg",
  },
  {
    id: "founders-forge-2026",
    name: "Founders Forge",
    mode: "Onground",
    theme: "FinTech",
    location: "Singapore",
    date: "Sep 19 – Sep 21",
    prize: "$15,000",
    teamSize: "1–4",
    initials: "FF",
    logo: "logos/5.jpg",
  },
  {
    id: "byte-bazaar-2026",
    name: "Byte Bazaar",
    mode: "Onground",
    theme: "E-Commerce",
    location: "Jakarta, ID",
    date: "Oct 3 – Oct 4",
    prize: "$7,200",
    teamSize: "2–4",
    initials: "BB",
    logo: "logos/6.jpg",
  },
];

const EVENT_DETAILS = {
  "aurora-online-2026": {
    format: "Online",
    duration: "48 hours",
    registered: 312,
    entryFee: "Free",
    timeline: [
      { label: "Registration opens", date: "Jul 20", done: true },
      { label: "Team matching closes", date: "Aug 10", done: true },
      { label: "Hacking begins", date: "Aug 14, 9:00 AM", done: false },
      { label: "Submissions due", date: "Aug 16, 9:00 AM", done: false },
      { label: "Winners announced", date: "Aug 16, 6:00 PM", done: false },
    ],
    tabs: {
      overview: {
        title: "Overview",
        body: [
          "Aurora Build Sprint is a 48-hour online hackathon for teams designing practical climate-tech tools — from carbon accounting dashboards to low-power sensor firmware.",
          "Open to students and early-career builders worldwide. No prior hackathon experience required; mentors are on call for the full 48 hours.",
        ],
      },
      participants: {
        title: "Participants",
        body: [
          "312 builders have registered across 84 teams so far, joining from 22 countries.",
          "Teams of 1–4 are welcome. Solo builders can use the team-matching board to find teammates before the event starts.",
        ],
      },
      rules: {
        title: "Rules",
        body: [
          "All code, models, and designs must be started after the opening ceremony — no pre-built projects.",
          "Open-source libraries and public APIs are allowed and encouraged. Each team submits one repo and a 3-minute demo video before the deadline.",
        ],
      },
      updates: {
        title: "Updates",
        body: [
          "Aug 1 — Mentor list published, sign up for office hours on the participant dashboard.",
          "Jul 28 — Prize track for 'Best Use of Open Data' added, sponsored by a returning partner.",
        ],
      },
      gallery: {
        title: "Gallery",
        body: ["Photos and demo clips from last year's Aurora Build Sprint."],
        photos: [
          "gallery/event.jpg",
          "gallery/gp_pic.jpg",
          "gallery/overview.jpg",
          "gallery/random_pic.jpg",
          "gallery/vision.jpg",
          "gallery/winner.jpg",
        ],
      },
    },
  },

  "nightowl-2026": {
    format: "Online",
    duration: "30 hours",
    registered: 198,
    entryFee: "Free",
    timeline: [
      { label: "Registration opens", date: "Jul 22", done: true },
      { label: "Team matching closes", date: "Aug 18", done: false },
      { label: "Hacking begins", date: "Aug 22, 8:00 PM", done: false },
      { label: "Submissions due", date: "Aug 23, 6:00 AM", done: false },
      { label: "Winners announced", date: "Aug 23, 2:00 PM", done: false },
    ],
    tabs: {
      overview: {
        title: "Overview",
        body: [
          "NightOwl Hack is an overnight, 30-hour online sprint for developer-tooling ideas — CLIs, linters, debuggers, and anything that makes other developers' lives easier.",
          "Runs entirely between 8pm and 6am across time zones, with a live leaderboard and a Discord full of night-owl builders.",
        ],
      },
      participants: {
        title: "Participants",
        body: [
          "198 builders across 61 teams have registered, mostly solo developers and small duos.",
          "Teams of 1–3. The team-matching channel opens one week before the event.",
        ],
      },
      rules: {
        title: "Rules",
        body: [
          "Projects must be started at kickoff — boilerplate templates and scaffolding tools are fine, feature code is not.",
          "Any language or framework is allowed. Submit a public repo link and a short README before the deadline.",
        ],
      },
      updates: {
        title: "Updates",
        body: [
          "Aug 5 — Judging rubric published, weighted toward developer experience and polish.",
          "Jul 30 — Added a bonus track for CLI tools built with Rust or Go.",
        ],
      },
      gallery: {
        title: "Gallery",
        body: ["Screenshots and terminal recordings from past NightOwl Hacks."],
        photos: [
          "gallery/event.jpg",
          "gallery/gp_pic.jpg",
          "gallery/overview.jpg",
          "gallery/random_pic.jpg",
          "gallery/vision.jpg",
          "gallery/winner.jpg",
        ],
      },
    },
  },

  "signal-2026": {
    format: "Online",
    duration: "48 hours",
    registered: 240,
    entryFee: "Free",
    timeline: [
      { label: "Registration opens", date: "Aug 1", done: true },
      { label: "Team matching closes", date: "Aug 29", done: false },
      { label: "Hacking begins", date: "Sep 5, 9:00 AM", done: false },
      { label: "Submissions due", date: "Sep 7, 9:00 AM", done: false },
      { label: "Winners announced", date: "Sep 7, 5:00 PM", done: false },
    ],
    tabs: {
      overview: {
        title: "Overview",
        body: [
          "Signal//Health is a 48-hour online hackathon focused on practical health-tech — remote monitoring, care-access tools, and clinical-data dashboards.",
          "Open worldwide to students and professionals. Clinical mentors hold office hours throughout the event.",
        ],
      },
      participants: {
        title: "Participants",
        body: [
          "240 builders across 70 teams have registered from 18 countries so far.",
          "Teams of 2–4. A team-matching board pairs solo registrants with clinicians and designers.",
        ],
      },
      rules: {
        title: "Rules",
        body: [
          "No real patient data may be used — synthetic or public de-identified datasets only.",
          "Each team submits a repo, a 3-minute demo, and a one-page clinical-relevance note.",
        ],
      },
      updates: {
        title: "Updates",
        body: [
          "Aug 20 — Added a synthetic patient-records dataset for the diagnostics track.",
          "Aug 12 — Mentor sign-ups opened for clinicians and health-data engineers.",
        ],
      },
      gallery: {
        title: "Gallery",
        body: ["Demo clips and photos from last year's Signal//Health."],
        photos: [
          "gallery/event.jpg",
          "gallery/gp_pic.jpg",
          "gallery/overview.jpg",
          "gallery/random_pic.jpg",
          "gallery/vision.jpg",
          "gallery/winner.jpg",
        ],
      },
    },
  },

  "campus-kl-2026": {
    format: "Onground",
    duration: "30 hours",
    registered: 150,
    entryFee: "Free",
    timeline: [
      { label: "Registration opens", date: "Aug 5", done: true },
      { label: "Team matching closes", date: "Sep 5", done: false },
      { label: "Check-in & kickoff", date: "Sep 12, 9:00 AM", done: false },
      { label: "Submissions due", date: "Sep 13, 1:00 PM", done: false },
      { label: "Winners announced", date: "Sep 13, 6:00 PM", done: false },
    ],
    tabs: {
      overview: {
        title: "Overview",
        body: [
          "Campus Circuit KL is a 30-hour on-ground hackathon in Kuala Lumpur, open theme, built for students getting their first taste of competitive building.",
          "Venue, meals, and swag are included. Mentors from local tech companies are on-site for the full event.",
        ],
      },
      participants: {
        title: "Participants",
        body: [
          "150 students across 42 teams from campuses around Kuala Lumpur have registered.",
          "Teams of 2–5. Walk-in team formation happens at check-in for anyone arriving solo.",
        ],
      },
      rules: {
        title: "Rules",
        body: [
          "All builds must start at the opening ceremony; open-theme submissions in any format are welcome.",
          "Each team presents a 5-minute live demo to judges on-site — no pre-recorded submissions.",
        ],
      },
      updates: {
        title: "Updates",
        body: [
          "Aug 25 — Venue confirmed at a campus innovation hub in Kuala Lumpur.",
          "Aug 18 — Added a 'Best First-Time Team' prize track for first-time hackers.",
        ],
      },
      gallery: {
        title: "Gallery",
        body: [
          "Photos from last year's Campus Circuit KL check-in and demo night.",
        ],
        photos: [
          "gallery/event.jpg",
          "gallery/gp_pic.jpg",
          "gallery/overview.jpg",
          "gallery/random_pic.jpg",
          "gallery/vision.jpg",
          "gallery/winner.jpg",
        ],
      },
    },
  },

  "founders-forge-2026": {
    format: "Onground",
    duration: "48 hours",
    registered: 96,
    entryFee: "$25",
    timeline: [
      { label: "Registration opens", date: "Aug 10", done: true },
      { label: "Team matching closes", date: "Sep 12", done: false },
      { label: "Check-in & kickoff", date: "Sep 19, 10:00 AM", done: false },
      { label: "Submissions due", date: "Sep 21, 10:00 AM", done: false },
      { label: "Winners announced", date: "Sep 21, 6:00 PM", done: false },
    ],
    tabs: {
      overview: {
        title: "Overview",
        body: [
          "Founders Forge is a 48-hour on-ground hackathon in Singapore for fintech builders — payments, lending, and infrastructure for underserved markets.",
          "Aimed at early-career builders and first-time founders; investors and fintech engineers mentor throughout the weekend.",
        ],
      },
      participants: {
        title: "Participants",
        body: [
          "96 builders across 28 teams have registered so far, including several first-time founders.",
          "Teams of 1–4. A small entry fee covers venue, meals, and a founder toolkit for every team.",
        ],
      },
      rules: {
        title: "Rules",
        body: [
          "Projects must use at least one open banking or payments API from the approved partner list.",
          "Each team pitches live to a panel of investors and engineers; a working demo is required, slides alone are not accepted.",
        ],
      },
      updates: {
        title: "Updates",
        body: [
          "Sep 1 — Investor judging panel announced, drawn from three regional fintech funds.",
          "Aug 22 — Approved payments-API partner list published for teams to start exploring.",
        ],
      },
      gallery: {
        title: "Gallery",
        body: ["Photos and pitch-night clips from last year's Founders Forge."],
        photos: [
          "gallery/event.jpg",
          "gallery/gp_pic.jpg",
          "gallery/overview.jpg",
          "gallery/random_pic.jpg",
          "gallery/vision.jpg",
          "gallery/winner.jpg",
        ],
      },
    },
  },

  "byte-bazaar-2026": {
    format: "Onground",
    duration: "30 hours",
    registered: 210,
    entryFee: "$15",
    timeline: [
      { label: "Registration opens", date: "Aug 15", done: true },
      { label: "Team matching closes", date: "Sep 25", done: false },
      { label: "Check-in & kickoff", date: "Oct 3, 9:00 AM", done: false },
      { label: "Submissions due", date: "Oct 4, 3:00 PM", done: false },
      { label: "Winners announced", date: "Oct 4, 7:00 PM", done: false },
    ],
    tabs: {
      overview: {
        title: "Overview",
        body: [
          "Byte Bazaar is a 30-hour on-ground hackathon in Jakarta for e-commerce builders — checkout flows, seller tools, and logistics tech for the region's online marketplaces.",
          "Venue and meals are included; a small entry fee covers swag and the after-party.",
        ],
      },
      participants: {
        title: "Participants",
        body: [
          "210 builders across 58 teams have registered, mostly from campuses and startups around Jakarta.",
          "Teams of 2–4. Team-matching happens at a mixer the evening before kickoff.",
        ],
      },
      rules: {
        title: "Rules",
        body: [
          "Projects must connect to at least one of the provided sandbox commerce APIs.",
          "Each team submits a repo and demos live to judges; remote or pre-recorded demos are not accepted.",
        ],
      },
      updates: {
        title: "Updates",
        body: [
          "Sep 20 — Sandbox commerce API credentials released to registered teams.",
          "Sep 10 — Added a 'Best Logistics Hack' prize track sponsored by a regional delivery partner.",
        ],
      },
      gallery: {
        title: "Gallery",
        body: ["Photos from last year's Byte Bazaar demo floor in Jakarta."],
        photos: [
          "gallery/event.jpg",
          "gallery/gp_pic.jpg",
          "gallery/overview.jpg",
          "gallery/random_pic.jpg",
          "gallery/vision.jpg",
          "gallery/winner.jpg",
        ],
      },
    },
  },
};

// Company logos shown in the "trusted by teams at" strip.
const TRUST_LOGOS = [
  { name: "AWS", file: "aws.png" },
  { name: "Google", file: "google.png" },
  { name: "Intel", file: "intel.png" },
  { name: "Microsoft", file: "microsoft.png" },
  { name: "Nvidia", file: "navidia.png" },
  { name: "TSMC", file: "tsmc.png" },
  { name: "Amazon", file: "amazon.png" },
  { name: "Cisco", file: "cisco.png" },
  { name: "IBM", file: "IBM.png" },
  { name: "Meta", file: "meta.png" },
];

function apiFetch(data, delay) {
  return new Promise((resolve) => {
    setTimeout(() => resolve(data), delay || 200);
  });
}

const EVENTS_STORE_KEY = "mchack_custom_events";
const EVENTS_DELETED_KEY = "mchack_deleted_event_ids";

function readEventsJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (e) {
    return fallback;
  }
}
function writeEventsJSON(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

function getCustomEvents() {
  return readEventsJSON(EVENTS_STORE_KEY, []);
}
function getDeletedEventIds() {
  return readEventsJSON(EVENTS_DELETED_KEY, []);
}
function getAllEvents() {
  const deleted = new Set(getDeletedEventIds());
  const seed = EVENTS_DATA.filter((e) => !deleted.has(e.id));
  return [...seed, ...getCustomEvents()];
}
function getEventDetailById(id) {
  const custom = getCustomEvents().find((e) => e.id === id);
  if (custom && custom.detail) return custom.detail;
  return EVENT_DETAILS[id] || defaultEventDetail();
}
function defaultEventDetail() {
  return {
    format: "Online",
    duration: "TBA",
    registered: 0,
    entryFee: "Free",
    timeline: [{ label: "Registration opens", date: "TBA", done: false }],
    tabs: {
      overview: {
        title: "Overview",
        body: ["Details for this event are coming soon."],
      },
      participants: {
        title: "Participants",
        body: ["No participants yet — be the first to register."],
      },
      rules: {
        title: "Rules",
        body: ["Rules will be published closer to the event."],
      },
      updates: { title: "Updates", body: ["No updates yet."] },
      gallery: { title: "Gallery", body: ["No photos yet."], photos: [] },
    },
  };
}
function slugify(str) {
  return (
    String(str || "")
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "") || "event-" + Date.now().toString(36)
  );
}

const EVENTS_ADMIN = {
  list() {
    return getAllEvents();
  },
  create(fields) {
    const id = slugify(fields.name) + "-" + Date.now().toString(36).slice(-4);
    const event = {
      id,
      name: fields.name || "Untitled event",
      mode: fields.mode === "Onground" ? "Onground" : "Online",
      theme: fields.theme || "Open Innovation",
      location: fields.location || "Worldwide",
      date: fields.date || "TBA",
      prize: fields.prize || "TBA",
      teamSize: fields.teamSize || "1–4",
      initials: (fields.name || "EV").slice(0, 2).toUpperCase(),
      logo: "",
      detail: defaultEventDetail(),
    };
    const custom = getCustomEvents();
    custom.push(event);
    writeEventsJSON(EVENTS_STORE_KEY, custom);
    return event;
  },
  update(id, fields) {
    const custom = getCustomEvents();
    const idx = custom.findIndex((e) => e.id === id);
    if (idx !== -1) {
      custom[idx] = { ...custom[idx], ...fields };
      writeEventsJSON(EVENTS_STORE_KEY, custom);
      return custom[idx];
    }
    // it's a seed event: fork it into a custom override with the same id
    const seedEvent = EVENTS_DATA.find((e) => e.id === id);
    if (!seedEvent) return null;
    const merged = { ...seedEvent, ...fields, detail: getEventDetailById(id) };
    custom.push(merged);
    writeEventsJSON(EVENTS_STORE_KEY, custom);
    return merged;
  },
  remove(id) {
    const custom = getCustomEvents().filter((e) => e.id !== id);
    writeEventsJSON(EVENTS_STORE_KEY, custom);
    if (EVENTS_DATA.some((e) => e.id === id)) {
      const deleted = getDeletedEventIds();
      if (!deleted.includes(id)) {
        deleted.push(id);
        writeEventsJSON(EVENTS_DELETED_KEY, deleted);
      }
    }
  },
};

const API = {
  getEvents() {
    return apiFetch(getAllEvents());
  },
  getEventById(id) {
    return apiFetch(getAllEvents().find((e) => e.id === id) || null);
  },
  getEventDetail(id) {
    return apiFetch(getEventDetailById(id));
  },
  getTrustLogos() {
    return apiFetch(TRUST_LOGOS, 150);
  },
};

/* ---------- 3. small reusable helpers ---------- */
function modeIcon(mode) {
  return mode === "Online" ? "🌐" : "📍";
}

/* ---------- 5. generic UI wiring used across pages ---------- */
function initMobileNav() {
  const btn = document.getElementById("navToggle");
  const links = document.querySelector(".nav-links");
  if (!btn || !links) return;
  btn.addEventListener("click", () => {
    const isOpen = links.style.display === "flex";
    links.style.display = isOpen ? "none" : "flex";
    links.style.cssText +=
      "position:absolute; top:72px; left:0; right:0; background:#fff; flex-direction:column; padding:16px 28px; border-bottom:1px solid var(--border);";
  });
}

function initScrollToTop() {
  const btn = document.createElement("button");
  btn.className = "scroll-top-btn";
  btn.id = "scrollTopBtn";
  btn.type = "button";
  btn.setAttribute("aria-label", "Scroll to top");
  btn.innerHTML = "↑";
  document.body.appendChild(btn);

  const toggleVisibility = () => {
    btn.classList.toggle("is-visible", window.scrollY > 300);
  };

  window.addEventListener("scroll", toggleVisibility);
  toggleVisibility(); // in case the page loads already scrolled

  btn.addEventListener("click", () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
}

/* Returns "Mobile" / "Tablet" / "Desktop" based on the same breakpoints
   used in style.css (680px / 980px). */
function getViewportMode() {
  const w = window.innerWidth;
  if (w <= 680) return "Mobile";
  if (w <= 980) return "Tablet";
  return "Desktop";
}
// exposed globally so other scripts (or the console) can do a quick check
window.isMobileViewport = () => getViewportMode() === "Mobile";

function initResponsiveCheck() {
  const btn = document.createElement("button");
  btn.className = "responsive-check-btn";
  btn.id = "responsiveCheckBtn";
  btn.type = "button";
  btn.setAttribute("aria-label", "Check mobile responsive");
  btn.innerHTML = "📱";

  const panel = document.createElement("div");
  panel.className = "responsive-check-panel";
  panel.id = "responsiveCheckPanel";
  panel.innerHTML =
    '<span class="rc-mode" id="rcMode"></span><span class="rc-size" id="rcSize"></span>';

  document.body.appendChild(btn);
  document.body.appendChild(panel);

  const modeEl = panel.querySelector("#rcMode");
  const sizeEl = panel.querySelector("#rcSize");

  const update = () => {
    const mode = getViewportMode();
    modeEl.textContent = `${mode} view`;
    sizeEl.textContent = `${window.innerWidth} × ${window.innerHeight}px`;
    btn.classList.toggle("is-active", mode === "Mobile");
  };

  update();
  window.addEventListener("resize", update);

  btn.addEventListener("click", () => {
    panel.classList.toggle("is-open");
    if (panel.classList.contains("is-open")) update();
  });
}

function initNavSearch() {
  const input = document.getElementById("navSearch");
  if (!input) return; // only host.html has this element

  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      const keyword = event.target.value.trim();
      if (keyword) {
        window.location.href = `hackathons.html?search=${encodeURIComponent(keyword)}`;
      }
    }
  });
}

function initHeroSearchProxy() {
  const heroInput = document.getElementById("heroSearch");
  const heroBtn = document.getElementById("heroSearchBtn");
  const navSearch = document.getElementById("navSearch");
  if (!heroInput || !navSearch) return; // only index.html has both

  heroInput.setAttribute("readonly", "true");

  const focusRealSearch = () => {
    navSearch.scrollIntoView({ behavior: "smooth", block: "center" });
    navSearch.focus();
  };

  heroInput.addEventListener("focus", focusRealSearch);
  heroInput.addEventListener("click", focusRealSearch);
  if (heroBtn) heroBtn.addEventListener("click", focusRealSearch);
}

function initUploadDropzone() {
  const dropZone = document.getElementById("dropZone");
  const fileInput = document.getElementById("fileInput");
  if (!dropZone || !fileInput) return; // only host.html has these elements

  dropZone.addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", (e) =>
    handleFiles(e.target.files, dropZone),
  );
}

function handleFiles(files, dropZone) {
  if (!files || files.length === 0) return;

  const file = files[0];
  const maxSize = 2 * 1024 * 1024;
  const allowedTypes = ["image/png", "image/svg+xml"];

  if (!allowedTypes.includes(file.type)) {
    alert("Please upload only PNG or SVG files.");
    return;
  }

  if (file.size > maxSize) {
    alert("File size exceeds 2MB. Please choose a smaller file.");
    return;
  }

  dropZone.innerHTML = `<b>Selected:</b> ${file.name} (${(file.size / 1024 / 1024).toFixed(2)} MB)`;

  console.log("File accepted successfully:", file);
}

function initForms() {
  document.querySelectorAll("form[data-fake-submit]").forEach((form) => {
    form.addEventListener("submit", (ev) => {
      ev.preventDefault();

      if (form.hasAttribute("data-requires-login")) {
        const user = window.AUTH ? AUTH.getCurrentUser() : null;
        if (!user) {
          const back = encodeURIComponent(
            window.location.pathname.split("/").pop() + window.location.search,
          );
          window.location.href = `login.html?redirect=${back}`;
          return;
        }
      }

      const btn = form.querySelector("button[type='submit']");
      if (!btn) return;
      const original = btn.textContent;
      btn.textContent = "Submitted ✓";
      btn.disabled = true;
      setTimeout(() => {
        btn.textContent = original;
        btn.disabled = false;
        form.reset();
      }, 2200);
    });
  });
}

function setSaveBtnVisual(btn, saved) {
  btn.dataset.saved = String(saved);
  btn.textContent = saved ? "Saved ✓" : "Save";
  btn.classList.toggle("btn-ghost", saved);
  btn.classList.toggle("btn-outline", !saved);
}

function initSaveButtons() {
  const user = window.AUTH ? AUTH.getCurrentUser() : null;

  document.querySelectorAll("[data-save-btn]").forEach((btn) => {
    if (!user) {
      btn.style.display = "none";
      return;
    }
    btn.style.display = "";

    const eventId = btn.dataset.eventId;

    // reflect real saved state from storage every time we (re)render this button
    if (eventId) {
      setSaveBtnVisual(btn, AUTH.isEventSaved(user, eventId));
    }

    if (btn.dataset.wired === "true") return; // avoid double-binding on re-render
    btn.dataset.wired = "true";
    btn.addEventListener("click", () => {
      if (!eventId) {
        console.warn("Save button is missing data-event-id — nothing to save.");
        return;
      }
      const current = window.AUTH ? AUTH.getCurrentUser() : null;
      if (!current) return; // logged out mid-session

      const { saved } = AUTH.toggleSavedEvent(
        current,
        eventId,
        btn.dataset.eventName || eventId,
      );
      setSaveBtnVisual(btn, saved);
    });
  });
}

function setFooterYear() {
  document.querySelectorAll("[data-year]").forEach((el) => {
    el.textContent = new Date().getFullYear();
  });
}

/* ---------- boot: things every page needs ---------- */
document.addEventListener("DOMContentLoaded", () => {
  initMobileNav();
  initScrollToTop();
  initResponsiveCheck();
  initForms();
  initSaveButtons();
  setFooterYear();
  initNavSearch();
  initUploadDropzone();
  if (window.AUTH) {
    AUTH.renderAuthNav(); // login button <-> avatar menu
    AUTH.applyAuthGates(); // hide Host links/buttons from guests
  }
  initHeroSearchProxy();
});
