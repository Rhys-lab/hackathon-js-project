// admin 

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
        password: "admin123", // demo only — see notice at top of file
        role: "admin",
        xp: 0,
        joinedEvents: [],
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
      id: "u-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      name,
      email,
      password, // demo only, see notice at top of file
      role,
      xp: 0,
      joinedEvents: [],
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

  /* ---------------- login history (for the admin dashboard) ----------------
     Location is looked up client-side from a free public IP-geolocation API,
     so it's only ever an approximate city/country — not precise tracking.
     If the lookup fails (offline, rate-limited, blocked) we just log
     "Unknown location" rather than blocking sign-in. */
  async function recordLogin(user) {
    const entry = {
      id: "log-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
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
      slot
        .querySelector("[data-auth-logout]")
        .addEventListener("click", () => {
          logout();
          window.location.href = "index.html";
        });
      document.addEventListener("click", () => {
        dropdown.hidden = true;
      });
    });
  }

  /* Hides every element marked [data-auth-required] when nobody is signed in,
     and reveals them again once someone logs in. Used to keep host-only
     links/buttons (e.g. "Host a hackathon") out of sight for guests instead
     of just letting them click through to a login wall. */
  function applyAuthGates() {
    const user = getCurrentUser();
    document.querySelectorAll("[data-auth-required]").forEach((el) => {
      el.style.display = user ? "" : "none";
    });
  }

  /* Redirects to login.html if nobody is signed in. Returns the user (or null
     right before the redirect happens — the caller should just stop rendering). */
  function requireLogin() {
    const user = getCurrentUser();
    if (!user) {
      const back = encodeURIComponent(window.location.pathname.split("/").pop());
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

/* ---------- 2b. events store (admin CRUD) ----------
   EVENTS_DATA / EVENT_DETAILS above are the seed/demo data. Admin edits are
   layered on top in localStorage so the "GET" functions below always return
   the combined, current picture without mutating the original seed arrays. */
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

/* ---------- 4a. home page grids ---------- */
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

    // Duplicate the list once so the CSS marquee-vertical keyframes
    // (translateY 0 -> -50%) loop seamlessly instead of jumping.
    track.innerHTML = itemsHTML + itemsHTML;
  });
}

/* ---------- 4c. listing rows (hackathons.html) ---------- */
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

/* ---------- 4d. event detail page ---------- */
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
        <button class="btn btn-outline" data-save-btn data-saved="false">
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
    // name/email fields are shown for confirmation; the account record is
    // the source of truth, so registration is tied to the logged-in user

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

  // Every tab (overview / participants / rules / updates / gallery) is
  // open to everyone — logging in is only required to actually register.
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
      initSaveButtons(); // hero was just injected, wire up its Save button
    },
  );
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

/* The homepage hero panel shows a "live_index" search preview for visual
   design. Rather than let it act as a second, independent search box, it
   proxies straight into the one real #navSearch field so the whole site
   only ever has a single working search bar. */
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

function initSaveButtons() {
  const user = window.AUTH ? AUTH.getCurrentUser() : null;

  document.querySelectorAll("[data-save-btn]").forEach((btn) => {
    // Saving an event to your list only makes sense once you have an
    // account — guests never see the Save button at all.
    if (!user) {
      btn.style.display = "none";
      return;
    }
    btn.style.display = "";

    if (btn.dataset.wired === "true") return; // avoid double-binding on re-render
    btn.dataset.wired = "true";
    btn.addEventListener("click", () => {
      const saved = btn.dataset.saved === "true";
      btn.dataset.saved = String(!saved);
      btn.textContent = saved ? "Save" : "Saved ✓";
      btn.classList.toggle("btn-ghost", saved);
      btn.classList.toggle("btn-outline", !saved);
    });
  });
}

function setFooterYear() {
  document.querySelectorAll("[data-year]").forEach((el) => {
    el.textContent = new Date().getFullYear();
  });
}

/* ---------- 5b. profile.html ---------- */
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
    { icon: "🎬", label: "First steps", earned: regCount >= 1, hint: "Register for your first hackathon" },
    { icon: "🚀", label: "On a streak", earned: regCount >= 3, hint: "Register for 3 hackathons" },
    { icon: "🏗️", label: "Serial builder", earned: regCount >= 5, hint: "Register for 5 hackathons" },
    { icon: "⭐", label: "Level 2 builder", earned: (user.xp || 0) >= 100, hint: "Reach 100 XP" },
    { icon: "🔥", label: "Level 5 builder", earned: (user.xp || 0) >= 400, hint: "Reach 400 XP" },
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

