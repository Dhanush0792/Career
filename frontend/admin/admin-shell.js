// admin-shell.js — Light Editorial Admin Shell, Grouped Sidebar, Auth Gate & Safe Helpers
function _adminTokenSync() {
  try {
    if (typeof getEffectiveAuthToken === "function") {
      return getEffectiveAuthToken() || localStorage.getItem("jxa_token") || "";
    }
    return localStorage.getItem("jxa_token") || "";
  } catch (_) { return ""; }
}

let verifiedAdminToken = "";
let verifiedAdminAt = 0;

function _isAdminSessionCached(token) {
  return Boolean(token && token === verifiedAdminToken && Date.now() - verifiedAdminAt < 15 * 60 * 1000);
}

function _markAdminVerified(token) {
  verifiedAdminToken = token;
  verifiedAdminAt = Date.now();
}

function _clearAdminVerified() {
  verifiedAdminToken = "";
  verifiedAdminAt = 0;
}

(function enforceAdminPreRenderGate() {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const path = (window.location && window.location.pathname || "").toLowerCase();
  if (path.endsWith("/login.html") || path.endsWith("/login")) return;
  const tok = _adminTokenSync();
  if (!tok) {
    window.location.replace("login.html");
    return;
  }
  if (!document.getElementById("jxa-admin-auth-gate")) {
    const gate = document.createElement("style");
    gate.id = "jxa-admin-auth-gate";
    gate.textContent = `
      body > :not(#jxa-admin-loading) { visibility: hidden !important; }
      #jxa-admin-loading { visibility: visible; position: fixed; inset: 0; z-index: 99999;
        overflow: auto; padding: clamp(24px, 6vw, 80px); background: #F6F9FC; color: #0A2540;
        font: 500 15px system-ui, sans-serif; }
      #jxa-admin-loading .admin-loading-cards { display: grid; gap: 16px; margin-top: 20px;
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 180px), 1fr)); }
      #jxa-admin-loading .admin-loading-cards span { height: 104px; border: 1px solid #E3E8EE;
        border-radius: 16px; background: linear-gradient(#E3E8EE,#E3E8EE) 16px 20px / 55% 12px no-repeat,
        linear-gradient(#EEF2F7,#EEF2F7) 16px 52px / 36% 18px no-repeat, #fff; }
    `;
    document.head.appendChild(gate);
    const loading = document.createElement("div");
    loading.id = "jxa-admin-loading";
    loading.setAttribute("role", "status");
    loading.innerHTML = '<p>Verifying admin access…</p><div class="admin-loading-cards" aria-hidden="true"><span></span><span></span></div>';
    document.documentElement.appendChild(loading);
  }
})();

function unlockAdminPageRender() {
  const gate = document.getElementById("jxa-admin-auth-gate");
  if (gate) gate.remove();
  document.getElementById("jxa-admin-loading")?.remove();
}

const ADMIN_API = (typeof SYNC_API !== "undefined")
  ? SYNC_API
  : ((typeof window !== "undefined" && (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"))
      ? "http://localhost:8787/api"
      : "https://jobxapply-backend.onrender.com/api");

function escHtml(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeHref(url) {
  if (!url || typeof url !== "string") return "#";
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol === "http:" || parsed.protocol === "https:") return parsed.href;
  } catch (_) {}
  return "#";
}

function adminToken() {
  if (typeof getEffectiveAuthToken === "function") {
    return getEffectiveAuthToken() || localStorage.getItem("jxa_token") || "";
  }
  return localStorage.getItem("jxa_token") || "";
}

function _jwtNeedsRefresh(tok) {
  try {
    const parts = tok.split(".");
    if (parts.length !== 3) return false;
    const payload = JSON.parse(atob(parts[1].replace(/-/g, "+").replace(/_/g, "/")));
    if (!payload || !payload.exp) return false;
    return (payload.exp * 1000 - Date.now()) < 60000;
  } catch (_) { return false; }
}

const adminResponseCache = new Map();
function adminCacheGet(key, maxAgeMs = 900000) {
  const cached = adminResponseCache.get(key);
  return cached && cached.token === adminToken() && Date.now() - cached.time <= maxAgeMs ? cached.data : null;
}
function adminCacheSet(key, data) {
  adminResponseCache.set(key, { data, token: adminToken(), time: Date.now() });
}
function adminCacheClear() {
  adminResponseCache.clear();
}
try {
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith("jxa_adm_c:")) localStorage.removeItem(key);
  }
} catch (_) {}

