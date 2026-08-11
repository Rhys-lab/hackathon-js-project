
/* ---------- host.html ---------- */
function initHostPage() {
  const gate = document.getElementById("hostGate");
  if (!gate) return; // not on host.html

  // Hosting is only for signed-in users — non-logged-in visitors are
  // sent to the login page instead of ever seeing this page's content.
  const user = AUTH.requireLogin();
  if (!user) return; // requireLogin() already redirected to login.html
  gate.style.display = "";
}

document.addEventListener("DOMContentLoaded", () => {
  initHostPage();
});