/* ---------- 5b2. host.html ---------- */
function initHostPage() {
  const gate = document.getElementById("hostGate");
  if (!gate) return; // not on host.html

  // Hosting is only for signed-in users — non-logged-in visitors are
  // sent to the login page instead of ever seeing this page's content.
  const user = AUTH.requireLogin();
  if (!user) return; // requireLogin() already redirected to login.html
  gate.style.display = "";
}

/* ---------- 5c. login.html ---------- */
function initLoginPage() {
  const loginForm = document.getElementById("loginForm");
  if (!loginForm) return; // not on login.html

  function redirectTarget(user) {
    const params = new URLSearchParams(window.location.search);
    const to = params.get("redirect") || "";
    // Only allow a same-site, plain "somepage.html" (with an optional
    // "?query=string") — never a full URL — so this can't be turned
    // into an open redirect, but it still works for every page on the
    // site instead of a hardcoded, easy-to-forget list.
    const safePattern = /^(admin\/)?[a-z0-9_-]+\.html(\?[^\s]*)?$/i;
    if (safePattern.test(to)) return to;
    // no explicit redirect requested — send admins to the admin
    // dashboard and everyone else to their profile page
    return user && AUTH.isAdmin(user) ? "admin/index.html" : "profile.html";
  }

  function initRoleSelect() {
    const options = document.querySelectorAll(".role-option");
    const hidden = document.getElementById("signupRole");
    options.forEach((opt) => {
      opt.addEventListener("click", () => {
        options.forEach((o) => {
          o.classList.remove("active");
          o.setAttribute("aria-pressed", "false");
        });
        opt.classList.add("active");
        opt.setAttribute("aria-pressed", "true");
        hidden.value = opt.dataset.role;
      });
    });
  }

  function initAuthTabs() {
    const tabs = document.querySelectorAll("[data-auth-tab]");
    const forms = document.querySelectorAll("[data-auth-form]");
    tabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        tabs.forEach((t) => t.classList.remove("active"));
        tab.classList.add("active");
        forms.forEach((f) =>
          f.classList.toggle("active", f.dataset.authForm === tab.dataset.authTab),
        );
        document.getElementById("authError").classList.remove("show");
      });
    });
  }

  function showError(msg) {
    const el = document.getElementById("authError");
    el.textContent = msg;
    el.classList.add("show");
  }

  // If already logged in, skip straight to the right dashboard
  const existingUser = AUTH.getCurrentUser();
  if (existingUser) {
    window.location.href = redirectTarget(existingUser);
    return;
  }

  initAuthTabs();
  initRoleSelect();

  loginForm.addEventListener("submit", (e) => {
    e.preventDefault();
    try {
      const user = AUTH.login({
        email: document.getElementById("loginEmail").value,
        password: document.getElementById("loginPassword").value,
      });
      window.location.href = redirectTarget(user);
    } catch (err) {
      showError(err.message);
    }
  });

  document.getElementById("signupForm").addEventListener("submit", (e) => {
    e.preventDefault();
    try {
      const user = AUTH.signup({
        name: document.getElementById("signupName").value,
        email: document.getElementById("signupEmail").value,
        password: document.getElementById("signupPassword").value,
        role: document.getElementById("signupRole").value,
      });
      alert("Successfully submitted! Your account has been created.");
      window.location.href = redirectTarget(user);
    } catch (err) {
      showError(err.message);
    }
  });
}

/* ---------- 5d. gallery.html ---------- */
function initGalleryPage() {
  const grid = document.getElementById("galleryGrid");
  if (!grid) return; // not on gallery.html

  const photos = [
    "gallery/event.jpg",
    "gallery/gp_pic.jpg",
    "gallery/overview.jpg",
    "gallery/random_pic.jpg",
    "gallery/vision.jpg",
    "gallery/winner.jpg",
  ];
  grid.innerHTML = photos
    .map(
      (p) => `
      <div class="gallery-photo">
        <img src="../image/${p}" alt="McHack event photo" onerror="this.parentElement.classList.add('gallery-photo-empty'); this.remove();" />
      </div>
    `,
    )
    .join("");

  const hint = document.getElementById("galleryLoginHint");
  if (!hint) return;
  const user = AUTH.getCurrentUser();
  if (!user) {
    hint.innerHTML = `<a href="login.html" style="color: var(--accent); font-weight: 600">log in first</a>`;
  } else {
    hint.textContent = "browse the hackathons list";
    hint.style.fontWeight = "600";
  }
}