async function adminSWR(path, onData, options = {}) {
  const cached = adminCacheGet(path, options.maxAgeMs || 900000);
  if (cached !== null) {
    try { onData(cached, { fromCache: true }); } catch (_) {}
  }
  const res = await adminFetch(path, options);
  const data = await res.json();
  if (!res.ok || data?.ok === false) throw new Error(data?.error || "Request failed");
  adminCacheSet(path, data);
  onData(data, { fromCache: false });
  return data;
}

async function adminFetch(path, options = {}) {
  let token = adminToken();
  // Only await async token refresh when JWT is near expiry (avoids 200-800ms overhead per call)
  if ((!token || _jwtNeedsRefresh(token)) && typeof ensureFreshAuthToken === "function") {
    try {
      const fresh = await ensureFreshAuthToken();
      if (fresh) token = fresh;
    } catch (_) {}
  }
  const method = String(options.method || "GET").toUpperCase();
  if (method !== "GET" && method !== "HEAD") {
    adminCacheClear();
  }
  const headers = Object.assign(
    { "Authorization": "Bearer " + token, "Content-Type": "application/json" },
    options.headers || {}
  );
  const signal = options.signal || (method === "GET" || method === "HEAD" ? AbortSignal.timeout(15000) : undefined);
  const res = await fetch(ADMIN_API + path, { ...options, headers, signal });
  const forbiddenSession = res.status === 403 && (path === "/admin/session" ||
    (await res.clone().json().catch(() => null))?.code === "ADMIN_REQUIRED");
  if ((res.status === 401 || forbiddenSession) && path.startsWith("/admin/")) {
    _clearAdminVerified();
    adminCacheClear();
    window.location.replace(res.status === 401 ? "login.html" : "../dashboard.html");
  }
  return res;
}

function showToast(msg, type = "info") {
  let toast = document.getElementById("admin-toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "admin-toast";
    toast.style.cssText = "position:fixed;bottom:24px;right:24px;z-index:99999;font-family:'Geist Mono',monospace;font-size:12px;font-weight:500;padding:12px 18px;border:1px solid;max-width:400px;border-radius:12px;pointer-events:none;transition:opacity .25s,transform .25s;box-shadow:0 14px 32px rgba(10,37,64,0.16);";
    document.body.appendChild(toast);
  }
  const colors = {
    success: { bg: "#ECFDF5", border: "#A7F3D0", color: "#065F46" },
    error:   { bg: "#FEF2F2", border: "#FECACA", color: "#991B1B" },
    info:    { bg: "#F4F2FF", border: "#DDD6FE", color: "#4F46E5" }
  };
  const c = colors[type] || colors.info;
  toast.style.background = c.bg;
  toast.style.borderColor = c.border;
  toast.style.color = c.color;
  toast.textContent = String(msg || "");
  toast.style.opacity = "1";
  toast.style.transform = "translateY(0)";
  clearTimeout(toast._t);
  toast._t = setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateY(6px)";
  }, 3600);
}

// Streamlined 8-module navigation (consolidates 18 legacy pages)
const ADMIN_NAV_GROUPS = [
  {
    group: "Core",
    items: [
      { file: "index.html", label: "Command Overview" },
      { file: "users.html", label: "Users & Access" },
      { file: "payments.html", label: "Revenue & Grants" }
    ]
  },
  {
    group: "Growth & Support",
    items: [
      { file: "acquisition.html", label: "Growth & Funnel" },
      { file: "feedback.html", label: "Support & Issues" }
    ]
  },
  {
    group: "Product & Site",
    items: [
      { file: "portal-maps.html", label: "Portals & Extension" },
      { file: "content.html", label: "Features, CMS & SEO" }
    ]
  },
  {
    group: "Infrastructure",
    items: [
      { file: "system.html", label: "System & Audit" }
    ]
  }
];

function injectAdminSidebarStyles() {
  if (document.getElementById("jxa-admin-sidebar-css")) return;
  const st = document.createElement("style");
  st.id = "jxa-admin-sidebar-css";
  st.textContent = `
    @media (min-width: 960px) {
      #jxa-admin-topbar { display: none !important; }
      #jxa-admin-sidebar { transform: translateX(0) !important; }
    }
    @media (max-width: 959px) {
      #jxa-admin-sidebar { transform: translateX(-100%); transition: transform 0.2s ease; }
      #jxa-admin-sidebar.open { transform: translateX(0); }
    }
    .jxa-sb-link {
      display: flex;
      align-items: center;
      gap: 9px;
      padding: 8px 12px;
      border-radius: 10px;
      color: #33465C;
      text-decoration: none;
      font-family: 'Geist', system-ui, sans-serif;
      font-size: 13.5px;
      font-weight: 500;
      margin-bottom: 2px;
      transition: background 0.15s, color 0.15s;
    }
    .jxa-sb-link:hover { background: #F6F9FC; color: #0A2540; text-decoration: none; }
    .jxa-sb-link.active {
      background: #635BFF;
      color: #FFFFFF !important;
      font-weight: 600;
      box-shadow: 0 6px 14px -6px rgba(99, 91, 255, 0.55);
    }
  `;
  document.head.appendChild(st);
}

