/* ---------- login.html ---------- */
function initLoginPage() {
  const loginForm = document.getElementById("loginForm");
  if (!loginForm) return; // not on login.html

  function redirectTarget(user) {
    const params = new URLSearchParams(window.location.search);
    const to = params.get("redirect") || "";
    const safePattern = /^(admin\/)?[a-z0-9_-]+\.html(\?[^\s]*)?$/i;
    if (safePattern.test(to)) return to;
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
          f.classList.toggle(
            "active",
            f.dataset.authForm === tab.dataset.authTab,
          ),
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

document.addEventListener("DOMContentLoaded", () => {
  initLoginPage();
});
