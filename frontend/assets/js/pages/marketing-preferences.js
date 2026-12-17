(function () {
  "use strict";
  const subscribe = document.getElementById("marketing-opt-in");
  const unsubscribe = document.getElementById("marketing-opt-out");
  const status = document.getElementById("marketing-preference-status");

  async function save(consent) {
    subscribe.disabled = unsubscribe.disabled = true;
    status.textContent = "Saving…";
    try {
      const token = typeof ensureFreshAuthToken === "function"
        ? await ensureFreshAuthToken() : getEffectiveAuthToken();
      if (!token) throw new Error("Sign in with Google to update this preference.");
      const response = await fetch(SYNC_API + "/marketing/consent", {
        method: "POST",
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify({ consent, version: "career-tips-v1",
          segment: document.getElementById("marketing-segment").value })
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Email preferences are currently unavailable.");
      status.textContent = body.note;
    } catch (error) {
      status.textContent = error.message;
    } finally {
      subscribe.disabled = unsubscribe.disabled = false;
    }
  }

  subscribe.addEventListener("click", () => save(true));
  unsubscribe.addEventListener("click", () => save(false));
})();
