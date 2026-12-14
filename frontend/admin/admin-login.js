(async function () {
  "use strict";
  const statusEl = document.getElementById("status-msg");
  const token = localStorage.getItem("jxa_token") || "";
  if (!token) {
    statusEl.textContent = "No active session. Click Continue with Google above.";
    return;
  }
  const api = (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1")
    ? "http://localhost:8787/api"
    : "https://jobxapply-backend.onrender.com/api";
  try {
    const res = await fetch(api + "/admin/session", { headers: { Authorization: "Bearer " + token } });
    if (res.ok) {
      statusEl.textContent = "Verified owner session. Opening console...";
      window.location.replace("index.html");
      return;
    }
    statusEl.textContent = "Current account does not have owner admin privileges.";
  } catch (_) {
    statusEl.textContent = "Could not reach backend to verify session.";
  }
})();