function renderAdminNav(activePage) {
  document.body.classList.add("admin-shell");
  injectAdminSidebarStyles();
  const legacyNav = document.getElementById("admin-nav");
  if (legacyNav) legacyNav.style.display = "none";

  let topbar = document.getElementById("jxa-admin-topbar");
  if (!topbar) {
    topbar = document.createElement("div");
    topbar.id = "jxa-admin-topbar";
    topbar.style.cssText = "position:fixed;top:0;left:0;right:0;height:56px;background:rgba(255,255,255,0.96);border-bottom:1px solid #E3E8EE;display:flex;align-items:center;justify-content:space-between;padding:0 16px;z-index:1001;backdrop-filter:blur(12px);";
    topbar.innerHTML = `<button type="button" id="jxa-sb-toggle" aria-label="Toggle admin menu" style="background:#F6F9FC;border:1px solid #E3E8EE;color:#0A2540;padding:6px 12px;border-radius:8px;font-size:13px;font-weight:500;cursor:pointer;">☰ Menu</button><span style="font-family:'Geist',sans-serif;font-weight:600;color:#0A2540;font-size:15px;">JobXApply <span style="color:#635BFF;">Owner</span></span><button type="button" data-admin-logout="1" style="background:#fff;border:1px solid #E3E8EE;color:#33465C;padding:5px 12px;border-radius:99px;font-size:12px;cursor:pointer;">Sign out</button>`;
    document.body.prepend(topbar);
  }

  let sidebar = document.getElementById("jxa-admin-sidebar");
  if (!sidebar) {
    sidebar = document.createElement("aside");
    sidebar.id = "jxa-admin-sidebar";
    sidebar.setAttribute("aria-label", "Admin Console Navigation");
    sidebar.style.cssText = "position:fixed;top:0;left:0;bottom:0;width:248px;background:#FFFFFF;border-right:1px solid #E3E8EE;display:flex;flex-direction:column;z-index:1002;overflow-y:auto;padding:18px 14px;";
    document.body.prepend(sidebar);
  }

  const groupsHtml = ADMIN_NAV_GROUPS.map(g => {
    const linksHtml = g.items.map(it => {
      const isAct = it.file === activePage;
      return `<a href="${escHtml(it.file)}" class="jxa-sb-link${isAct ? " active" : ""}">${escHtml(it.label)}</a>`;
    }).join("");
    return `<div style="margin-bottom:16px;"><div style="font-family:'Geist Mono',monospace;font-size:10.5px;letter-spacing:0.08em;text-transform:uppercase;color:#64748B;padding:0 12px 6px;">${escHtml(g.group)}</div>${linksHtml}</div>`;
  }).join("");

  sidebar.innerHTML = `
    <a href="index.html" style="display:flex;align-items:center;gap:10px;text-decoration:none;padding:4px 8px 16px;border-bottom:1px solid #E3E8EE;margin-bottom:16px;">
      <img src="../assets/brand/app-icon.svg?v=8" alt="JobXApply" width="28" height="28" style="width:28px;height:28px;border-radius:7px;display:block;flex-shrink:0;">
      <span style="font-family:'Geist',sans-serif;font-size:16px;font-weight:600;letter-spacing:-0.02em;color:#0A2540;">JobXApply <span style="font-family:'Geist Mono',monospace;font-size:10px;color:#635BFF;background:#EDEBFF;padding:2px 7px;border-radius:99px;margin-left:2px;">OWNER</span></span>
    </a>
    <div style="flex:1;">${groupsHtml}</div>
    <div style="border-top:1px solid #E3E8EE;padding-top:14px;display:flex;flex-direction:column;gap:8px;">
      <a href="../dashboard.html" style="display:block;text-align:center;padding:8px 12px;border-radius:99px;border:1px solid #E3E8EE;color:#0A2540;text-decoration:none;font-size:12.5px;font-weight:500;background:#F6F9FC;">Back to App</a>
      <button type="button" data-admin-logout="1" style="width:100%;padding:8px 12px;border-radius:99px;border:1px solid #FECACA;background:#FEF2F2;color:#DC2626;cursor:pointer;font-size:12.5px;font-weight:500;">Sign Out</button>
    </div>
  `;

  if (!window.__jxaAdminLogoutBound) {
    window.__jxaAdminLogoutBound = true;
    document.addEventListener("click", (e) => {
      if (e.target && e.target.closest && e.target.closest("[data-admin-logout]")) adminLogout();
    });
  }

  const toggle = document.getElementById("jxa-sb-toggle");
  if (toggle) {
    toggle.onclick = () => sidebar.classList.toggle("open");
  }

  // Prefetch sibling admin HTML pages on hover for instant navigation
  sidebar.querySelectorAll("a.jxa-sb-link").forEach(link => {
    link.addEventListener("mouseenter", () => {
      const href = link.getAttribute("href");
      if (!href || href === activePage || document.querySelector(`link[rel="prefetch"][href="${href}"]`)) return;
      const pf = document.createElement("link");
      pf.rel = "prefetch";
      pf.href = href;
      document.head.appendChild(pf);
    }, { passive: true, once: true });
  });
}

