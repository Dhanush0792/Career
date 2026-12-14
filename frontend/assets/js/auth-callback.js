(function () {
  "use strict";

  const SUPABASE_URL = "https://fbyjrfrejgzcpqtdwudu.supabase.co";
  const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZieWpyZnJlamd6Y3BxdGR3dWR1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODY3ODk0NTIsImV4cCI6MjEwMjM2NTQ1Mn0.L_21DGKOHU4HQ05IY9MqvDwklh2knTkjMObHmDIB0Ic";
  const SYNC_API = (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1")
    ? "http://localhost:8787/api"
    : "https://jobxapply-backend.onrender.com/api";

  const statusText = document.getElementById("callback-status");
  let detectedExtensionId = "";

  window.addEventListener("jobxapply:pongExtension", (e) => {
    if (e?.detail?.extensionId) {
      detectedExtensionId = String(e.detail.extensionId);
    }
  });
  window.addEventListener("message", (e) => {
    if (e.origin === window.location.origin && e.data?.type === "JOBXAPPLY_EXTENSION_PONG" && e.data?.extensionId) {
      detectedExtensionId = String(e.data.extensionId);
    }
  });
  try {
    window.dispatchEvent(new CustomEvent("jobxapply:pingExtension"));
  } catch (_) {}

  function parseJwtEmail(token) {
    try {
      const base64Url = token.split(".")[1];
      const base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
      const jsonPayload = decodeURIComponent(
        atob(base64).split("").map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2)).join("")
      );
      return JSON.parse(jsonPayload).email || "";
    } catch (_) {
      return "";
    }
  }

  function scrubSensitiveCallbackUrl() {
    try {
      const url = new URL(window.location.href);
      ["access_token", "refresh_token", "provider_token", "provider_refresh_token", "expires_in", "token_type"].forEach((k) => {
        url.searchParams.delete(k);
      });
      url.hash = "";
      window.history.replaceState(null, "", url.pathname + url.search);
    } catch (_) {}
  }

  function pairExtensionExternally(token, email) {
    try {
      if (detectedExtensionId && typeof chrome !== "undefined" && chrome?.runtime?.sendMessage) {
        chrome.runtime.sendMessage(detectedExtensionId, { type: "jobxapply:saveAuth", token, email }, () => {
          void chrome.runtime?.lastError;
        });
      }
    } catch (_) {}
  }

  let isProcessing = false;
  async function processSession(token, userEmail = "", refreshToken = "") {
    if (isProcessing || !token) return;
    isProcessing = true;
    scrubSensitiveCallbackUrl();

    try {
      const email = (userEmail || parseJwtEmail(token) || "").toLowerCase().trim();
      statusText.textContent = "Session verified. Checking profile...";

      localStorage.setItem("jxa_token", token);
      if (refreshToken) {
        localStorage.setItem("jxa_refresh_token", refreshToken);
      }
      localStorage.setItem("jxa_last_active", String(Date.now()));
      sessionStorage.removeItem("jxa_logged_out");
      if (email) localStorage.setItem("jxa_user_email", email);

      // Pair strictly via Chrome externally_connectable channel (never window CustomEvent)
      pairExtensionExternally(token, email);

      let isAdmin = false;
      let isExistingUser = false;

      try {
        const profileRes = await fetch(`${SYNC_API}/profile`, {
          headers: { "Authorization": `Bearer ${token}` },
          cache: "no-store"
        });

        if (profileRes.ok) {
          const stateData = await profileRes.json();
          const role = stateData.role === "admin" ? "admin" : "user";
          localStorage.setItem("jxa_role", role);
          if (stateData.user?.email) {
            localStorage.setItem("jxa_user_email", stateData.user.email);
          }
          if (role === "admin") {
            isAdmin = true;
          }

          const profile = stateData?.profile || {};
          if (profile.onboardingCompleted) {
            localStorage.setItem("jxa_onboarding_done", "1");
          }
          if (profile.fullName && String(profile.fullName).trim().length > 0) {
            isExistingUser = true;
            localStorage.setItem("jxa_local_profile", JSON.stringify(profile));
            localStorage.setItem("jxa_local_state", JSON.stringify(stateData));
          }
        }
      } catch (fetchErr) {
        console.warn("Backend sync check warning:", fetchErr);
      }

      const onboardingDone = localStorage.getItem("jxa_onboarding_done") === "1";
      const urlParams = new URLSearchParams(window.location.search);
      const source = urlParams.get("source") || urlParams.get("origin") || "";
      if (source === "extension") {
        pairExtensionExternally(token, email);
        statusText.textContent = "Extension Authenticated & Synced! You can close this tab and open the extension.";
        statusText.style.color = "#065F46";
        statusText.style.fontWeight = "600";
        sessionStorage.setItem("jxa_welcome_type", isExistingUser ? "back" : "new");
        setTimeout(() => {
          if (isAdmin) window.location.replace("admin/index.html?welcome=admin");
          else if (isExistingUser) window.location.replace("dashboard.html?welcome=back");
          else if (onboardingDone) window.location.replace("profile-setup.html?onboarding=1&welcome=new");
          else window.location.replace("onboarding.html");
        }, 1500);
        return;
      }

      if (isAdmin) {
        statusText.textContent = "Admin verified. Opening Command Center...";
        sessionStorage.setItem("jxa_welcome_type", "admin");
        window.location.replace("admin/index.html?welcome=admin");
        return;
      }

      const rawNext = urlParams.get("next") || sessionStorage.getItem("jxa_auth_next") || "";
      let nextTarget = "";
      if (rawNext && !rawNext.trim().startsWith("//") && !rawNext.includes("\\")) {
        try {
          const parsedNext = new URL(rawNext, window.location.origin);
          if (parsedNext.origin === window.location.origin && (parsedNext.protocol === "http:" || parsedNext.protocol === "https:")) {
            nextTarget = parsedNext.pathname + parsedNext.search + parsedNext.hash;
          }
        } catch (_) {}
      }
      if (nextTarget) {
        sessionStorage.removeItem("jxa_auth_next");
        statusText.textContent = "Redirecting to your target workspace...";
        sessionStorage.setItem("jxa_welcome_type", isExistingUser ? "back" : "new");
        const sep = nextTarget.includes("?") ? "&" : "?";
        window.location.replace(`${nextTarget}${sep}welcome=${isExistingUser ? "back" : "new"}`);
        return;
      }

      if (isExistingUser) {
        statusText.textContent = "Welcome back! Redirecting to dashboard...";
        sessionStorage.setItem("jxa_welcome_type", "back");
        window.location.replace("dashboard.html?welcome=back");
      } else if (onboardingDone) {
        statusText.textContent = "Opening Master Profile Setup...";
        sessionStorage.setItem("jxa_welcome_type", "new");
        window.location.replace("profile-setup.html?onboarding=1&welcome=new");
      } else {
        statusText.textContent = "New account detected! Personalizing your experience...";
        sessionStorage.setItem("jxa_welcome_type", "new");
        window.location.replace("onboarding.html");
      }
    } catch (err) {
      console.error("Callback processing error:", err);
      if (localStorage.getItem("jxa_onboarding_done") === "1") {
        window.location.replace("profile-setup.html?onboarding=1");
      } else {
        window.location.replace("onboarding.html");
      }
    }
  }

  async function handleCallback() {
    // 1. Direct Hash Fragment Check (Supabase implicit OAuth hash)
    const hash = window.location.hash.substring(1);
    if (hash) {
      const params = new URLSearchParams(hash);
      const token = params.get("access_token");
      const refreshToken = params.get("refresh_token") || "";
      if (token) {
        await processSession(token, "", refreshToken);
        return;
      }
    }

    // Never accept raw access_token from URL query string (AUTH-02); scrub if present
    scrubSensitiveCallbackUrl();

    // 2. Supabase Client Session / PKCE Code Verification
    try {
      if (typeof supabase !== "undefined") {
        const supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

        supabaseClient.auth.onAuthStateChange((event, session) => {
          if (session?.access_token) {
            processSession(session.access_token, session.user?.email, session.refresh_token || "");
          }
        });

        const { data: { session } } = await supabaseClient.auth.getSession();
        if (session?.access_token) {
          await processSession(session.access_token, session.user?.email, session.refresh_token || "");
          return;
        }
      }
    } catch (err) {
      console.warn("Supabase session check:", err);
    }

    // 3. Fallback if no token could be recovered after 2.5 seconds
    setTimeout(() => {
      if (!isProcessing) {
        statusText.style.color = "#ff6b6b";
        statusText.textContent = "Authentication incomplete. Returning to login...";
        setTimeout(() => window.location.replace("auth.html"), 1200);
      }
    }, 2500);
  }

  handleCallback();
})();