/* ---------- 6. boot ---------- */
document.addEventListener("DOMContentLoaded", () => {
  initMobileNav();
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

  // home page
  renderTrustLogos();
  renderEventCards("online-grid", "Online", 4);
  renderEventCards("onground-grid", "Onground", 4);

  // hackathons.html listing page
  initListingFilters();

  // event.html detail page
  initEventPage();

  // host.html
  initHostPage();

  // profile.html
  initProfilePage();

  // login.html
  initLoginPage();

  // gallery.html
  initGalleryPage();
});
/* =========================================================================
   admin/assets/js/script.js — shared shell for every admin page
   -------------------------------------------------------------------------
   Renders the sidebar + topbar, guards the page so only a logged-in admin
   (AUTH.isAdmin) can see it, and wires the small bits of interaction
   (sidebar collapse, user dropdown, logout) every admin page needs.
   Depends on ../../auth.js being loaded first (for AUTH).
   ========================================================================= */

const ADMIN_NAV = [
  { href: "index.html", icon: "fa-gauge-high", label: "Dashboard", key: "dashboard" },
  { href: "event.html", icon: "fa-flag", label: "Events", key: "events" },
  { href: "user.html", icon: "fa-users", label: "Users", key: "users" },
  { href: "allregister.html", icon: "fa-clipboard-list", label: "All Registrations", key: "allregister" },
  { href: "loginHistory.html", icon: "fa-clock-rotate-left", label: "Login History", key: "loginhistory" },
];

const AdminShell = (() => {
  function sidebarHTML(activeKey) {
    return `
      <a class="admin-brand" href="index.html">
        <span>🚀</span>
        <div>McHack<span>Admin panel</span></div>
      </a>
      <ul class="admin-nav">
        <li class="admin-nav-heading">Overview</li>
        ${ADMIN_NAV.map(
          (item) => `
          <li>
            <a href="${item.href}" class="${item.key === activeKey ? "active" : ""}">
              <i class="fa-solid ${item.icon}"></i><span>${item.label}</span>
            </a>
          </li>`,
        ).join("")}
      </ul>
      <div class="admin-sidebar-foot">Signed in as admin</div>
    `;
  }

  function topbarHTML(user, title) {
    return `
      <div class="admin-topbar-left">
        <button id="sidebarToggle" type="button" aria-label="Toggle sidebar">
          <i class="fa-solid fa-bars"></i>
        </button>
        <div class="admin-page-title">${title}</div>
      </div>
      <div class="admin-topbar-right" style="position: relative">
        <button class="admin-user-btn" id="adminUserToggle" type="button">
          <span class="admin-avatar">${AUTH.initials(user.name)}</span>
          <span class="admin-user-name">${user.name}</span>
          <i class="fa-solid fa-chevron-down" style="font-size: 10px; color: var(--ink-faint)"></i>
        </button>
        <div class="admin-dropdown" id="adminUserDropdown" hidden>
          <a href="../profile.html"><i class="fa-solid fa-user"></i> My profile</a>
          <a href="../index.html"><i class="fa-solid fa-house"></i> View site</a>
          <button type="button" id="adminLogoutBtn">
            <i class="fa-solid fa-right-from-bracket"></i> Log out
          </button>
        </div>
      </div>
    `;
  }

  function renderDenied(reason) {
    const currentPage = "admin/" + window.location.pathname.split("/").pop();
    document.body.innerHTML = `
      <div class="access-denied">
        <h2 style="font-family: var(--font-display)">Admins only</h2>
        <p style="color: var(--ink-soft); margin-top: 8px">
          ${
            reason === "guest"
              ? "Please log in with an admin account to view this page."
              : "Your account doesn't have admin access to this dashboard."
          }
        </p>
        <a
          href="${reason === "guest" ? `../login.html?redirect=${encodeURIComponent(currentPage)}` : "../index.html"}"
          class="btn btn-primary"
          style="margin-top: 16px; display: inline-flex"
        >
          ${reason === "guest" ? "Log in" : "Back to site"}
        </a>
      </div>
    `;
  }

  /* Renders the shell into #adminSidebar / #adminTopbar and checks admin
     access. Returns the current user, or null if access was denied
     (the caller should just stop rendering in that case). */
  function init({ active, title }) {
    const user = window.AUTH ? AUTH.getCurrentUser() : null;
    if (!user) {
      renderDenied("guest");
      return null;
    }
    if (!AUTH.isAdmin(user)) {
      renderDenied("forbidden");
      return null;
    }

    document.getElementById("adminSidebar").innerHTML = sidebarHTML(active);
    document.getElementById("adminTopbar").innerHTML = topbarHTML(user, title);

    const sidebar = document.getElementById("adminSidebar");
    const col = document.getElementById("adminContentCol");
    document.getElementById("sidebarToggle").addEventListener("click", () => {
      sidebar.classList.toggle("open");
      sidebar.classList.toggle("collapsed");
      col.classList.toggle("full");
    });

    // Mobile: tapping the dimmed area behind the drawer (i.e. anywhere
    // outside the sidebar while it's open) closes it again.
    document.addEventListener("click", (e) => {
      if (
        sidebar.classList.contains("open") &&
        !sidebar.contains(e.target) &&
        e.target.id !== "sidebarToggle"
      ) {
        sidebar.classList.remove("open");
        sidebar.classList.add("collapsed");
        col.classList.remove("full");
      }
    });

    const toggle = document.getElementById("adminUserToggle");
    const dropdown = document.getElementById("adminUserDropdown");
    toggle.addEventListener("click", (e) => {
      e.stopPropagation();
      dropdown.hidden = !dropdown.hidden;
    });
    document.addEventListener("click", () => {
      dropdown.hidden = true;
    });
    document.getElementById("adminLogoutBtn").addEventListener("click", () => {
      AUTH.logout();
      window.location.href = "../index.html";
    });

    document.querySelectorAll("[data-year]").forEach((el) => {
      el.textContent = new Date().getFullYear();
    });

    return user;
  }

  return { init };
})();
/* =========================================================================
   admin/assets/js/host.js
   -------------------------------------------------------------------------
   Page-specific rendering for the admin pages: dashboard, event.html,
   user.html, allregister.html, loginHistory.html. Reads/writes through
   AUTH and EVENTS_ADMIN (both defined in ../../auth.js and ../../script.js).
   ========================================================================= */