function adminLogout() {
  _clearAdminVerified();
  adminCacheClear();
  if (typeof triggerSessionLogout === "function") {
    triggerSessionLogout("logged_out", true);
    return;
  }
  try {
    Object.keys(localStorage).forEach(k => {
      if (k.startsWith("jxa_") || (k.startsWith("sb-") && k.endsWith("-auth-token"))) localStorage.removeItem(k);
    });
    Object.keys(sessionStorage).forEach(k => {
      if (k.startsWith("jxa_") || (k.startsWith("sb-") && k.endsWith("-auth-token"))) sessionStorage.removeItem(k);
    });
    sessionStorage.setItem("jxa_logged_out", "1");
  } catch (_) {}
  window.location.replace("../index.html?logged_out=1");
}

async function verifyAdminAccess(onSuccess) {
  const token = adminToken();
  if (!token) {
    window.location.replace("login.html");
    return;
  }

  // Reuse verification within the current document only.
  if (_isAdminSessionCached(token)) {
    unlockAdminPageRender();
    if (typeof onSuccess === "function") onSuccess();
    return;
  }

  // Verify access with the server before revealing the admin workspace.
  try {
    let res = await adminFetch("/admin/session", { signal: AbortSignal.timeout(15000) });
    // Support a frontend rollout before the API rollout.
    if (res.status === 404) res = await adminFetch("/admin/stats", { signal: AbortSignal.timeout(15000) });
    if (res.ok) {
      _markAdminVerified(adminToken());
      unlockAdminPageRender();
      if (typeof onSuccess === "function") onSuccess();
      return;
    }
    if (res.status === 401) return;
    if (res.status === 403) {
      _clearAdminVerified();
      window.location.replace("../dashboard.html");
      return;
    }
    throw new Error(res.status === 429 ? "Too many access checks. Wait a moment before retrying."
      : "Admin access could not be verified. Try again.");
  } catch (e) {
    const loading = document.getElementById("jxa-admin-loading");
    if (!loading) return;
    loading.replaceChildren();
    const message = document.createElement("p");
    message.textContent = e.name === "TimeoutError" ? "Admin access verification timed out. Try again."
      : e.message === "Too many access checks. Wait a moment before retrying." ? e.message
      : "Admin access could not be verified. Try again.";
    const retry = document.createElement("button");
    retry.type = "button";
    retry.className = "btn";
    retry.textContent = "Retry";
    retry.onclick = () => {
      retry.disabled = true;
      message.textContent = "Verifying admin access…";
      verifyAdminAccess(onSuccess);
    };
    loading.append(message, retry);
  }
}

function timeSince(tsMs) {
  if (!tsMs) return "Never";
  const diff = Date.now() - Number(tsMs);
  const m = Math.floor(diff / 60000);
  if (m < 1) return "Just now";
  if (m < 60) return m + "m ago";
  const h = Math.floor(m / 60);
  if (h < 24) return h + "h ago";
  return Math.floor(h / 24) + "d ago";
}

function fmtNum(n) {
  if (n === undefined || n === null || n === "--") return "--";
  return Number(n).toLocaleString();
}

function fmtInr(paise) {
  if (paise === undefined || paise === null) return "₹0";
  return "₹" + (Number(paise) / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });
}