/* ---------------- shared helpers ---------------- */
function allRegistrations() {
  const rows = [];
  AUTH.getUsers().forEach((u) => {
    (u.joinedEvents || []).forEach((e) => {
      rows.push({
        userName: u.name,
        userEmail: u.email,
        eventId: e.eventId,
        eventName: e.eventName,
        teamName: e.teamName,
        registeredAt: e.registeredAt,
      });
    });
  });
  // most recent first
  return rows.sort((a, b) => new Date(b.registeredAt) - new Date(a.registeredAt));
}

function timeAgo(iso) {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.round(diffMs / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.round(hrs / 24);
  return `${days}d ago`;
}

/* ---------------- 1. dashboard (index.html) ---------------- */
function renderDashboard() {
  const users = AUTH.getUsers();
  const logs = AUTH.getLoginLogs();
  const registrations = allRegistrations();
  const events = EVENTS_ADMIN.list();

  document.getElementById("dashCards").innerHTML = `
    <div class="admin-card">
      <div><div class="k">Total users</div><div class="v">${users.length}</div></div>
      <i class="fa-solid fa-users"></i>
    </div>
    <div class="admin-card success">
      <div><div class="k">Total registrations</div><div class="v">${registrations.length}</div></div>
      <i class="fa-solid fa-clipboard-check"></i>
    </div>
    <div class="admin-card info">
      <div><div class="k">Logged logins</div><div class="v">${logs.length}</div></div>
      <i class="fa-solid fa-right-to-bracket"></i>
    </div>
    <div class="admin-card warning">
      <div><div class="k">Live events</div><div class="v">${events.length}</div></div>
      <i class="fa-solid fa-flag"></i>
    </div>
  `;

  // registrations-per-event bar chart (top 6)
  const counts = events
    .map((e) => ({
      name: e.name,
      count: registrations.filter((r) => r.eventId === e.id).length,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);
  const max = Math.max(1, ...counts.map((c) => c.count));

  document.getElementById("dashChart").innerHTML = counts.length
    ? counts
        .map(
          (c) => `
      <div class="bar-col">
        <div class="bar-value">${c.count}</div>
        <div class="bar" style="height: ${Math.max(6, (c.count / max) * 100)}%"></div>
        <div class="bar-label" title="${c.name}">${c.name}</div>
      </div>
    `,
        )
        .join("")
    : `<p class="empty-note">No events yet.</p>`;

  // recent registrations feed
  document.getElementById("dashRegFeed").innerHTML = registrations.length
    ? registrations
        .slice(0, 6)
        .map(
          (r) => `
      <li class="feed-row">
        <span class="feed-icon"><i class="fa-solid fa-user-plus"></i></span>
        <div class="feed-main">
          <div class="feed-title">${r.userName} → ${r.eventName}</div>
          <div class="feed-sub">${r.teamName || "Solo"} · ${timeAgo(r.registeredAt)}</div>
        </div>
      </li>
    `,
        )
        .join("")
    : `<li class="empty-note">No registrations yet.</li>`;

  // recent logins feed
  document.getElementById("dashLoginFeed").innerHTML = logs.length
    ? logs
        .slice(0, 6)
        .map(
          (l) => `
      <li class="feed-row">
        <span class="feed-icon"><i class="fa-solid fa-right-to-bracket"></i></span>
        <div class="feed-main">
          <div class="feed-title">${l.name}</div>
          <div class="feed-sub">${l.location || "Unknown location"} · ${timeAgo(l.timestamp)}</div>
        </div>
      </li>
    `,
        )
        .join("")
    : `<li class="empty-note">No logins recorded yet.</li>`;
}

/* ---------------- 2. events (event.html) ---------------- */
function renderEventsPage() {
  const tbody = document.getElementById("eventsTableBody");
  const formWrap = document.getElementById("eventFormWrap");
  const newBtn = document.getElementById("newEventBtn");

  function paint() {
    const events = EVENTS_ADMIN.list();
    tbody.innerHTML = events.length
      ? events
          .map(
            (e) => `
        <tr>
          <td>${e.name}</td>
          <td>${e.mode}</td>
          <td>${e.location}</td>
          <td>${e.date}</td>
          <td>${e.prize}</td>
          <td class="row-actions">
            <button type="button" class="btn btn-ghost btn-sm" data-edit="${e.id}">Edit</button>
            <button type="button" class="btn btn-ghost btn-sm btn-danger" data-delete="${e.id}">Delete</button>
          </td>
        </tr>
      `,
          )
          .join("")
      : `<tr><td colspan="6" class="empty-note">No events yet — add one.</td></tr>`;

    tbody.querySelectorAll("[data-edit]").forEach((btn) => {
      btn.addEventListener("click", () => {
        showForm(events.find((x) => x.id === btn.dataset.edit));
      });
    });
    tbody.querySelectorAll("[data-delete]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (!confirm("Delete this event? This can't be undone.")) return;
        EVENTS_ADMIN.remove(btn.dataset.delete);
        paint();
      });
    });
  }

  function showForm(event) {
    const isEdit = !!event;
    formWrap.hidden = false;
    formWrap.innerHTML = `
      <form id="eventForm" class="admin-inline-form">
        <input name="name" placeholder="Event name" required value="${event ? event.name : ""}" class="full" />
        <select name="mode">
          <option value="Online"${event && event.mode === "Online" ? " selected" : ""}>Online</option>
          <option value="Onground"${event && event.mode === "Onground" ? " selected" : ""}>Onground</option>
        </select>
        <input name="theme" placeholder="Theme" value="${event ? event.theme || "" : ""}" />
        <input name="location" placeholder="Location" value="${event ? event.location || "" : ""}" />
        <input name="date" placeholder="Date (e.g. Sep 12 – Sep 13)" value="${event ? event.date || "" : ""}" />
        <input name="prize" placeholder="Prize (e.g. $5,000)" value="${event ? event.prize || "" : ""}" />
        <input name="teamSize" placeholder="Team size (e.g. 1–4)" value="${event ? event.teamSize || "" : ""}" />
        <div class="actions">
          <button type="submit" class="btn btn-primary btn-sm">${isEdit ? "Save changes" : "Create event"}</button>
          <button type="button" id="cancelEventForm" class="btn btn-ghost btn-sm">Cancel</button>
        </div>
      </form>
    `;

    document.getElementById("cancelEventForm").addEventListener("click", () => {
      formWrap.hidden = true;
      formWrap.innerHTML = "";
    });

    document.getElementById("eventForm").addEventListener("submit", (ev) => {
      ev.preventDefault();
      const fields = Object.fromEntries(new FormData(ev.target).entries());
      if (isEdit) EVENTS_ADMIN.update(event.id, fields);
      else EVENTS_ADMIN.create(fields);
      formWrap.hidden = true;
      formWrap.innerHTML = "";
      paint();
    });
  }

  newBtn.addEventListener("click", () => showForm(null));
  paint();
}

/* ---------------- 3. users (user.html) ---------------- */
function renderUsersPage() {
  const users = AUTH.getUsers();
  const tbody = document.getElementById("usersTableBody");
  const search = document.getElementById("userSearch");

  function paint(query) {
    const q = (query || "").trim().toLowerCase();
    const filtered = !q
      ? users
      : users.filter((u) => [u.name, u.email, u.role].join(" ").toLowerCase().includes(q));

    tbody.innerHTML = filtered.length
      ? filtered
          .map((u) => {
            const { level } = AUTH.levelInfo(u.xp || 0);
            return `
          <tr>
            <td>${u.name}</td>
            <td>${u.email}</td>
            <td><span class="role-badge${u.role === "admin" ? " admin" : ""}">${u.role}</span></td>
            <td>${u.xp || 0} XP · Lv ${level}</td>
            <td>${(u.joinedEvents || []).length}</td>
            <td>${new Date(u.createdAt).toLocaleDateString()}</td>
          </tr>
        `;
          })
          .join("")
      : `<tr><td colspan="6" class="empty-note">No users match "${query}".</td></tr>`;
  }

  paint("");
  search.addEventListener("input", (e) => paint(e.target.value));
}

/* ---------------- 4. all registrations (allregister.html) ---------------- */
function renderAllRegisterPage() {
  const rows = allRegistrations();
  const tbody = document.getElementById("registerTableBody");
  const search = document.getElementById("registerSearch");

  function paint(query) {
    const q = (query || "").trim().toLowerCase();
    const filtered = !q
      ? rows
      : rows.filter((r) =>
          [r.userName, r.userEmail, r.eventName, r.teamName].join(" ").toLowerCase().includes(q),
        );

    tbody.innerHTML = filtered.length
      ? filtered
          .map(
            (r) => `
        <tr>
          <td>${r.userName} <span style="color: var(--ink-faint)">(${r.userEmail})</span></td>
          <td>${r.eventName}</td>
          <td>${r.teamName || "Solo / no team yet"}</td>
          <td>${new Date(r.registeredAt).toLocaleString()}</td>
        </tr>
      `,
          )
          .join("")
      : `<tr><td colspan="4" class="empty-note">No registrations match "${query}".</td></tr>`;
  }

  paint("");
  search.addEventListener("input", (e) => paint(e.target.value));
}

/* ---------------- 5. login history (loginHistory.html) ---------------- */
function renderLoginHistoryPage() {
  const logs = AUTH.getLoginLogs();
  const tbody = document.getElementById("loginHistoryTableBody");
  const search = document.getElementById("loginHistorySearch");

  function paint(query) {
    const q = (query || "").trim().toLowerCase();
    const filtered = !q
      ? logs
      : logs.filter((l) => [l.name, l.email, l.location].join(" ").toLowerCase().includes(q));

    tbody.innerHTML = filtered.length
      ? filtered
          .map(
            (l) => `
        <tr>
          <td>${l.name} <span style="color: var(--ink-faint)">(${l.email})</span></td>
          <td>${new Date(l.timestamp).toLocaleString()}</td>
          <td>${l.location || "Unknown location"}</td>
          <td style="max-width: 320px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">${l.userAgent}</td>
        </tr>
      `,
          )
          .join("")
      : `<tr><td colspan="4" class="empty-note">No logins match "${query}".</td></tr>`;
  }

  paint("");
  search.addEventListener("input", (e) => paint(e.target.value));
}

/* =========================================================================
   admin.js boot — auto-detects which admin page is loaded (by looking for
   that page's unique content container) and wires up AdminShell + the
   matching render function. Every admin page only needs this one script.
   ========================================================================= */
document.addEventListener("DOMContentLoaded", () => {
  const PAGES = [
    { id: "dashCards", active: "dashboard", title: "Dashboard", render: renderDashboard },
    { id: "eventsTableBody", active: "events", title: "Events", render: renderEventsPage },
    { id: "usersTableBody", active: "users", title: "Users", render: renderUsersPage },
    { id: "registerTableBody", active: "allregister", title: "All Registrations", render: renderAllRegisterPage },
    { id: "loginHistoryTableBody", active: "loginhistory", title: "Login History", render: renderLoginHistoryPage },
  ];

  const page = PAGES.find((p) => document.getElementById(p.id));
  if (!page) return; // not an admin shell page

  const user = AdminShell.init({ active: page.active, title: page.title });
  if (!user) return; // AdminShell already rendered the access-denied view

  page.render();
});
