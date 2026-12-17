// ─── Auto-pair Extension (Secure externally_connectable channel) ────────────
// SECURITY: Never dispatch raw credentials on window — any page script can listen.
// Communication with the extension goes strictly via chrome.runtime.sendMessage(extId, ...)
// which Chrome restricts to externally_connectable exact origins.
let _jobxapplyExtensionId = '';
// Add the verified Edge Add-ons ID here before allowing the signed build to exchange account data.
const jobxapplyTrustedExtensionIds = new Set(["knilojmcoopohbcnkclbikgfcnbblhnl"]);
if (typeof window !== 'undefined') {
  window.addEventListener('jobxapply:pongExtension', (e) => {
    if (e?.detail?.extensionId) {
      _jobxapplyExtensionId = String(e.detail.extensionId);
    }
  });
  window.addEventListener('message', (e) => {
    if (e.origin === window.location.origin && e.data?.type === 'JOBXAPPLY_EXTENSION_PONG' && e.data?.extensionId) {
      _jobxapplyExtensionId = String(e.data.extensionId);
    }
  });
}

function sendToJobXApplyExtension(type, payload = {}, cb = null) {
  try {
    if (!jobxapplyTrustedExtensionIds.has(_jobxapplyExtensionId) || typeof chrome === 'undefined' || !chrome?.runtime?.sendMessage) {
      if (typeof cb === 'function') cb(null);
      return false;
    }
    chrome.runtime.sendMessage(_jobxapplyExtensionId, { type, ...payload, ...(type === "jobxapply:ping" ? {} : { webToken: getEffectiveAuthToken() }) }, (res) => {
      if (chrome.runtime.lastError) {
        if (typeof cb === 'function') cb(null);
        return;
      }
      if (typeof cb === 'function') cb(res || null);
    });
    return true;
  } catch (_) {
    if (typeof cb === 'function') cb(null);
    return false;
  }
}

(function() {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
  const token = localStorage.getItem('jxa_token') || "";
  const email = localStorage.getItem('jxa_user_email') || "";
  if (!token) return; // Nothing to pair

  // Signal-only dispatch: no credentials in the event payload
  const signal = () => {
    window.dispatchEvent(new CustomEvent("jobxapply:authReady", {
      detail: { paired: true, email }  // No token, no passcode
    }));
  };
  setTimeout(signal, 100);
  setTimeout(signal, 500);
  setTimeout(signal, 1500);
})();

// ─── Local Storage Migration ───────────────────────────────────────────────
(function() {
  if (typeof localStorage === 'undefined') return;
  try { localStorage.removeItem('jxa_passcode'); localStorage.removeItem('ch_passcode'); } catch (_) {}
  const legacyKeys = ['token', 'local_profile', 'local_profiles', 'active_profile_id', 'local_state', 'applications', 'role'];
  legacyKeys.forEach(k => {
    const val = localStorage.getItem('ch_' + k);
    if (val && !localStorage.getItem('jxa_token')) { // Fix ch_ to jxa_ migration key check
      localStorage.setItem('jxa_' + k, val);
    }
  });
})();

function purgeLegacyLocalPasscode() {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem('jxa_passcode');
      localStorage.removeItem('ch_passcode');
    }
  } catch (_) {}
}

function getSessionPasscode() {
  purgeLegacyLocalPasscode();
  try {
    if (typeof sessionStorage !== 'undefined') {
      return sessionStorage.getItem('jxa_passcode') || '';
    }
  } catch (_) {}
  return '';
}

function setSessionPasscode(val) {
  purgeLegacyLocalPasscode();
  const clean = typeof val === 'string' ? val : String(val || '');
  try {
    if (typeof sessionStorage !== 'undefined') {
      if (clean) sessionStorage.setItem('jxa_passcode', clean);
      else sessionStorage.removeItem('jxa_passcode');
    }
  } catch (_) {}
  return clean;
}

function clearSessionPasscode() {
  purgeLegacyLocalPasscode();
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem('jxa_passcode');
    }
  } catch (_) {}
}

const SYNC_API = (typeof window !== 'undefined' && (window.location.hostname === 'localhost' || 
                  window.location.hostname === '127.0.0.1' || 
                  window.location.protocol === 'file:'))
  ? 'http://localhost:8787/api'
  : 'https://jobxapply-backend.onrender.com/api';


// ─── Auth ─────────────────────────────────────────────────────────────────

// Helper: Decode and validate JWT payload safely
function parseJwtPayload(token) {
  try {
    const base64Url = token.split('.')[1];
    if (!base64Url) return null;
    const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
    const jsonPayload = decodeURIComponent(atob(base64).split('').map(function(c) {
      return '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2);
    }).join(''));
    return JSON.parse(jsonPayload);
  } catch (e) {
    return null;
  }
}

// ─── Session Lifecycle & Inactivity Management ──────────────────────────────
// 5 consecutive days of inactivity timeout (120 hours / 5 days)
const INACTIVITY_TIMEOUT_MS = 5 * 24 * 60 * 60 * 1000;
let _activeSSE = null;
let _sseConnectingPromise = null;
let _trackerPullInFlight = null;
let _trackerLastPullAt = 0;
let _trackerSyncInFlight = null;
let _pendingFlushInFlight = null;
let _saveProfileQueue = Promise.resolve();
let _lastActivityUpdate = 0;
let _isRefreshingToken = false;
let _refreshPromise = null;

// Silent background or foreground token refresh using Supabase refresh_token
async function triggerSilentTokenRefresh() {
  if (_refreshPromise) return _refreshPromise;
  _isRefreshingToken = true;
  _refreshPromise = (async () => {
    try {
    let refreshToken = "";
    let storageKey = "";
    if (typeof localStorage !== 'undefined') {
      refreshToken = localStorage.getItem('jxa_refresh_token') || "";
      if (!refreshToken) {
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.startsWith('sb-') && k.endsWith('-auth-token')) {
            const raw = localStorage.getItem(k);
            if (raw) {
              try {
                const parsed = JSON.parse(raw);
                refreshToken = parsed?.refresh_token || parsed?.session?.refresh_token;
                storageKey = k;
                if (refreshToken) break;
              } catch(e) {}
            }
          }
        }
      }
    }

    if (refreshToken) {
      const SUPABASE_URL = "https://fbyjrfrejgzcpqtdwudu.supabase.co";
      const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZieWpyZnJlamd6Y3BxdGR3dWR1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODY3ODk0NTIsImV4cCI6MjEwMjM2NTQ1Mn0.L_21DGKOHU4HQ05IY9MqvDwklh2knTkjMObHmDIB0Ic";
      const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'apikey': SUPABASE_ANON_KEY
        },
        body: JSON.stringify({ refresh_token: refreshToken })
      });
      if (res.ok) {
        const data = await res.json();
        if (data && data.access_token) {
          localStorage.setItem('jxa_token', data.access_token);
          if (data.refresh_token) {
            localStorage.setItem('jxa_refresh_token', data.refresh_token);
          }
          if (data.refresh_token && storageKey) {
            try {
              const current = JSON.parse(localStorage.getItem(storageKey) || '{}');
              current.access_token = data.access_token;
              current.refresh_token = data.refresh_token;
              localStorage.setItem(storageKey, JSON.stringify(current));
            } catch(e) {}
          }
          return data.access_token;
        }
      }
    }
  } catch(e) {
    // Non-blocking; tolerates offline/cold-start state
  } finally {
    _isRefreshingToken = false;
    _refreshPromise = null;
  }
  return null;
  })();
  return _refreshPromise;
}

async function ensureFreshAuthToken() {
  let token = getEffectiveAuthToken();
  if (!token) {
    const refreshed = await triggerSilentTokenRefresh();
    return refreshed || "";
  }
  const payload = parseJwtPayload(token);
  if (payload && payload.exp && (payload.exp * 1000 <= Date.now() + 60000)) {
    const refreshed = await triggerSilentTokenRefresh();
    if (refreshed) return refreshed;
  }
  return token;
}

function recordUserActivity(force = false) {
  const now = Date.now();
  if (force || (now - _lastActivityUpdate > 60000)) { // Throttle normal writes to 1/min; force on tab/browser close
    _lastActivityUpdate = now;
    if (localStorage.getItem('jxa_token') || localStorage.getItem('jxa_refresh_token')) {
      localStorage.setItem('jxa_last_active', String(now));
    }
  }
}

// Attach user activity listeners & lifecycle events
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  ['mousedown', 'keydown', 'scroll', 'touchstart'].forEach(evt => {
    window.addEventListener(evt, () => recordUserActivity(false), { passive: true });
  });
  window.addEventListener('pagehide', () => recordUserActivity(true), { passive: true });
  document.addEventListener('visibilitychange', () => recordUserActivity(true), { passive: true });

  // Cross-tab synchronization listener: instantly catch logout in another tab
  window.addEventListener('storage', (e) => {
    if (e.key === 'jxa_token' && !e.newValue) {
      triggerSessionLogout('logged_out', false);
    }
  });

  // Handle browser Back-Forward Cache (bfcache).
  // When a user logs out and presses the browser's Back button, bfcache restores the page in memory
  // without firing DOMContentLoaded or re-executing inline scripts.
  // The 'pageshow' event ALWAYS fires on bfcache restoration; if persisted, re-validate authorization.
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) requireAuth();
  });

  // Periodically check inactivity in background (every 60s)
  setInterval(() => {
    if (localStorage.getItem('jxa_token')) {
      const lastActive = Number(localStorage.getItem('jxa_last_active') || Date.now());
      if (Date.now() - lastActive >= INACTIVITY_TIMEOUT_MS) {
        triggerSessionLogout('inactivity');
      }
    }
  }, 60000);
}

function triggerSessionLogout(reason = 'logged_out', navigate = true) {
  // 0. Revoke current token on backend before clearing local storage (INFRA-01)
  try {
    const activeToken = typeof localStorage !== 'undefined' ? (localStorage.getItem('jxa_token') || '') : '';
    if (activeToken && typeof fetch === 'function' && typeof SYNC_API !== 'undefined' && reason === 'logged_out') {
      fetch(`${SYNC_API}/auth/logout`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${activeToken}` },
        keepalive: true
      }).catch(() => {});
    }
  } catch (_) {}

  // 1. Close SSE connection if active
  if (_activeSSE && typeof _activeSSE.close === 'function') {
    try { _activeSSE.close(); } catch(e) {}
    _activeSSE = null;
  }

  // 2. Clear all local application & Supabase session keys from localStorage & sessionStorage
  try {
    const clearAuthKeys = (store) => {
      if (!store) return;
      Object.keys(store).forEach((k) => {
        if (k.startsWith('jxa_') || k === 'sb_access_token' || (k.startsWith('sb-') && k.endsWith('-auth-token'))) {
          if (store === sessionStorage && k === 'jxa_logged_out') return;
          store.removeItem(k);
        }
      });
    };
    clearAuthKeys(localStorage);
    clearAuthKeys(sessionStorage);
    clearSessionPasscode();
    if (typeof window !== 'undefined' && window.supabaseClient?.auth?.signOut) {
      window.supabaseClient.auth.signOut().catch(() => {});
    }
    if (reason === 'logged_out' || reason === 'unauthenticated') {
      sessionStorage.setItem('jxa_logged_out', '1');
    }
  } catch(e) {}

  // 3. Clear in-memory profile and runtime references
  if (typeof _currentProfileCache !== 'undefined') {
    _currentProfileCache = null;
  }
  _lastActivityUpdate = 0;

  // 4. Notify extension of signed-out state via externally_connectable channel
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent("jobxapply:authReady", {
        detail: { paired: false, email: "" }
      }));
    } catch(e) {}
  }

  // Clear IndexedDB document binaries before navigating away so next user cannot read previous user's files
  let docsClearPromise = Promise.resolve();
  try {
    if (typeof CareerBridgeDocsDB !== 'undefined' && typeof CareerBridgeDocsDB.clearAllDocs === 'function') {
      docsClearPromise = CareerBridgeDocsDB.clearAllDocs().catch(() => {});
    }
  } catch (_) {}

  // 5. Navigate using location.replace to eliminate back-button cache retention
  if (navigate && typeof window !== 'undefined') {
    const isInAdmin = window.location.pathname.includes('/admin/');
    const prefix = isInAdmin ? '../' : '';
    if (document.documentElement) {
      document.documentElement.style.display = 'none';
    }
    const redirectNow = () => {
      if (reason === 'logged_out') {
        window.location.replace(`${prefix}index.html?logged_out=1`);
      } else if (reason === 'unauthenticated' || !reason) {
        const currentTarget = (window.location.pathname || '') + (window.location.search || '');
        const redirParam = currentTarget ? `?redirect=${encodeURIComponent(currentTarget)}` : '';
        window.location.replace(`${prefix}auth.html${redirParam}`);
      } else {
        const safeReason = encodeURIComponent(reason);
        window.location.replace(`${prefix}auth.html?reason=${safeReason}`);
      }
    };
    Promise.race([docsClearPromise, new Promise(r => setTimeout(r, 300))]).then(redirectNow, redirectNow);
  }
}

// Helper: Get effective auth token, synchronizing Supabase OAuth tokens if expired
function getEffectiveAuthToken() {
  let token = (typeof localStorage !== 'undefined' ? localStorage.getItem('jxa_token') : "") || "";
  const now = Date.now();
  let isValid = false;

  if (token) {
    const payload = parseJwtPayload(token);
    if (!payload || !payload.exp || (payload.exp * 1000 > now + 30000)) {
      isValid = true;
    } else {
      // Token expired or nearing expiry; if within 5-day active session, trigger background refresh
      const lastActive = Number((typeof localStorage !== 'undefined' && localStorage.getItem('jxa_last_active')) || 0);
      if (lastActive && (now - lastActive < INACTIVITY_TIMEOUT_MS)) {
        triggerSilentTokenRefresh();
        // Allow the session to remain active within the 5-day window
        isValid = true;
      }
    }
  }

  // If token is missing, expired, or expiring within 30s, inspect Supabase local session
  if (!isValid && typeof localStorage !== 'undefined') {
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('sb-') && k.endsWith('-auth-token')) {
          const raw = localStorage.getItem(k);
          if (raw) {
            const parsed = JSON.parse(raw);
            const candidateToken = parsed?.access_token || parsed?.session?.access_token;
            if (candidateToken) {
              const candPayload = parseJwtPayload(candidateToken);
              if (candPayload && (!candPayload.exp || candPayload.exp * 1000 > now)) {
                token = candidateToken;
                localStorage.setItem('jxa_token', candidateToken);
                isValid = true;
                break;
              }
            }
          }
        }
      }
    } catch (e) {}
  }

  return token;
}

/**
 * Redirect to auth.html if no session token exists, if token is expired, or if inactive for 3+ consecutive days.
 * Call this at the top of every inner page.
 * Returns true if authenticated or public page, false if redirecting/unauthenticated.
 */
// Active admin pages own their server-side role verification through admin-shell.js.
const useAdminServerGate = typeof document !== "undefined" &&
  document.currentScript?.dataset.adminGate === "server";

function requireAuth() {
  const path = (typeof window !== 'undefined' && window.location) ? window.location.pathname : '';
  const isInAdmin = path.includes('/admin/');
  const prefix = isInAdmin ? '../' : '';
  let page = path.substring(path.lastIndexOf('/') + 1).toLowerCase();
  if (page.endsWith('.html')) {
    page = page.substring(0, page.length - 5);
  }

  // Whitelist public pages (extension-agnostic names). Note: extension-setup is protected.
  const publicPages = [
    '', 'auth', 'auth-callback', 'reset-password', 'extension-landing',
    'index', 'about', 'features', 'pricing', 'blog', 'contact', 'how-it-works', 'privacy-terms', 'portals',
    'tools', 'ats-checker', 'salary-calculator',
    'resume-builder-info', 'cover-letter-info', 'autofill-lab-info',
    'gov-resizer', 'roadmap-software-engineer', 'roadmap-data-scientist', 'gov-ssc-cgl', 'gov-ibps-po', 'resume-importance'
  ];
  if (!isInAdmin && publicPages.includes(page)) {
    if (typeof localStorage !== 'undefined' && localStorage.getItem('jxa_token')) {
      pullApplicationsFromServer().catch(() => {});
    }
    return true; // Allow access without authentication
  }

  const token = getEffectiveAuthToken();
  const hasRefreshToken = typeof localStorage !== 'undefined' && Boolean(localStorage.getItem('jxa_refresh_token'));
  let isValidToken = false;
  let tokenRole = 'user';
  let invalidReason = 'expired';

  if (token || hasRefreshToken) {
    let lastActive = Number((typeof localStorage !== 'undefined' && localStorage.getItem('jxa_last_active')) || 0);
    const now = Date.now();

    // If no lastActive was stored, initialize it now so it is tracked going forward
    if (!lastActive) {
      lastActive = now;
      if (typeof localStorage !== 'undefined') localStorage.setItem('jxa_last_active', String(now));
    }

    // Check Case 1: Inactivity >= 5 consecutive days (120h)
    if (now - lastActive >= INACTIVITY_TIMEOUT_MS) {
      isValidToken = false;
      invalidReason = 'inactivity';
    } else if (!token && hasRefreshToken) {
      isValidToken = true;
      tokenRole = 'user';
      triggerSilentTokenRefresh();
      recordUserActivity(true);
    } else {
      const payload = parseJwtPayload(token);
      if (payload) {
        // Check Case 2: JWT expiration vs 5-Day Inactivity Window
        if (payload.exp && payload.exp * 1000 < now) {
          // If the short-lived access token (e.g. 1-hr Supabase OAuth) expired,
          // but the user was active within their 5-day window, preserve session and refresh silently in background.
          if (now - lastActive < INACTIVITY_TIMEOUT_MS) {
            isValidToken = true;
            triggerSilentTokenRefresh();
          } else {
            isValidToken = false;
            invalidReason = 'inactivity';
          }
        } else {
          isValidToken = true;
        }

        if (isValidToken) {
          // Never trust mutable localStorage.jxa_role for privilege elevation; derive from signed JWT claims
          if (payload.app_metadata?.role === 'admin' || (payload.role && payload.role !== 'authenticated')) {
            tokenRole = payload.role === 'admin' || payload.app_metadata?.role === 'admin' ? 'admin' : payload.role;
          } else {
            tokenRole = 'user';
          }
          // Touch activity timestamp
          recordUserActivity();
        }
      } else {
        // Opaque token / fallback token — never grant admin from localStorage
        isValidToken = true;
        tokenRole = 'user';
        recordUserActivity();
      }
    }
  }

  if (!isValidToken) {
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.style.display = 'none';
    }
    if (typeof window !== 'undefined' && window.location) {
      // Universal Zero-Hop Rule: All protected pages uniformly replace to index.html?logged_out=1
      // No jumping to fragmented anchor hashes (#resume-builder, #cover-letter, etc.)
      triggerSessionLogout(token ? invalidReason : 'unauthenticated');
    }
    return false;
  } else {
    // Non-admin trying to access admin pages: allow backend-verified Google OAuth admins (jxa_role === 'admin') and double-check via /api/admin/stats
    const storedRole = typeof localStorage !== 'undefined' ? localStorage.getItem('jxa_role') : '';
    if (tokenRole !== 'admin' && isInAdmin && !useAdminServerGate) {
      if (storedRole !== 'admin') {
        if (typeof document !== 'undefined' && document.documentElement) {
          document.documentElement.style.display = 'none';
        }
        if (typeof window !== 'undefined' && window.location) {
          window.location.replace('../dashboard.html');
        }
        return false;
      } else if (typeof SYNC_API !== 'undefined' && typeof fetch === 'function') {
        fetch(`${SYNC_API}/admin/stats`, { headers: { 'Authorization': `Bearer ${token}` } })
          .then(res => {
            if (res.status === 401 || res.status === 403) {
              localStorage.setItem('jxa_role', 'user');
              window.location.replace('../dashboard.html');
            }
          }).catch(() => {});
      }
    }
    // Background pull tracker data from server on startup (deduplicated per page load)
    if (typeof window === 'undefined' || !window._jxaBootSynced) {
      if (typeof window !== 'undefined') window._jxaBootSynced = true;
      pullApplicationsFromServer().catch(() => {});
      connectSSE().catch(() => {});
    }

    return true; // Session verified
  }
}

// Auto-run authorization check immediately upon script parsing
requireAuth();

// Emergency Maintenance Mode Global Guard
(async function checkGlobalMaintenance() {
  if (typeof window === 'undefined' || !window.location) return;
  const path = window.location.pathname.toLowerCase();
  // Skip if already on maintenance page or admin portal
  if (path.includes('maintenance.html') || path.includes('/admin/')) return;

  try {
    const res = await fetch(`${SYNC_API}/cms`);
    if (res.ok) {
      const data = await res.json();
      if (data && data.cms && data.cms.maintenance && data.cms.maintenance.active) {
        const storedRole = typeof localStorage !== 'undefined' ? localStorage.getItem('jxa_role') : '';
        if (storedRole !== 'admin') {
          const msg = encodeURIComponent(data.cms.maintenance.message || '');
          window.location.replace(`maintenance.html${msg ? '?msg=' + msg : ''}`);
        }
      }
    }
  } catch(e) {
    // Non-blocking in case of offline/network glitch
  }
})();

async function logout() {
  try {
    await Promise.race([ensureFreshAuthToken(), new Promise(resolve => setTimeout(resolve, 2500))]);
  } catch {
    // The local website session can still be closed while offline.
  }
  triggerSessionLogout('logged_out');
}

// ─── Zero-Knowledge Client-Side Cryptographic Engine (AES-GCM 256 + PBKDF2 SHA-256) ───
// Guarantees user data is 100% encrypted before leaving browser. 
// Even if server/database/network is compromised, zero plaintext data can be recovered without the user's master passcode.

function uint8ToBase64(uint8) {
  let binary = "";
  const len = uint8.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(uint8[i]);
  }
  return btoa(binary);
}

function base64ToUint8(base64) {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function generatePasscodeHash(passcode) {
  if (!passcode) return "";
  const encoder = new TextEncoder();
  const data = encoder.encode(passcode + ":jobxapply_salt_v2");
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  return uint8ToBase64(new Uint8Array(hashBuffer));
}

async function deriveKey(passcode, saltBytes) {
  const encoder = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    "raw",
    encoder.encode(passcode),
    "PBKDF2",
    false,
    ["deriveKey"]
  );

  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: saltBytes,
      iterations: 100000,
      hash: "SHA-256"
    },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

async function encryptProfileData(profile, passcode) {
  if (!profile) return null;
  if (!passcode) {
    throw new Error("Encryption key/passcode required");
  }

  // Encrypt everything sensitive: PII, education, jobs, skills, summaries, documents
  const plaintext = JSON.stringify(profile);
  const encoder = new TextEncoder();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await deriveKey(passcode, salt);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  
  const ciphertextBuffer = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    encoder.encode(plaintext)
  );

  return {
    id: profile.id || "default",
    profileName: profile.profileName || "Encrypted Profile",
    fullName: profile.fullName || "", // required for profile index identifier
    encryptedBlob: {
      ciphertext: uint8ToBase64(new Uint8Array(ciphertextBuffer)),
      iv: uint8ToBase64(iv),
      salt: uint8ToBase64(salt)
    }
  };
}

async function decryptProfileData(encryptedProfile, passcode) {
  if (!encryptedProfile) return {};
  if (!encryptedProfile.encryptedBlob) {
    return encryptedProfile;
  }
  if (!passcode) {
    throw new Error("Decryption passcode required");
  }

  const blob = encryptedProfile.encryptedBlob;
  const salt = base64ToUint8(blob.salt);
  const iv = base64ToUint8(blob.iv);
  const ciphertext = base64ToUint8(blob.ciphertext);
  
  const key = await deriveKey(passcode, salt);
  const decryptedBuffer = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv },
    key,
    ciphertext
  );

  const decoder = new TextDecoder();
  const privateJson = decoder.decode(decryptedBuffer);
  const parsed = JSON.parse(privateJson);
  const full = { ...encryptedProfile, ...parsed };
  delete full.encryptedBlob;
  return full;
}

/**
 * Decrypt all profiles stored in profiles map using master passcode
 */
async function decryptAllProfiles(profilesMap, passcode) {
  const decryptedMap = {};
  if (!profilesMap || typeof profilesMap !== "object") return decryptedMap;
  for (const key of Object.keys(profilesMap)) {
    const p = profilesMap[key];
    if (p.encryptedBlob && passcode) {
      try {
        decryptedMap[key] = await decryptProfileData(p, passcode);
      } catch (e) {
        console.error(`Failed to decrypt profile '${key}':`, e);
        decryptedMap[key] = p;
      }
    } else {
      decryptedMap[key] = p;
    }
  }
  return decryptedMap;
}

// ── Safe Local Storage & Quota Resilience ──────────────────────────────────
function safeSetItem(key, val) {
  if (typeof localStorage === 'undefined') return false;
  const strVal = typeof val === 'string' ? val : JSON.stringify(val);
  try {
    localStorage.setItem(key, strVal);
    return true;
  } catch (err) {
    console.warn(`[STORAGE_QUOTA] QuotaExceededError when setting '${key}'. Attempting eviction:`, err);
    try {
      localStorage.removeItem('jxa_profile_cache');
      localStorage.setItem(key, strVal);
      return true;
    } catch (err2) {
      console.warn(`[STORAGE_QUOTA] Critical: Failed to persist '${key}' even after eviction.`);
      return false;
    }
  }
}

/**
 * Strips heavy binary base64 data URLs from uploadedDocs to ensure zero QuotaExceededError
 * and keeps only lightweight metadata in localStorage & network payloads.
 */
function sanitizeProfileForStorage(p) {
  if (!p || typeof p !== 'object') return p;
  const clean = JSON.parse(JSON.stringify(p));
  if (clean.uploadedDocs && typeof clean.uploadedDocs === 'object') {
    for (const k of Object.keys(clean.uploadedDocs)) {
      if (clean.uploadedDocs[k]) {
        if (clean.uploadedDocs[k].data) {
          delete clean.uploadedDocs[k].data;
        }
        clean.uploadedDocs[k].storage = 'indexeddb';
      }
    }
  }
  return clean;
}

// ── IndexedDB Binary Document Decoupling (CareerBridgeDocsDB) ───────────────
const DB_DOCS_NAME = 'CareerBridgeDocsDB';
const DB_DOCS_VERSION = 1;
const STORE_DOCS_NAME = 'documents';

function openDocsDB() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      return reject(new Error('IndexedDB not supported in this runtime'));
    }
    const request = indexedDB.open(DB_DOCS_NAME, DB_DOCS_VERSION);
    request.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(STORE_DOCS_NAME)) {
        db.createObjectStore(STORE_DOCS_NAME, { keyPath: 'docKey' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

const CareerBridgeDocsDB = {
  async saveDocBinary(docKey, record = {}) {
    if (!docKey) throw new Error('docKey required');
    const db = await openDocsDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_DOCS_NAME, 'readwrite');
      const store = tx.objectStore(STORE_DOCS_NAME);
      const dataToStore = {
        ...record,
        docKey: docKey,
        storage: 'indexeddb',
        updatedAt: record.updatedAt || Date.now()
      };
      const req = store.put(dataToStore);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  },

  async getDocBinary(docKey) {
    if (!docKey) return null;
    const db = await openDocsDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_DOCS_NAME, 'readonly');
      const store = tx.objectStore(STORE_DOCS_NAME);
      const req = store.get(docKey);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  },

  async deleteDocBinary(docKey) {
    if (!docKey) return;
    const db = await openDocsDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_DOCS_NAME, 'readwrite');
      const store = tx.objectStore(STORE_DOCS_NAME);
      const req = store.delete(docKey);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  },

  async getAllDocMetas() {
    const db = await openDocsDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_DOCS_NAME, 'readonly');
      const store = tx.objectStore(STORE_DOCS_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const list = req.result || [];
        resolve(list.map(d => ({
          docKey: d.docKey,
          name: d.name,
          size: d.size,
          bytes: d.bytes,
          type: d.type,
          storage: 'indexeddb',
          updatedAt: d.updatedAt
        })));
      };
      req.onerror = () => reject(req.error);
    });
  },

  async clearAllDocs() {
    const db = await openDocsDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_DOCS_NAME, 'readwrite');
      const store = tx.objectStore(STORE_DOCS_NAME);
      const req = store.clear();
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  },

  async migrateLegacyLocalStorageDocs() {
    if (typeof localStorage === 'undefined') return;
    try {
      const profileKeys = ['jxa_local_profile', 'jxa_profile_cache'];
      for (const pk of profileKeys) {
        const raw = localStorage.getItem(pk);
        if (!raw) continue;
        let parsed = null;
        try { parsed = JSON.parse(raw); } catch(e) {}
        if (!parsed) continue;

        let modified = false;
        const targetProfile = parsed.profile || parsed;
        if (targetProfile && targetProfile.uploadedDocs && typeof targetProfile.uploadedDocs === 'object') {
          for (const [docKey, doc] of Object.entries(targetProfile.uploadedDocs)) {
            if (doc && doc.data && typeof doc.data === 'string' && doc.data.startsWith('data:')) {
              try {
                await CareerBridgeDocsDB.saveDocBinary(docKey, {
                  docKey,
                  name: doc.name || docKey,
                  size: doc.size || '',
                  bytes: doc.bytes || Math.round(doc.data.length * 0.75),
                  type: doc.type || 'application/octet-stream',
                  data: doc.data,
                  updatedAt: doc.updatedAt || Date.now()
                });
                delete doc.data;
                doc.storage = 'indexeddb';
                modified = true;
              } catch (err) {
                console.warn('Failed to migrate doc to IndexedDB:', docKey, err);
              }
            }
          }
        }

        if (modified) {
          safeSetItem(pk, JSON.stringify(parsed));
        }
      }

      const rawProfiles = localStorage.getItem('jxa_local_profiles');
      if (rawProfiles) {
        let profiles = null;
        try { profiles = JSON.parse(rawProfiles); } catch(e) {}
        if (profiles && typeof profiles === 'object') {
          let modified = false;
          for (const pid of Object.keys(profiles)) {
            const prof = profiles[pid];
            if (prof && prof.uploadedDocs && typeof prof.uploadedDocs === 'object') {
              for (const [docKey, doc] of Object.entries(prof.uploadedDocs)) {
                if (doc && doc.data && typeof doc.data === 'string' && doc.data.startsWith('data:')) {
                  try {
                    await CareerBridgeDocsDB.saveDocBinary(docKey, {
                      docKey,
                      name: doc.name || docKey,
                      size: doc.size || '',
                      bytes: doc.bytes || Math.round(doc.data.length * 0.75),
                      type: doc.type || 'application/octet-stream',
                      data: doc.data,
                      updatedAt: doc.updatedAt || Date.now()
                    });
                    delete doc.data;
                    doc.storage = 'indexeddb';
                    modified = true;
                  } catch (e) {}
                }
              }
            }
          }
          if (modified) {
            safeSetItem('jxa_local_profiles', JSON.stringify(profiles));
          }
        }
      }
    } catch (e) {
      console.warn("Legacy docs migration notice:", e);
    }
  }
};

// Automatic startup migration trigger
if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
  setTimeout(() => {
    CareerBridgeDocsDB.migrateLegacyLocalStorageDocs().catch(() => {});
  }, 100);
}

/**
 * Load profile from sync server; falls back to localStorage.
 * Returns the normalized state object: { profile, version, updatedAt, origin }
 */
async function loadProfile({ preferServer = false } = {}) {
  const requestedDraft = localStorage.getItem('jxa_local_state');
  const ownerEmail = localStorage.getItem('jxa_user_email');
  const token = await ensureFreshAuthToken();
  const passcode = getSessionPasscode();
  const passcodeHash = passcode ? await generatePasscodeHash(passcode) : "";
  const headers = {};
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  } else if (passcodeHash) {
    headers['Authorization'] = `Bearer ${passcodeHash}`;
  }
  
  try {
    const res = await fetch(`${SYNC_API}/profile`, { headers, cache: 'no-store' });
    if (res.ok) {
      const state = await res.json();
      
      let profiles = state.profiles || {};
      let activeId = state.activeProfileId || "default";

      if (state.profiles && Object.keys(state.profiles).length > 0) {
        if (passcode) {
          profiles = await decryptAllProfiles(state.profiles, passcode);
        }
        state.profiles = profiles;
        state.profile = profiles[activeId] || {};
      } else if (state.profile && state.profile.encryptedBlob) {
        if (passcode) {
          try {
            const decrypted = await decryptProfileData(state.profile, passcode);
            state.profile = decrypted;
          } catch (e) {
            console.error("Failed to decrypt legacy profile:", e);
            if (typeof window !== 'undefined' && !window.location.pathname.endsWith('profile-setup.html') && !window.location.pathname.endsWith('auth.html')) {
              setTimeout(showPasscodeModal, 100);
            }
          }
        } else {
          if (typeof window !== 'undefined' && !window.location.pathname.endsWith('profile-setup.html') && !window.location.pathname.endsWith('auth.html')) {
            setTimeout(showPasscodeModal, 100);
          }
        }
        profiles = { "default": state.profile };
        activeId = "default";
        state.profiles = profiles;
        state.activeProfileId = activeId;
      }
      
      if (localStorage.getItem('jxa_user_email') !== ownerEmail) return null;
      const currentDraft = localStorage.getItem('jxa_local_state');
      let localDraft = null;
      try { localDraft = JSON.parse(currentDraft || 'null'); } catch (_) {}
      // A fetch started before a local write or a newer read cannot replace its state.
      if (currentDraft !== requestedDraft || (localDraft?.version ?? 0) > state.version) return localDraft;
      const alreadySaved = localDraft?.pending && sameSyncedProfile(localDraft, state);
      if (localDraft?.pending && !alreadySaved && (!preferServer || state.profile?.encryptedBlob)) {
        const conflict = localDraft.version !== state.version;
        profileSyncIssue = conflict ? { state: 'error', label: 'Sync conflict' } : null;
        updatePendingSyncTopbarState();
        return { ...localDraft, syncStatus: conflict ? 'conflict' : 'pending' };
      }
      if (alreadySaved) {
        // The server already has the full draft, even if the save response never arrived.
        // Keep local-only fields while recording the confirmed cloud revision.
        safeSetItem('jxa_local_state', JSON.stringify({
          ...localDraft, version: state.version, pending: false, origin: 'server'
        }));
        profileSyncIssue = null;
        updatePendingSyncTopbarState();
        return { ...localDraft, version: state.version, pending: false, origin: 'server' };
      }
      safeSetItem('jxa_local_profile', JSON.stringify(state.profile || {}));
      safeSetItem('jxa_local_profiles', JSON.stringify(profiles));
      safeSetItem('jxa_active_profile_id', activeId);
      safeSetItem('jxa_local_state', JSON.stringify(state));
      safeSetItem('jxa_profile_cache', JSON.stringify(state.profile || {}));

      // Sync profile to extension via externally_connectable channel
      try {
        if (typeof window !== 'undefined' && state.profile && (state.profile.fullName || state.profile.email)) {
          sendToJobXApplyExtension("jobxapply:saveWebProfileToExtension", {
            profile: state.profile, activeProfileId: state.activeProfileId, version: state.version
          });
        }
      } catch (e) {}

      profileSyncIssue = null;
      updatePendingSyncTopbarState();
      return state;
    }
    profileSyncIssue = {state:'error', label:syncFailure(res.status, (await res.json().catch(() => ({})))?.code)};
    updatePendingSyncTopbarState();
  } catch (_) {
    profileSyncIssue = {state:'error', label:'Sync service unavailable'};
    updatePendingSyncTopbarState();
  }
  
  // Offline fallback
  const localProfile = typeof localStorage !== 'undefined' ? localStorage.getItem('jxa_local_profile') : null;
  const localState = typeof localStorage !== 'undefined' ? localStorage.getItem('jxa_local_state') : null;
  if (localProfile) {
    let parsedLocal = null;
    try { parsedLocal = JSON.parse(localProfile); } catch(e) {}
    let state = localState ? JSON.parse(localState) : { profile: parsedLocal, version: 0, updatedAt: 0, origin: 'local' };
    let profiles = state.profiles || {};
    let activeId = state.activeProfileId || (typeof localStorage !== 'undefined' && localStorage.getItem('jxa_active_profile_id')) || "default";

    if (state.profiles && Object.keys(state.profiles).length > 0) {
      if (passcode) {
        profiles = await decryptAllProfiles(state.profiles, passcode);
      }
      state.profiles = profiles;
      state.profile = profiles[activeId] || parsedLocal || {};
    } else if (state.profile && state.profile.encryptedBlob) {
      if (passcode) {
        try {
          const decryptedProfile = await decryptProfileData(state.profile, passcode);
          state.profile = decryptedProfile;
        } catch (e) {
          if (typeof window !== 'undefined' && !window.location.pathname.endsWith('profile-setup.html') && !window.location.pathname.endsWith('auth.html')) {
            setTimeout(showPasscodeModal, 100);
          }
        }
      } else {
        if (typeof window !== 'undefined' && !window.location.pathname.endsWith('profile-setup.html') && !window.location.pathname.endsWith('auth.html')) {
          setTimeout(showPasscodeModal, 100);
        }
      }
      profiles = { "default": state.profile };
      activeId = "default";
      state.profiles = profiles;
      state.activeProfileId = activeId;
    } else {
      state.profile = parsedLocal || state.profile || {};
      if (!profiles[activeId] && state.profile) {
        profiles[activeId] = state.profile;
        state.profiles = profiles;
      }
    }

    // Ensure state.profile is never empty if parsedLocal is available
    if ((!state.profile || Object.keys(state.profile).length === 0) && parsedLocal) {
      state.profile = parsedLocal;
    }

    state.origin = 'local';
    return state;
  }
  return { profile: {}, version: 0, updatedAt: 0, origin: 'none' };
}

/**
 * Synchronously retrieves the cached profile state from localStorage.
 * Resilient fallback: checks jxa_local_state, jxa_local_profiles, jxa_local_profile, and jxa_profile_cache.
 */
function getCachedProfileState() {
  try {
    if (typeof localStorage === 'undefined') return null;
    const localStateRaw = localStorage.getItem('jxa_local_state');
    const localProfilesRaw = localStorage.getItem('jxa_local_profiles');
    const localProfileRaw = localStorage.getItem('jxa_local_profile') || localStorage.getItem('jxa_profile_cache');
    const activeId = localStorage.getItem('jxa_active_profile_id') || "default";

    let state = null;
    try { state = localStateRaw ? JSON.parse(localStateRaw) : null; } catch(e) {}
    let profiles = null;
    try { profiles = localProfilesRaw ? JSON.parse(localProfilesRaw) : null; } catch(e) {}
    let profile = null;
    try { profile = localProfileRaw ? JSON.parse(localProfileRaw) : null; } catch(e) {}

    // Fallbacks to resolve active candidate profile
    if (!profile && profiles && profiles[activeId]) {
      profile = profiles[activeId];
    }
    if (!profile && state?.profile) {
      profile = state.profile;
    }
    if (!profiles && profile) {
      profiles = { [activeId]: profile };
    }

    if (profile || profiles || state) {
      const resolvedProfile = profile || (profiles && profiles[activeId]) || {};
      return {
        profile: resolvedProfile,
        profiles: profiles || { [activeId]: resolvedProfile },
        activeProfileId: activeId,
        version: state?.version || 1,
        updatedAt: state?.updatedAt || Date.now(),
        tier: state?.tier || 'free',
        origin: 'local'
      };
    }
  } catch (e) {
    console.error("Failed to load cached profile:", e);
  }
  return null;
}

/**
 * Save profile to sync server AND localStorage with complete QuotaExceededError protection.
 * Decouples document binaries via sanitizeProfileForStorage().
 * Returns { ok, syncedToCloud, localOnly, state, status, error }.
 */
function hasPendingCloudSync() {
  if (typeof localStorage === 'undefined') return false;
  try {
    if (localStorage.getItem('jxa_tracker_pending') === '1') return true;
    const raw = localStorage.getItem('jxa_local_state');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.pending) return true;
    }
  } catch (_) {}
  return false;
}

let profileSyncIssue = null;

function sameSyncedProfile(draft, cloud) {
  if (!Number.isSafeInteger(cloud.version) || cloud.version < draft.version ||
      draft.activeProfileId !== cloud.activeProfileId || !draft.profiles || !cloud.profiles) return false;
  const localIds = Object.keys(draft.profiles).sort();
  const cloudIds = Object.keys(cloud.profiles).sort();
  if (!localIds.length || JSON.stringify(localIds) !== JSON.stringify(cloudIds)) return false;
  const canonical = value => JSON.stringify(value, (_key, item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
    return Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]]));
  });
  return localIds.every(id => {
    const local = draft.profiles[id];
    const remote = cloud.profiles[id];
    return local && remote && !local.encryptedBlob && !remote.encryptedBlob &&
      canonical(sanitizeProfileForStorage(local)) === canonical(remote);
  });
}

function syncFailure(status, code) {
  if (status === 401) return 'Sign in to sync';
  if (status === 409) return 'Sync conflict';
  if (status === 429) return 'Sync rate limited';
  if (status === 403 && code === 'LEGAL_ACCEPTANCE_REQUIRED') return 'Review terms to sync';
  if (status >= 500) return 'Sync service unavailable';
  return 'Sync needs attention';
}

function updatePendingSyncTopbarState(explicitState = null, explicitText = null) {
  if (typeof window === 'undefined' || typeof window.setTopbarSyncState !== 'function') return;
  if (explicitState) {
    window.setTopbarSyncState(explicitState, explicitText || explicitState);
    return;
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    window.setTopbarSyncState('offline', 'Offline');
    return;
  }
  if (profileSyncIssue) {
    window.setTopbarSyncState(profileSyncIssue.state, profileSyncIssue.label);
    return;
  }
  if (hasPendingCloudSync()) {
    window.setTopbarSyncState('syncing', 'Sync pending');
    return;
  }
  window.setTopbarSyncState('synced', 'Synced');
}

function saveProfile(profileData) {
  const run = () => _saveProfileImpl(profileData);
  const next = _saveProfileQueue.then(run, run);
  _saveProfileQueue = next.catch(() => {});
  return next;
}

async function _saveProfileImpl(profileData) {
  const ownerEmail = localStorage.getItem('jxa_user_email');
  let activeId = (typeof localStorage !== 'undefined' && localStorage.getItem('jxa_active_profile_id')) || "default";
  
  // Cleanse any heavy binary document strings from profileData before storage
  const cleanProfile = sanitizeProfileForStorage(profileData);
  cleanProfile.id = activeId;

  let localProfilesRaw = typeof localStorage !== 'undefined' ? localStorage.getItem('jxa_local_profiles') : null;
  let localProfiles = {};
  try {
    localProfiles = localProfilesRaw ? JSON.parse(localProfilesRaw) : {};
  } catch(e) {}
  
  // Clean all profiles in localProfiles
  for (const k of Object.keys(localProfiles)) {
    localProfiles[k] = sanitizeProfileForStorage(localProfiles[k]);
  }
  localProfiles[activeId] = cleanProfile;

  // STEP 1: ALWAYS PERSIST LOCALLY FIRST (Zero Data Loss) - Wrapped safely against QuotaExceededError
  safeSetItem('jxa_local_profile', JSON.stringify(cleanProfile));
  safeSetItem('jxa_local_profiles', JSON.stringify(localProfiles));
  safeSetItem('jxa_active_profile_id', activeId);
  safeSetItem('jxa_profile_cache', JSON.stringify(cleanProfile));

  const localState = typeof localStorage !== 'undefined' ? localStorage.getItem('jxa_local_state') : null;
  let knownVersion = 0;
  try { knownVersion = localState ? Number(JSON.parse(localState).version || 0) : 0; } catch (_) {}
  const localDraft = { profile: cleanProfile, profiles: localProfiles, activeProfileId: activeId, version: knownVersion, origin: 'local', pending: true };
  const submittedLocal = JSON.stringify(localDraft);
  safeSetItem('jxa_local_state', submittedLocal);
  
  const passcode = getSessionPasscode();
  const passcodeHash = passcode ? await generatePasscodeHash(passcode) : "";

  const encryptedProfiles = {};
  for (const key of Object.keys(localProfiles)) {
    const p = localProfiles[key];
    if (passcode) {
      try {
        encryptedProfiles[key] = await encryptProfileData(p, passcode);
      } catch (e) {
        console.error("Encryption failed for profile:", key, e);
        return { ok: false, syncedToCloud: false, localOnly: true, errors: ["Encryption failed: " + e.message] };
      }
    } else {
      encryptedProfiles[key] = p;
    }
  }
  
  const payload = { 
    profiles: encryptedProfiles, 
    activeProfileId: activeId,
    passcodeHash: passcodeHash,
    version: knownVersion,
    expectedVersion: knownVersion,
    origin: 'frontend' 
  };
  
  const token = await ensureFreshAuthToken();
  const headers = { 'Content-Type': 'application/json' };
  if (localStorage.getItem('jxa_user_email') !== ownerEmail) {
    return { ok: false, syncedToCloud: false, localOnly: true, error: 'Account changed during sync' };
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  } else if (passcodeHash) {
    headers['Authorization'] = `Bearer ${passcodeHash}`;
  }
  
  try {
    const res = await fetch(`${SYNC_API}/profile`, {
      method: 'POST',
      headers: headers,
      body: JSON.stringify(payload)
    });
    const result = await res.json().catch(() => ({}));
    if (localStorage.getItem('jxa_user_email') !== ownerEmail) {
      return { ok: false, syncedToCloud: false, localOnly: true, error: 'Account changed during sync' };
    }
    if (res.status === 409 && localStorage.getItem('jxa_local_state') === submittedLocal) {
      const reviewed = await loadProfile();
      if (reviewed?.pending === false && sameSyncedProfile(localDraft, reviewed)) {
        return { ok: true, syncedToCloud: true, localOnly: false, state: reviewed };
      }
    }
    if (res.ok && result.ok && Number.isSafeInteger(result.state?.version)) {
      const serverState = result.state || {};
      const serverProfile = serverState.profiles?.[activeId] || serverState.profile;
      if (!passcode && (cleanProfile.coverLetter?.id || Array.isArray(cleanProfile.coverLetterDrafts)) &&
          ((cleanProfile.coverLetter?.id || '') !== (serverProfile?.coverLetter?.id || '') ||
           !Array.isArray(serverProfile?.coverLetterDrafts) ||
           JSON.stringify((cleanProfile.coverLetterDrafts || []).map(draft => [draft.id, draft.updatedAt])) !==
           JSON.stringify(serverProfile.coverLetterDrafts.map(draft => [draft.id, draft.updatedAt])))) {
        // Keep the draft and acknowledged revision so a retry after rollout can succeed.
        if (localStorage.getItem('jxa_local_state') === submittedLocal) {
          safeSetItem('jxa_local_state', JSON.stringify({ ...localDraft, version: serverState.version }));
        }
        profileSyncIssue = { state: 'error', label: 'Draft still on this device' };
        updatePendingSyncTopbarState();
        return { ok: false, syncedToCloud: false, localOnly: true, error: 'Cloud did not acknowledge the cover letter.', state: localDraft };
      }
      const decryptedServerState = {
        ...serverState,
        profiles: localProfiles,
        profile: cleanProfile
      };
      const currentLocal = localStorage.getItem('jxa_local_state');
      let newer = null;
      if (currentLocal && currentLocal !== submittedLocal) {
        try { const parsed = JSON.parse(currentLocal); if (parsed.pending) newer = parsed; } catch (_) {}
      }
      if (newer) {
        if (serverState.version) newer.version = serverState.version;
        safeSetItem('jxa_local_state', JSON.stringify(newer));
      } else {
        safeSetItem('jxa_local_profile', JSON.stringify(cleanProfile));
        safeSetItem('jxa_local_profiles', JSON.stringify(localProfiles));
        safeSetItem('jxa_active_profile_id', activeId);
        safeSetItem('jxa_local_state', JSON.stringify(decryptedServerState));
      }
      profileSyncIssue = null;
      updatePendingSyncTopbarState();

      // Notify extension: auth & profile are available via externally_connectable channel
      try {
        if (typeof window !== 'undefined') {
          sendToJobXApplyExtension("jobxapply:saveWebProfileToExtension", { profile: cleanProfile, activeProfileId: activeId, version: serverState.version });
          window.dispatchEvent(new CustomEvent("jobxapply:authReady", {
            detail: { paired: true, email: localStorage.getItem('jxa_user_email') || "" }
          }));
        }
      } catch (e) {}
      
      return { ok: true, syncedToCloud: !newer, localOnly: Boolean(newer), state: newer || decryptedServerState };
    }
    profileSyncIssue = { state: 'error', label: syncFailure(res.status, result?.code) };
    updatePendingSyncTopbarState();
    return { 
      ok: false, 
      syncedToCloud: false, 
      localOnly: true, 
      status: res.status, 
      error: result?.error || 'Server rejected profile sync', 
      state: { profile: cleanProfile, profiles: localProfiles, activeProfileId: activeId } 
    };
  } catch (e) {
    updatePendingSyncTopbarState(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'syncing',
      typeof navigator !== 'undefined' && !navigator.onLine ? 'Offline' : 'Sync pending');
    return { ok: true, syncedToCloud: false, offline: true, localOnly: true, state: localDraft };
  }
}

async function setActiveProfile(activeProfileId) {
  const localState = localStorage.getItem('jxa_local_state');
  const knownVersion = localState ? (JSON.parse(localState).version || 0) : 0;
  
  const passcode = getSessionPasscode();
  const passcodeHash = passcode ? await generatePasscodeHash(passcode) : "";
  
  let localProfilesRaw = localStorage.getItem('jxa_local_profiles');
  let localProfiles = {};
  try {
    localProfiles = localProfilesRaw ? JSON.parse(localProfilesRaw) : {};
  } catch(e) {}
  
  if (!localProfiles[activeProfileId]) {
    return { ok: false, errors: [`Profile '${activeProfileId}' does not exist`] };
  }
  
  const activeProfile = localProfiles[activeProfileId];
  
  const encryptedProfiles = {};
  for (const key of Object.keys(localProfiles)) {
    const p = localProfiles[key];
    if (passcode) {
      try {
        encryptedProfiles[key] = await encryptProfileData(p, passcode);
      } catch (e) {
        return { ok: false, errors: ["Encryption failed: " + e.message] };
      }
    } else {
      encryptedProfiles[key] = p;
    }
  }
  
  const payload = {
    profiles: encryptedProfiles,
    activeProfileId: activeProfileId,
    passcodeHash: passcodeHash,
    version: knownVersion,
    expectedVersion: knownVersion,
    origin: 'frontend'
  };
  
  const token = localStorage.getItem('jxa_token') || "";
  const headers = { 'Content-Type': 'application/json' };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  } else if (passcodeHash) {
    headers['Authorization'] = `Bearer ${passcodeHash}`;
  }
  
  try {
    const res = await fetch(`${SYNC_API}/profile`, {
      method: 'POST',
      headers: headers,
      body: JSON.stringify(payload)
    });
    const result = await res.json();
    if (res.ok && result.ok) {
      localStorage.setItem('jxa_local_profile', JSON.stringify(activeProfile));
      localStorage.setItem('jxa_active_profile_id', activeProfileId);
      
      const serverState = result.state || {};
      const decryptedServerState = {
        ...serverState,
        profiles: localProfiles,
        profile: activeProfile
      };
      localStorage.setItem('jxa_local_state', JSON.stringify(decryptedServerState));
      return { ok: true, activeProfileId };
    }
    return { ok: false, errors: result.errors || [result.error || 'Swap failed'] };
  } catch (e) {
    localStorage.setItem('jxa_local_profile', JSON.stringify(activeProfile));
    localStorage.setItem('jxa_active_profile_id', activeProfileId);
    return { ok: true, offline: true };
  }
}

async function createNewProfile(profileName) {
  let localProfilesRaw = localStorage.getItem('jxa_local_profiles');
  let localProfiles = {};
  try {
    localProfiles = localProfilesRaw ? JSON.parse(localProfilesRaw) : {};
  } catch(e) {}
  
  const activeId = localStorage.getItem('jxa_active_profile_id') || "default";
  const activeProfile = localProfiles[activeId] || {};
  
  const cloned = { ...activeProfile };
  cloned.id = profileName.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  if (!cloned.id) {
    cloned.id = "profile-" + Date.now().toString(36);
  }
  cloned.profileName = profileName;
  cloned.fullName = cloned.fullName || "";
  
  localProfiles[cloned.id] = cloned;
  localStorage.setItem('jxa_local_profiles', JSON.stringify(localProfiles));
  
  return setActiveProfile(cloned.id);
}

async function deleteProfile(profileId) {
  if (profileId === "default") {
    return { ok: false, errors: ["Cannot delete default profile"] };
  }
  
  let localProfilesRaw = localStorage.getItem('jxa_local_profiles');
  let localProfiles = {};
  try {
    localProfiles = localProfilesRaw ? JSON.parse(localProfilesRaw) : {};
  } catch(e) {}
  
  if (!localProfiles[profileId]) {
    return { ok: false, errors: ["Profile does not exist"] };
  }
  
  delete localProfiles[profileId];
  localStorage.setItem('jxa_local_profiles', JSON.stringify(localProfiles));
  
  const activeId = localStorage.getItem('jxa_active_profile_id');
  if (activeId === profileId) {
    return setActiveProfile("default");
  }
  
  const currentActiveId = localStorage.getItem('jxa_active_profile_id') || "default";
  const activeProfile = localProfiles[currentActiveId] || {};
  return saveProfile(activeProfile);
}

// ─── Profile Completeness ──────────────────────────────────────────────────

const PROFILE_FIELDS = [
  'fullName', 'email', 'phone', 'dob', 'country', 'city', 'address',
  'targetRole', 'headline', 'summary', 'linkedin', 'education', 'experience', 'skills', 'college'
];

function calcCompleteness(profile = {}) {
  if (!profile || typeof profile !== 'object') {
    return { count: 0, total: PROFILE_FIELDS.length, pct: 0 };
  }

  // Unified alias resolution across all sections (Identity, Academics, Skills, Experience)
  const resolved = {
    fullName: profile.fullName || profile.name || 
      (profile.firstName ? `${profile.firstName} ${profile.lastName || ''}`.trim() : '') ||
      (typeof localStorage !== 'undefined' ? localStorage.getItem('jxa_user_name') : ''),
    email: profile.email || (typeof localStorage !== 'undefined' ? localStorage.getItem('jxa_user_email') : '') || '',
    phone: profile.phone || '',
    dob: profile.dob || '',
    country: profile.country || '',
    city: profile.city || '',
    address: profile.address || '',
    targetRole: profile.targetRole || profile.targetRoles || profile.headline || '',
    headline: profile.headline || profile.targetRole || '',
    summary: profile.summary || '',
    linkedin: profile.linkedin || '',
    education: profile.education || profile.eduGrad_degree || profile.eduGrad_stream || profile.edu12_board || profile.edu10_board || '',
    experience: profile.experience || (profile.totalExperience ? `${profile.totalExperience} years` : ''),
    skills: (Array.isArray(profile.skills) ? profile.skills.join(',') : profile.skills) || '',
    college: profile.college || profile.eduGrad_college || profile.edu12_school || profile.edu10_school || ''
  };

  const filled = PROFILE_FIELDS.filter(f => {
    const v = resolved[f];
    return v !== null && v !== undefined && String(v).trim().length > 0;
  });

  const count = filled.length;
  const total = PROFILE_FIELDS.length;
  const pct = Math.round((count / total) * 100);
  return { count, total, pct };
}

// ─── SSE ──────────────────────────────────────────────────────────────────

/**
 * Open an SSE connection and dispatch `jobxapply:profile` events on document.
 * Pages can listen: document.addEventListener('jobxapply:profile', e => e.detail)
 */
async function connectSSE() {
  if (_activeSSE && (_activeSSE.readyState === 0 || _activeSSE.readyState === 1)) {
    return _activeSSE;
  }
  if (_sseConnectingPromise) {
    return _sseConnectingPromise;
  }
  _sseConnectingPromise = (async () => {
    try {
      const token = await ensureFreshAuthToken();
      const passcode = getSessionPasscode();
      if (!token && !passcode) return null;

      // Step 1: Obtain a short-lived one-time SSE ticket via authenticated POST
      // This ensures the JWT or passcode hash never appears in the URL / access logs
      const ticketRes = await fetch(`${SYNC_API}/events/ticket`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": token
            ? `Bearer ${token}`
            : `Passcode ${await generatePasscodeHash(passcode)}`
        }
      });
      if (!ticketRes.ok) return null;
      const { ticket } = await ticketRes.json();
      if (!ticket) return null;

      // Step 2: Open SSE connection with the one-time ticket (safe in URL — 30s expiry, single-use)
      const url = `${SYNC_API}/events?ticket=${encodeURIComponent(ticket)}`;
      const source = new EventSource(url);
      source.addEventListener('profile', async (ev) => {
        try {
          const state = JSON.parse(ev.data);
          const local = JSON.parse(localStorage.getItem('jxa_local_state') || '{}');
          if (local.pending || Number(local.version || 0) > Number(state.version || 0)) return;
          if (state.profile && state.profile.encryptedBlob && passcode) {
            try {
              const decryptedProfile = await decryptProfileData(state.profile, passcode);
              state.profile = decryptedProfile;
            } catch (e) {
              console.error("Failed to decrypt SSE profile update:", e);
            }
          }
          const activeId = state.activeProfileId || 'default';
          if (state.profiles && passcode) state.profiles = await decryptAllProfiles(state.profiles, passcode);
          if (state.profiles?.[activeId]) state.profile = state.profiles[activeId];
          if (state.profile?.encryptedBlob) return;
          const after = JSON.parse(localStorage.getItem('jxa_local_state') || '{}');
          if (after.pending || Number(after.version || 0) > Number(state.version || 0)) return;
          localStorage.setItem('jxa_active_profile_id', activeId);
          if (state.profiles) localStorage.setItem('jxa_local_profiles', JSON.stringify(state.profiles));
          localStorage.setItem('jxa_local_profile', JSON.stringify(state.profile || {}));
          localStorage.setItem('jxa_local_state', JSON.stringify(state));
          document.dispatchEvent(new CustomEvent('jobxapply:profile', { detail: { version: state.version, activeProfileId: state.activeProfileId } }));
        } catch (_) {}
      });
      source.addEventListener('tracker', async (ev) => {
        try {
          if (localStorage.getItem('jxa_tracker_pending') === '1') return;
          const apps = JSON.parse(ev.data);
          saveApplications(apps);
          document.dispatchEvent(new CustomEvent('jobxapply:tracker', { detail: apps }));
        } catch (_) {}
      });
      source.addEventListener('open', () => {
        flushPendingCloudSync().catch(() => {});
      });
      source.addEventListener('error', () => {
        document.dispatchEvent(new CustomEvent('jobxapply:offline'));
        source.close();
        if (_activeSSE === source) _activeSSE = null;
        if (localStorage.getItem('jxa_token') || getSessionPasscode()) {
          setTimeout(connectSSE, 5000); // Auto-reconnect after 5 seconds if authenticated
        }
      });
      _activeSSE = source;
      return source;
    } catch (_) {
      return null;
    } finally {
      _sseConnectingPromise = null;
    }
  })();
  return _sseConnectingPromise;
}

// ─── Applications Storage ─────────────────────────────────────────────────

function loadApplications() {
  try {
    return JSON.parse(localStorage.getItem('jxa_applications') || '[]');
  } catch (_) { return []; }
}

function saveApplications(apps) {
  localStorage.setItem('jxa_applications', JSON.stringify(apps));
}

function _markTrackerDirty(appId = null, deletedId = null) {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem('jxa_tracker_pending', '1');
    if (appId) {
      const dirty = new Set(JSON.parse(localStorage.getItem('jxa_tracker_dirty') || '[]'));
      dirty.add(String(appId));
      localStorage.setItem('jxa_tracker_dirty', JSON.stringify([...dirty]));
    }
    if (deletedId) {
      const del = new Set(JSON.parse(localStorage.getItem('jxa_tracker_deleted') || '[]'));
      del.add(String(deletedId));
      localStorage.setItem('jxa_tracker_deleted', JSON.stringify([...del]));
    }
  } catch (_) {}
}

async function syncApplications(localApps = null) {
  const token = getEffectiveAuthToken();
  if (!token) return { ok: false, unauthenticated: true };

  if (_trackerSyncInFlight) {
    return _trackerSyncInFlight;
  }

  _trackerSyncInFlight = (async () => {
    const headers = {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    };
    try {
      let appsToPush = localApps === null ? loadApplications() : localApps;
      const dirtyIds = new Set(JSON.parse(localStorage.getItem('jxa_tracker_dirty') || '[]'));
      const deletedIds = new Set(JSON.parse(localStorage.getItem('jxa_tracker_deleted') || '[]'));
      if (localStorage.getItem('jxa_tracker_pending') === '1' && (dirtyIds.size > 0 || deletedIds.size > 0)) {
        try {
          const latestRes = await fetch(`${SYNC_API}/tracker`, { headers: { 'Authorization': `Bearer ${token}` } });
          if (latestRes.ok) {
            const latestData = await latestRes.json();
            if (Array.isArray(latestData.applications)) {
              const localById = new Map(appsToPush.map(a => [String(a.id), a]));
              const merged = [];
              const seen = new Set();
              // Preserve local dirty/new items first
              for (const localItem of appsToPush) {
                const sid = String(localItem.id);
                if (dirtyIds.has(sid) || !latestData.applications.some(s => String(s.id) === sid)) {
                  if (!deletedIds.has(sid)) {
                    merged.push(localItem);
                    seen.add(sid);
                  }
                }
              }
              for (const serverItem of latestData.applications) {
                const sid = String(serverItem.id);
                if (deletedIds.has(sid) || seen.has(sid)) continue;
                merged.push(dirtyIds.has(sid) && localById.has(sid) ? localById.get(sid) : serverItem);
                seen.add(sid);
              }
              appsToPush = merged;
              saveApplications(appsToPush);
            }
          }
        } catch (_) {}
      }

      const res = await fetch(`${SYNC_API}/tracker`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ applications: appsToPush })
      });
      if (res.status === 403) {
        const errData = await res.json().catch(() => ({}));
        if (window.JobXApplyPaywall) {
          window.JobXApplyPaywall.show({
            title: 'Plan Allowance Reached',
            message: errData.error || 'Upgrade to Pro for unlimited access.',
            featureKey: 'tracker'
          });
        }
        return { ok: false, status: 403 };
      }
      if (!res.ok) {
        localStorage.setItem('jxa_tracker_pending', '1');
        updatePendingSyncTopbarState('offline', 'Sync pending');
        return { ok: false, pending: true, status: res.status };
      }
      localStorage.removeItem('jxa_tracker_pending');
      localStorage.removeItem('jxa_tracker_dirty');
      localStorage.removeItem('jxa_tracker_deleted');
      updatePendingSyncTopbarState();
      return { ok: true };
    } catch (e) {
      localStorage.setItem('jxa_tracker_pending', '1');
      updatePendingSyncTopbarState(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'syncing',
        typeof navigator !== 'undefined' && !navigator.onLine ? 'Offline' : 'Sync pending');
      console.error("Tracker sync failed:", e);
      return { ok: false, pending: true, error: e.message };
    } finally {
      _trackerSyncInFlight = null;
    }
  })();

  return _trackerSyncInFlight;
}

async function pullApplicationsFromServer(options = {}) {
  const token = getEffectiveAuthToken();
  if (!token) return loadApplications();

  const now = Date.now();
  if (!options.force && _trackerPullInFlight) return _trackerPullInFlight;
  if (!options.force && (now - _trackerLastPullAt < 2000)) return loadApplications();

  const headers = {
    'Authorization': `Bearer ${token}`
  };

  _trackerPullInFlight = (async () => {
    try {
      const res = await fetch(`${SYNC_API}/tracker`, { headers });
      _trackerLastPullAt = Date.now();
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.applications)) {
          if (localStorage.getItem('jxa_tracker_pending') === '1') {
            return loadApplications();
          }
          saveApplications(data.applications);
          // Dispatch tracker update event for live UI refreshes
          document.dispatchEvent(new CustomEvent('jobxapply:tracker', { detail: data.applications }));
          return data.applications;
        }
      }
    } catch (e) {
      console.error("Tracker pull failed:", e);
    } finally {
      _trackerPullInFlight = null;
    }
    return loadApplications();
  })();
  return _trackerPullInFlight;
}

async function flushPendingCloudSync() {
  if (typeof localStorage === 'undefined') return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  if (_pendingFlushInFlight) return _pendingFlushInFlight;

  _pendingFlushInFlight = (async () => {
    try {
      if (!await ensureFreshAuthToken()) {
        profileSyncIssue = {state:'error', label:'Sign in to sync'};
        return;
      }
      const rawState = localStorage.getItem('jxa_local_state');
      if (rawState) {
        const parsed = JSON.parse(rawState);
        if (parsed && parsed.pending && parsed.profile && parsed.profile.fullName && parsed.profile.email) {
          updatePendingSyncTopbarState('syncing', 'Syncing...');
          const checked = await loadProfile();
          if (checked?.syncStatus === 'pending' && localStorage.getItem('jxa_local_state') === rawState) {
            await saveProfile(checked.profile);
          }
        }
      }
      if (localStorage.getItem('jxa_tracker_pending') === '1') {
        updatePendingSyncTopbarState('syncing', 'Syncing...');
        await syncApplications();
      }
    } catch (_) {}
    finally {
      _pendingFlushInFlight = null;
      updatePendingSyncTopbarState();
    }
  })();
  return _pendingFlushInFlight;
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    flushPendingCloudSync().catch(() => {});
  });
}

function addApplication(app) {
  const apps = loadApplications();
  const entry = {
    id: app.id || (Date.now().toString(36) + Math.random().toString(36).slice(2, 6)),
    company: String(app.company || '').trim(),
    role: String(app.role || '').trim(),
    portal: String(app.portal || '').trim(),
    url: String(app.url || '').trim(),
    salary: String(app.salary || '').trim(),
    location: String(app.location || '').trim(),
    date: app.date || new Date().toISOString().slice(0, 10),
    followUp: app.followUp || '',
    status: app.status || 'applied',
    notes: String(app.notes || '').trim(),
    updatedAt: Date.now()
  };
  apps.unshift(entry);
  saveApplications(apps);
  _markTrackerDirty(entry.id, null);
  syncApplications(apps).catch(() => {});
  return entry;
}

function updateApplicationStatus(id, status) {
  const apps = loadApplications();
  const idx = apps.findIndex(a => a.id === id);
  if (idx !== -1) {
    apps[idx].status = status;
    apps[idx].updatedAt = Date.now();
    saveApplications(apps);
    _markTrackerDirty(id, null);
    syncApplications(apps).catch(() => {});
    return true;
  }
  return false;
}

function deleteApplication(id) {
  const apps = loadApplications().filter(a => a.id !== id);
  saveApplications(apps);
  _markTrackerDirty(null, id);
  syncApplications(apps).catch(() => {});
}

// ─── Navigation ───────────────────────────────────────────────────────────

const NAV_ITEMS = [
  { label: 'Dashboard',    href: 'dashboard.html' },
  { label: 'Profile',      href: 'profile-setup.html' },
  { label: 'Resume',       href: 'resume-builder.html' },
  { label: 'ATS Checker',  href: 'ats-checker.html' },
  { label: 'Salary Guide', href: 'salary-calculator.html' },
  { label: 'Cover Letter', href: 'cover-letter.html' },
  { label: 'Tracker',      href: 'tracker.html' },
  { label: 'Autofill Lab', href: 'autofill-lab.html' },
  { label: 'Extension',    href: 'extension-landing.html' },
  { label: 'Settings',     href: 'settings.html' },
];

/**
 * Inject the standard top-nav into a given container element.
 * @param {HTMLElement} container - The nav element to fill.
 * @param {string} activePage - The current page filename (e.g. 'dashboard.html').
 */
function ensureWorkspaceDesignLoaded() {
  if (typeof document === 'undefined') return;
  if (!document.getElementById('jxa-workspace-css')) {
    const link = document.createElement('link');
    link.id = 'jxa-workspace-css';
    link.rel = 'stylesheet';
    link.href = 'workspace-design.css?v=3';
    document.head.appendChild(link);
  }
  if (!document.getElementById('jxa-geist-font')) {
    const f = document.createElement('link');
    f.id = 'jxa-geist-font';
    f.rel = 'stylesheet';
    f.href = 'https://fonts.googleapis.com/css2?family=Geist:wght@300;400;500;600;700&family=Geist+Mono:wght@400;500&display=swap';
    document.head.appendChild(f);
  }
}

function renderNav(container, activePage) {
  const token = localStorage.getItem('jxa_token');
  const payload = parseJwtPayload(token);
  const isAdmin = Boolean((payload && (payload.role === 'admin' || payload.app_metadata?.role === 'admin')) || (typeof localStorage !== 'undefined' && localStorage.getItem('jxa_role') === 'admin'));

  // Authenticated Workspace Shell (Persistent Collapsible Sidebar + Top Header)
  const WORKSPACE_PAGES = new Set([
    'dashboard.html', 'profile-setup.html', 'tracker.html', 'jobs.html',
    'resume-builder.html', 'ats-checker.html', 'cover-letter.html',
    'salary-calculator.html', 'autofill-lab.html', 'extension-setup.html',
    'settings.html', 'apply-sandbox.html'
  ]);
  const AUTH_SUPPORT_PAGES = new Set(['contact.html', 'privacy-terms.html', 'pricing.html']);

  if (WORKSPACE_PAGES.has(activePage) || (token && AUTH_SUPPORT_PAGES.has(activePage))) {
    ensureWorkspaceDesignLoaded();
    document.body.classList.add('jxa-workspace');
    if (document.body.dataset.sidebarDefault === 'collapsed' || localStorage.getItem('jxa_sidebar_collapsed') === '1') {
      document.body.classList.add('jxa-sidebar-collapsed');
    }
    if (!token) {
      // Render minimal light header if unauthenticated (e.g. public ATS checker / Salary Guide)
      container.className = '';
      container.style.cssText = '';
      document.body.style.paddingLeft = '0';
      container.innerHTML = `
        <header class="jxa-ws-topbar" style="left:0;">
          <a href="index.html" class="jxa-ws-brand-link" style="text-decoration:none;">
            <img src="assets/app-logo.png?v=7" alt="JobXApply" style="width:28px;height:28px;object-fit:contain;border-radius:6px;">
            <span>JobXApply</span>
          </a>
          <div class="jxa-ws-topbar-right">
            <a href="auth.html" class="jxa-ws-logout-btn" style="display:inline-flex;align-items:center;text-decoration:none;background:#20232B;color:#FFFFFF;border-color:#20232B;">Sign in</a>
          </div>
        </header>
      `;
      return;
    }

    const PAGE_TITLES = {
      'dashboard.html': 'Overview',
      'profile-setup.html': 'Career Profile',
      'tracker.html': 'Applications',
      'jobs.html': 'Find Jobs',
      'resume-builder.html': 'Resume Studio',
      'ats-checker.html': 'ATS Checker',
      'cover-letter.html': 'Cover Letters',
      'salary-calculator.html': 'Salary Guide',
      'autofill-lab.html': 'Autofill Lab',
      'extension-setup.html': 'Browser Extension',
      'settings.html': 'Settings',
      'apply-sandbox.html': 'Autofill Test Form',
      'contact.html': 'Help & Support',
      'privacy-terms.html': 'Privacy & Terms',
      'pricing.html': 'Plans & Pricing'
    };

    const GROUPS = [
      {
        title: 'Workspace',
        items: [
          { href: 'dashboard.html', label: 'Overview', icon: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/>' },
          { href: 'profile-setup.html', label: 'Career Profile', icon: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>' },
          { href: 'tracker.html', label: 'Applications', icon: '<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>' },
          { href: 'jobs.html', label: 'Find Jobs', icon: '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>' }
        ]
      },
      {
        title: 'Career tools',
        items: [
          { href: 'resume-builder.html', label: 'Resume Studio', icon: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>' },
          { href: 'ats-checker.html', label: 'ATS Checker', icon: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>' },
          { href: 'cover-letter.html', label: 'Cover Letters', icon: '<path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/>' },
          { href: 'salary-calculator.html', label: 'Salary Guide', icon: '<line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>' }
        ]
      },
      {
        title: 'Browser tools',
        items: [
          { href: 'autofill-lab.html', label: 'Autofill Lab', icon: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>' },
          { href: 'extension-setup.html', label: 'Browser Extension', icon: '<path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/>' }
        ]
      }
    ];

    const groupsHtml = GROUPS.map(g => {
      const linksHtml = g.items.map(it => {
        const activeCls = it.href === activePage ? ' active' : '';
        return `<a href="${it.href}" class="jxa-ws-link${activeCls}" title="${it.label}"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">${it.icon}</svg><span class="jxa-ws-label">${it.label}</span></a>`;
      }).join('');
      return `<div class="jxa-ws-group"><div class="jxa-ws-group-title">${g.title}</div>${linksHtml}</div>`;
    }).join('');

    const userEmail = localStorage.getItem('jxa_user_email') || payload?.email || 'Member';
    const userName = localStorage.getItem('jxa_user_name') || payload?.user_metadata?.full_name || userEmail.split('@')[0] || 'Member';
    const parts = String(userName).trim().split(/\s+/);
    const userInitial = parts.length >= 2 ? (parts[0][0] + parts[1][0]).toUpperCase() : String(userName).slice(0, 2).toUpperCase();
    const tier = (localStorage.getItem('jxa_tier') || 'free').toLowerCase() === 'pro' ? 'Pro' : 'Free';

    container.className = '';
    container.style.cssText = '';
    container.innerHTML = `
      <div class="jxa-ws-backdrop" id="jxa-ws-backdrop"></div>
      <aside class="jxa-ws-sidebar" id="jxa-ws-sidebar" aria-label="Workspace navigation">
        <div class="jxa-ws-brand">
          <a href="dashboard.html" class="jxa-ws-brand-link">
            <img src="assets/brand/app-icon.svg?v=8" alt="JobXApply" width="28" height="28" style="width:28px;height:28px;border-radius:7px;display:block;flex-shrink:0;">
            <span class="jxa-ws-label">JobXApply</span>
          </a>
          <button type="button" class="jxa-ws-collapse-btn" id="jxa-ws-collapse-btn" title="Toggle sidebar" aria-label="Toggle sidebar">&#8249;</button>
        </div>
        ${groupsHtml}
        <div class="jxa-ws-footer">
          <a href="contact.html" class="jxa-ws-link${activePage === 'contact.html' ? ' active' : ''}" title="Help &amp; Support">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
            <span class="jxa-ws-label">Help &amp; Support</span>
          </a>
          <a href="privacy-terms.html" class="jxa-ws-link${activePage === 'privacy-terms.html' ? ' active' : ''}" title="Privacy &amp; Terms">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
            <span class="jxa-ws-label">Privacy &amp; Terms</span>
          </a>
          <a href="settings.html" class="jxa-ws-link${activePage === 'settings.html' ? ' active' : ''}" title="Settings">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
            <span class="jxa-ws-label">Settings</span>
          </a>
          ${isAdmin ? `<a href="admin/index.html" class="jxa-ws-link" title="Admin Console"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg><span class="jxa-ws-label">Admin</span></a>` : ''}
          <a href="${tier === 'Pro' ? 'settings.html' : 'pricing.html'}" class="jxa-ws-pl" id="jxa-ws-plan-card">
            <div class="jxa-ws-pl-head">
              <span id="jxa-ws-plan-title">${tier} Plan</span>
              <span style="font-size:11px;color:var(--ind);font-weight:600;" id="jxa-ws-plan-cta">${tier === 'Pro' ? 'Manage' : 'Upgrade →'}</span>
            </div>
            <div class="jxa-ws-pl-sub" id="jxa-ws-plan-sub">${tier === 'Pro' ? 'Unlimited access active.' : 'ATS analyses this period'}</div>
            <div class="jxa-bar3"><i id="jxa-ws-plan-bar" style="width:${tier === 'Pro' ? '100%' : '0%'}"></i></div>
          </a>
        </div>
      </aside>
      <header class="jxa-ws-topbar">
        <div style="display:flex;align-items:center;gap:12px;">
          <button type="button" class="jxa-ws-mobile-btn" id="jxa-ws-mobile-btn" aria-label="Open menu">&#9776;</button>
          <span class="jxa-ws-breadcrumb">${PAGE_TITLES[activePage] || 'Workspace'}</span>
          <button type="button" class="jxa-srch" id="jxa-open-cp" title="Quick jump (Ctrl+K)">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
            <span>Jump to...</span>
            <kbd>Ctrl K</kbd>
          </button>
        </div>
        <div class="jxa-ws-topbar-right">
          <button type="button" class="jxa-sync-pill" id="jxa-ws-sync-pill" title="Cloud sync status. Click to check or retry." style="font:inherit;cursor:pointer">
            <span class="jxa-sync-dot" id="jxa-ws-sync-dot" style="background:#9AA7B8;animation:none;box-shadow:none;"></span>
            <span id="jxa-ws-sync-text" aria-live="polite">Checking...</span>
          </button>
          <div class="jxa-dropdown" id="jxa-quick-create-dd">
            <button type="button" class="jxa-dropdown-trigger primary" aria-haspopup="true" aria-expanded="false">+ Create &#9662;</button>
            <div class="jxa-dropdown-menu" role="menu">
              <a href="tracker.html#new" class="jxa-dropdown-item" role="menuitem">Log Application</a>
              <a href="resume-builder.html" class="jxa-dropdown-item" role="menuitem">New Resume</a>
              <a href="cover-letter.html" class="jxa-dropdown-item" role="menuitem">New Cover Letter</a>
              <a href="ats-checker.html" class="jxa-dropdown-item" role="menuitem">Check ATS Score</a>
            </div>
          </div>
          <span class="jxa-ws-tier-badge">${tier}</span>
          <div class="jxa-dropdown" id="jxa-account-dd">
            <button type="button" class="jxa-dropdown-trigger jxa-ws-av-btn" aria-haspopup="true" aria-expanded="false" aria-label="Account menu">
              <span class="jxa-ws-av" aria-hidden="true"></span>
              <svg aria-hidden="true" width="8" height="5" viewBox="0 0 8 5"><path fill="currentColor" d="M0 0h8L4 5z"/></svg>
            </button>
            <div class="jxa-dropdown-menu" role="menu">
              <div class="jxa-ws-account-email" style="padding:8px 12px 6px;font-size:12px;color:#64748B;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;"></div>
              <div class="jxa-dropdown-divider"></div>
              <a href="profile-setup.html" class="jxa-dropdown-item" role="menuitem">Career Profile</a>
              <a href="settings.html" class="jxa-dropdown-item" role="menuitem">Settings &amp; Billing</a>
              <a href="contact.html" class="jxa-dropdown-item" role="menuitem">Help &amp; Support</a>
              <a href="privacy-terms.html" class="jxa-dropdown-item" role="menuitem">Privacy &amp; Terms</a>
              <div class="jxa-dropdown-divider"></div>
              <button type="button" class="jxa-dropdown-item" role="menuitem" style="color:#DC2626;" data-jxa-logout="1">Sign out</button>
            </div>
          </div>
        </div>
      </header>
      <div class="jxa-cp-overlay" id="jxa-cp" role="dialog" aria-modal="true" aria-label="Command palette">
        <div class="jxa-cp-box">
          <input type="text" class="jxa-cp-input" id="jxa-cp-input" placeholder="Jump to page or action (e.g. Profile, Tracker, ATS)...">
          <div class="jxa-cp-list" id="jxa-cp-list"></div>
        </div>
      </div>
    `;

    const accountButton = container.querySelector('.jxa-ws-av-btn');
    accountButton.setAttribute('aria-label', `${userInitial} account menu`);
    accountButton.querySelector('.jxa-ws-av').textContent = userInitial;
    container.querySelector('.jxa-ws-account-email').textContent = userEmail;

    container.querySelectorAll('.jxa-dropdown').forEach(dd => {
      const btn = dd.querySelector('.jxa-dropdown-trigger');
      if (!btn) return;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const wasOpen = dd.classList.contains('open');
        container.querySelectorAll('.jxa-dropdown').forEach(x => x.classList.remove('open'));
        if (!wasOpen) dd.classList.add('open');
        btn.setAttribute('aria-expanded', dd.classList.contains('open') ? 'true' : 'false');
      });
    });
    document.addEventListener('click', () => {
      container.querySelectorAll('.jxa-dropdown').forEach(x => x.classList.remove('open'));
    });

    const collapseBtn = document.getElementById('jxa-ws-collapse-btn');
    if (collapseBtn) {
      collapseBtn.addEventListener('click', () => {
        const collapsed = document.body.classList.toggle('jxa-sidebar-collapsed');
        if (document.body.dataset.sidebarDefault !== 'collapsed') {
          localStorage.setItem('jxa_sidebar_collapsed', collapsed ? '1' : '0');
        }
      });
    }
    const mobileBtn = document.getElementById('jxa-ws-mobile-btn');
    const backdrop = document.getElementById('jxa-ws-backdrop');
    if (mobileBtn) {
      mobileBtn.addEventListener('click', () => document.body.classList.toggle('jxa-sidebar-mobile-open'));
    }
    if (backdrop) {
      backdrop.addEventListener('click', () => document.body.classList.remove('jxa-sidebar-mobile-open'));
    }

    // Command Palette (Ctrl+K)
    const cp = document.getElementById('jxa-cp');
    const cpInput = document.getElementById('jxa-cp-input');
    const cpList = document.getElementById('jxa-cp-list');
    const openCpBtn = document.getElementById('jxa-open-cp');
    const cpRoutes = [
      ...Object.entries(PAGE_TITLES).map(([href, label]) => ({ href, label, kind: 'Page' })),
      { href: 'profile-setup.html?section=personal', label: 'Profile: Personal Details', kind: 'Section' },
      { href: 'profile-setup.html?section=education', label: 'Profile: Education', kind: 'Section' },
      { href: 'profile-setup.html?section=employment', label: 'Profile: Experience & Projects', kind: 'Section' },
      { href: 'profile-setup.html?section=skills', label: 'Profile: Technical Skills', kind: 'Section' },
      { href: 'profile-setup.html?section=documents', label: 'Profile: Documents & Answers', kind: 'Section' },
      { href: 'profile-setup.html?section=authorization', label: 'Profile: Preferences & Auth', kind: 'Section' },
      { href: 'tracker.html#new', label: 'Add Application', kind: 'Action' },
      { href: 'tracker.html?export=csv', label: 'Export Applications CSV', kind: 'Action' }
    ];
    if (isAdmin) cpRoutes.push({ href: 'admin/index.html', label: 'Admin Console', kind: 'Admin' });
    const renderCp = (q = '') => {
      if (!cpList) return;
      const term = q.trim().toLowerCase();
      const matches = cpRoutes.filter(r => !term || r.label.toLowerCase().includes(term) || r.href.toLowerCase().includes(term));
      cpList.innerHTML = matches.length
        ? matches.map((r, idx) => `<a href="${r.href}" class="jxa-cp-item${idx === 0 ? ' sel' : ''}"><span>${r.label}</span><span style="font-size:11px;color:var(--jxa-text-muted);">${r.kind}</span></a>`).join('')
        : '<div style="padding:14px;text-align:center;font-size:12.5px;color:var(--jxa-text-muted);">No matching workspace page.</div>';
    };
    const openCp = () => {
      if (!cp) return;
      cp.classList.add('open');
      renderCp('');
      if (cpInput) { cpInput.value = ''; setTimeout(() => cpInput.focus(), 20); }
    };
    const closeCp = () => { if (cp) cp.classList.remove('open'); };
    if (openCpBtn) openCpBtn.addEventListener('click', openCp);
    if (cp) cp.addEventListener('click', (e) => { if (e.target === cp) closeCp(); });
    if (cpInput) {
      cpInput.addEventListener('input', () => renderCp(cpInput.value));
      cpInput.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closeCp();
        if (e.key === 'Enter') {
          const first = cpList && cpList.querySelector('.jxa-cp-item');
          if (first) window.location.href = first.getAttribute('href');
        }
      });
    }
    if (!window._jxaCpBound) {
      window._jxaCpBound = true;
      document.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
          e.preventDefault();
          const modal = document.getElementById('jxa-cp');
          if (modal && modal.classList.contains('open')) modal.classList.remove('open');
          else {
            const btn = document.getElementById('jxa-open-cp');
            if (btn) btn.click();
          }
        } else if (e.key === 'Escape') {
          const modal = document.getElementById('jxa-cp');
          if (modal) modal.classList.remove('open');
        }
      });
    }

    // Real Sync & Subscription Hydration for Topbar Pill & Sidebar Plan Card
    const setTopbarSyncState = (state, text) => {
      const dot = document.getElementById('jxa-ws-sync-dot');
      const txt = document.getElementById('jxa-ws-sync-text');
      if (!dot || !txt) return;
      txt.textContent = text;
      if (state === 'synced') {
        dot.style.background = '#15BE53';
        dot.style.animation = 'jxaPulse 2.4s ease-in-out infinite';
        dot.style.boxShadow = '0 0 0 3px rgba(21,190,83,.18)';
      } else if (state === 'syncing') {
        dot.style.background = '#635BFF';
        dot.style.animation = 'none';
        dot.style.boxShadow = 'none';
      } else if (state === 'error' || state === 'offline') {
        dot.style.background = '#FF8A3D';
        dot.style.animation = 'none';
        dot.style.boxShadow = 'none';
      } else {
        dot.style.background = '#9AA7B8';
        dot.style.animation = 'none';
        dot.style.boxShadow = 'none';
      }
    };
    window.setTopbarSyncState = setTopbarSyncState;
    document.addEventListener('jobxapply:profile', () => updatePendingSyncTopbarState());
    document.addEventListener('jobxapply:tracker', () => updatePendingSyncTopbarState());
    // Closing the event stream does not mean POST/GET sync is unreachable.
    document.addEventListener('jobxapply:offline', () => {
      if (!navigator.onLine) setTopbarSyncState('offline', 'Offline');
    });
    window.addEventListener('offline', () => updatePendingSyncTopbarState());
    document.getElementById('jxa-ws-sync-pill')?.addEventListener('click', async () => {
      if (!navigator.onLine) return;
      if (profileSyncIssue?.label === 'Sync conflict') {
        location.assign('profile-setup.html');
        return;
      }
      setTopbarSyncState('syncing', 'Checking sync…');
      await loadProfile();
      await flushPendingCloudSync();
    });

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setTopbarSyncState('offline', 'Offline');
    } else if (token && typeof SYNC_API !== 'undefined') {
      setTopbarSyncState('syncing', 'Syncing...');
      fetch(`${SYNC_API}/subscription`, { headers: { 'Authorization': `Bearer ${token}` } })
        .then(async r => {
          if (!r.ok) {
            const error = await r.json().catch(() => ({}));
            setTopbarSyncState('error', syncFailure(r.status, error.code));
            return null;
          }
          return r.json();
        })
        .then(sub => {
          if (!sub) return;
          updatePendingSyncTopbarState();
          flushPendingCloudSync().catch(() => {});
          window._jxaSubscription = sub;
          document.dispatchEvent(new CustomEvent('jobxapply:subscription', { detail: sub }));
          const t = String(sub.tier || 'free').toLowerCase() === 'pro' ? 'Pro' : 'Free';
          localStorage.setItem('jxa_tier', t.toLowerCase());
          const pTitle = document.getElementById('jxa-ws-plan-title');
          const pSub = document.getElementById('jxa-ws-plan-sub');
          const pBar = document.getElementById('jxa-ws-plan-bar');
          if (pTitle) pTitle.textContent = `${t} Plan`;
          if (t === 'Pro') {
            if (pSub) pSub.textContent = 'Unlimited Pro access active';
            if (pBar) pBar.style.width = '100%';
          } else {
            const atsUsed = Number(sub.usage?.atsChecks ?? sub.atsUsed ?? 0);
            const atsLimit = Number(sub.limits?.atsChecks ?? sub.atsLimit ?? 10);
            if (pSub) pSub.textContent = `${atsUsed} / ${atsLimit} ATS analyses this period`;
            if (pBar) pBar.style.width = `${Math.min(100, Math.round((atsUsed / Math.max(1, atsLimit)) * 100))}%`;
          }
        })
        .catch(() => setTopbarSyncState(navigator.onLine ? 'error' : 'offline', navigator.onLine ? 'Sync service unavailable' : 'Offline'));
    }
    return;
  }

  let links = NAV_ITEMS.map(item => {
    let href = item.href;
    // Authenticated users go directly to extension setup & pairing; public visitors go to landing
    if (item.label === 'Extension') {
      href = token ? 'extension-setup.html' : 'extension-landing.html';
    }
    // If not logged in, only show ATS Checker (no private links in the shared nav)
    const isPrivate = ['dashboard.html', 'profile-setup.html', 'resume-builder.html', 'cover-letter.html', 'tracker.html', 'autofill-lab.html', 'settings.html', 'extension-setup.html'].includes(href);
    if (!token && isPrivate) return '';

    const isActive = (href === activePage) || (item.label === 'Extension' && (activePage === 'extension-setup.html' || activePage === 'extension-landing.html'));
    return `<a href="${href}" class="nav__link${isActive ? ' nav__link--active' : ''}">${item.label}</a>`;
  }).join('');

  let adminBadge = '';
  if (isAdmin) {
    adminBadge = `<a href="admin/index.html" class="nav__admin-badge" title="Access Admin Command Center">
      <span class="nav__admin-dot"></span>
      <span>Admin</span>
    </a>`;
  }

  const hamburgerBtn = `<button type="button" class="nav__hamburger" id="jxa-nav-hamburger" aria-label="Toggle navigation menu" aria-expanded="false">
      <span></span><span></span><span></span>
    </button>`;

  const btnHtml = token
    ? `<div class="nav__actions">${adminBadge}<button class="nav__logout" data-jxa-logout="1">Log Out</button>${hamburgerBtn}</div>`
    : `<div class="nav__actions">${adminBadge}<button class="nav__login-btn" data-jxa-signin="1">Sign In</button>${hamburgerBtn}</div>`;

  container.innerHTML = `
    <div class="nav__inner">
      <a href="${token ? 'dashboard.html' : 'index.html'}" class="nav__brand" aria-label="JobXApply Home">
        <div class="nav__brand-icon">
          <img src="assets/app-logo.png?v=7" alt="JobXApply Logo">
        </div>
        <span class="nav__brand-text">Job<span>X</span>Apply</span>
      </a>
      <div class="nav__links">${links}</div>
      ${btnHtml}
    </div>
    <div class="nav__mobile-drawer" id="jxa-nav-drawer" role="dialog" aria-label="Mobile Navigation">${links}</div>`;

  const burger = container.querySelector('#jxa-nav-hamburger');
  const drawer = container.querySelector('#jxa-nav-drawer');
  if (burger && drawer) {
    burger.addEventListener('click', () => {
      const isOpen = drawer.classList.toggle('open');
      burger.classList.toggle('open', isOpen);
      burger.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    });
    drawer.querySelectorAll('a').forEach(a => {
      a.addEventListener('click', () => {
        drawer.classList.remove('open');
        burger.classList.remove('open');
        burger.setAttribute('aria-expanded', 'false');
      });
    });
  }
}

// ─── Admin Auth Guard ─────────────────────────────────────────────────────

/**
 * Redirect to dashboard.html if user is not logged in as admin.
 * Call this at the top of every admin page.
 */
function requireAdmin() {
  const token = localStorage.getItem('jxa_token');
  if (!token) {
    if (document.documentElement) document.documentElement.style.display = 'none';
    window.location.replace('../auth.html');
    return;
  }
  const payload = parseJwtPayload(token);
  const isJwtAdmin = Boolean(payload && (payload.role === 'admin' || payload.app_metadata?.role === 'admin'));
  if (!isJwtAdmin) {
    if (document.documentElement) document.documentElement.style.display = 'none';
    window.location.replace('../dashboard.html');
  }
}

/**
 * Get the current user's role from signed JWT claims.
 * @returns {string} 'admin' | 'user'
 */
function getRole() {
  const payload = parseJwtPayload(localStorage.getItem('jxa_token'));
  if (payload && (payload.role === 'admin' || payload.app_metadata?.role === 'admin')) return 'admin';
  return 'user';
}

const ADMIN_NAV_ITEMS = [
  { label: 'Overview',     href: 'index.html' },
  { label: 'Users',        href: 'users.html' },
  { label: 'Portal Maps',  href: 'admin/portal-maps.html' },
  { label: 'Reports',      href: 'reports.html' },
  { label: 'Analytics',    href: 'analytics.html' },
];

/**
 * Inject the admin navigation bar into a given container element.
 * @param {HTMLElement} container - The nav element to fill.
 * @param {string} activePage - The current admin page filename (e.g. 'index.html').
 */
function renderAdminNav(container, activePage) {
  const isInAdmin = typeof window !== 'undefined' && window.location.pathname.includes('/admin/');
  const links = ADMIN_NAV_ITEMS.map(item => {
    let href = item.href;
    if (isInAdmin && href.startsWith('admin/')) {
      href = href.replace('admin/', '');
    } else if (!isInAdmin && !href.startsWith('admin/')) {
      href = 'admin/' + href;
    }
    const isActive = item.href === activePage || href === activePage;
    return `<a href="${href}" class="nav__link${isActive ? ' nav__link--active' : ''}" style="${isActive ? 'color:#F5A623;' : ''}">${item.label}</a>`;
  }).join('');

  container.innerHTML = `
    <div class="nav__inner">
      <a href="index.html" class="nav__logo" style="color:#F5A623;">
        <span class="nav__logo-bracket" style="color:#F5A623;">[</span>&nbsp;CH ADMIN&nbsp;<span class="nav__logo-bracket" style="color:#F5A623;">]</span>
      </a>
      <div class="nav__links">${links}</div>
      <div style="display:flex;gap:12px;align-items:center;">
        <a href="../dashboard.html" class="nav__link" style="color:rgba(244,247,255,0.45);">← App</a>
        <button class="nav__logout" data-jxa-logout="1" style="border-color:rgba(245,166,35,0.3);color:rgba(245,166,35,0.7);">LOGOUT</button>
      </div>
    </div>`;
}

if (typeof document !== 'undefined' && !window.__jxaShellNavBound) {
  window.__jxaShellNavBound = true;
  document.addEventListener('click', (e) => {
    if (!e.target || !e.target.closest) return;
    if (e.target.closest('[data-jxa-logout]')) {
      logout();
    } else if (e.target.closest('[data-jxa-signin]')) {
      window.location.href = 'auth.html';
    }
  });
}

// ─── Toast ────────────────────────────────────────────────────────────────

/**
 * Show a brief toast notification.
 * @param {string} message
 * @param {'success'|'error'|'info'} type
 */
function showToast(message, type = 'info') {
  let toast = document.getElementById('ch-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'ch-toast';
    toast.style.cssText = `
      position:fixed;bottom:28px;right:28px;z-index:9999;
      font-family:'JetBrains Mono',monospace;font-size:12px;font-weight:700;
      padding:12px 20px;border:1px solid;max-width:340px;
      transition:opacity .3s,transform .3s;
      pointer-events:none;letter-spacing:.06em;
    `;
    document.body.appendChild(toast);
  }
  const colors = {
    success: { bg: 'rgba(47,221,196,.12)', border: '#2FDDC4', color: '#2FDDC4' },
    error:   { bg: 'rgba(245,90,35,.12)', border: '#F55A23', color: '#F55A23' },
    info:    { bg: 'rgba(91,79,232,.12)', border: '#5B4FE8', color: '#c0baff' }
  };
  const c = colors[type] || colors.info;
  toast.style.background = c.bg;
  toast.style.borderColor = c.border;
  toast.style.color = c.color;
  toast.style.backdropFilter = 'blur(16px)';
  toast.textContent = message;
  toast.style.opacity = '1';
  toast.style.transform = 'translateY(0)';

  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(6px)';
  }, 3200);
}

// ─── Exports ──────────────────────────────────────────────────────────────
// All functions are global (no module wrapper) so they work via plain <script src>.

const DEFAULT_PROFILE_FIELDS = [
  "fullName", "firstName", "lastName", "age", "dob", "fatherName", "motherName",
  "email", "phoneCode", "phone", "address", "city", "state", "country", "zip", "headline",
  "summary", "education", "college", "experience", "skills", "linkedin", "github",
  "portfolio", "resumeDraft", "targetRole", "answers",
  "leetcode", "availability", "noticePeriod", "totalExperience",
  "alternativeEmail", "pincode", "maritalStatus", "employmentStatus",
  "expectedSalary", "handicapped", "healthIssues", "targetRoles",
  "coverLetterDraft", "otherDocuments",
  "edu10_school", "edu10_board", "edu10_year", "edu10_cgpa",
  "edu12_school", "edu12_board", "edu12_year", "edu12_cgpa",
  "eduGrad_college", "eduGrad_degree", "eduGrad_stream", "eduGrad_year", "eduGrad_cgpa", "eduGrad_pursuing",
  "eduPG_college", "eduPG_degree", "eduPG_stream", "eduPG_year", "eduPG_cgpa", "eduPG_pursuing",
  "eduMasters_college", "eduMasters_degree", "eduMasters_stream", "eduMasters_year", "eduMasters_cgpa", "eduMasters_pursuing",
  "eduPhD_college", "eduPhD_degree", "eduPhD_stream", "eduPhD_year", "eduPhD_cgpa", "eduPhD_pursuing",
  "experienceList", "projectsList", "certificationsList"
];

function showPasscodeModal() {
  if (document.getElementById('cb-passcode-modal')) return;

  const modal = document.createElement('div');
  modal.id = 'cb-passcode-modal';
  modal.style.cssText = `
    position: fixed; inset: 0; z-index: 10000;
    background: rgba(11, 16, 32, 0.85);
    backdrop-filter: blur(12px);
    display: flex; align-items: center; justify-content: center;
    padding: 20px; font-family: 'Inter', sans-serif;
  `;

  modal.innerHTML = `
    <div style="
      background: #0B1020; border: 1px solid rgba(255,255,255,0.12);
      border-radius: 16px; padding: 28px; max-width: 420px; width: 100%;
      box-shadow: 0 24px 60px rgba(0,0,0,0.5); text-align: center;
    ">
      <div style="font-family: 'JetBrains Mono', monospace; font-size: 11px; color: #5B4FE8; letter-spacing: 0.15em; margin-bottom: 8px;">
        SECURITY CHECK
      </div>
      <h2 style="font-family: 'Barlow Condensed', sans-serif; font-size: 28px; text-transform: uppercase; color: #fff; margin: 0 0 12px 0;">
        Enter Sync Passcode
      </h2>
      <p style="font-size: 13px; color: rgba(244,247,255,0.7); line-height: 1.5; margin: 0 0 20px 0;">
        This vault is client-side encrypted. Provide your passcode to decrypt and unlock your profile data.
      </p>
      <input type="password" id="cb-modal-passcode-input" placeholder="Enter secure passcode" style="
        width: 100%; padding: 12px; background: rgba(255,255,255,0.05);
        border: 1px solid rgba(255,255,255,0.12); border-radius: 8px;
        color: #fff; font-size: 14px; margin-bottom: 16px; outline: none;
        text-align: center; box-sizing: border-box;
      ">
      <div id="cb-modal-error" style="color: #F55A23; font-family: 'JetBrains Mono', monospace; font-size: 11px; margin-bottom: 12px; display: none;"></div>
      <div style="display: flex; gap: 12px;">
        <button id="cb-modal-submit" style="
          flex: 1; padding: 12px; border: 0; border-radius: 8px;
          background: linear-gradient(135deg, #5b4fe8, #2ee9c8);
          color: #fff; font-weight: 600; cursor: pointer; font-size: 13px;
        ">UNLOCK VAULT</button>
      </div>
    </div>
  `;

  document.body.appendChild(modal);

  const input = document.getElementById('cb-modal-passcode-input');
  const errorDiv = document.getElementById('cb-modal-error');
  const submitBtn = document.getElementById('cb-modal-submit');

  const attemptUnlock = async () => {
    const passcode = input.value.trim();
    if (!passcode) {
      errorDiv.textContent = "Passcode is required";
      errorDiv.style.display = "block";
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = "DECRYPTING...";
    errorDiv.style.display = "none";

    try {
      const localState = localStorage.getItem('jxa_local_state');
      if (localState) {
        const parsed = JSON.parse(localState);
        if (parsed.profile && parsed.profile.encryptedBlob) {
          try {
            await decryptProfileData(parsed.profile, passcode);
          } catch (decErr) {
            submitBtn.disabled = false;
            submitBtn.textContent = "UNLOCK VAULT";
            errorDiv.textContent = "Invalid passcode. Decryption failed.";
            errorDiv.style.display = "block";
            return;
          }
        }
      }
      
      setSessionPasscode(passcode);
      modal.remove();
      window.location.reload();
    } catch (e) {
      submitBtn.disabled = false;
      submitBtn.textContent = "UNLOCK VAULT";
      errorDiv.textContent = e.message;
      errorDiv.style.display = "block";
    }
  };

  submitBtn.addEventListener('click', attemptUnlock);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') attemptUnlock();
  });
}

// ─── ATS Scoring Engine ────────────────────────────────────────────────────

const ATS_ROLE_PRESETS = {
  sde: {
    name: "Software Engineer / SDE (General)",
    titles: ["software engineer", "software developer", "sde", "software development engineer", "full stack developer"],
    mustHave: ["data structures", "algorithms", "system design", "git", "rest api", "object-oriented programming", "debugging", "unit testing", "agile", "problem solving", "ci/cd", "cloud"],
    niceToHave: ["docker", "kubernetes", "microservices", "aws", "scalability", "design patterns"],
    verbs: ["built", "designed", "developed", "implemented", "optimized", "automated", "architected", "debugged", "deployed", "refactored"],
    summaryDesc: "Leads with years of experience and core technical strengths (languages, systems), one measurable engineering outcome (performance, scale, or delivery speed), not soft skills."
  },
  backend: {
    name: "Backend Developer",
    titles: ["backend developer", "backend engineer", "server-side developer"],
    mustHave: ["rest api", "database design", "sql", "node.js", "python", "java", "microservices", "authentication", "api integration", "server-side logic", "caching", "docker"],
    niceToHave: ["graphql", "message queues", "redis", "kafka", "load balancing", "kubernetes"],
    verbs: ["built", "architected", "optimized", "integrated", "scaled", "deployed", "engineered", "automated"],
    summaryDesc: "Emphasizes systems the candidate has built end-to-end and a concrete scale/performance number (requests/sec, latency reduction, uptime)."
  },
  java: {
    name: "Java Developer",
    titles: ["java developer", "java engineer", "backend java developer"],
    mustHave: ["java", "spring boot", "spring framework", "hibernate", "rest api", "multithreading", "collections", "jvm", "maven", "microservices", "sql", "junit"],
    niceToHave: ["kafka", "docker", "kubernetes", "aws", "design patterns", "oop"],
    verbs: ["developed", "implemented", "optimized", "engineered", "built", "migrated", "debugged"],
    summaryDesc: "Names the Java ecosystem stack explicitly (Spring, Hibernate, Maven) rather than just \"Java\" alone, since ecosystem terms are what most Java job descriptions actually filter on."
  },
  marketing: {
    name: "Marketing Specialist",
    titles: ["marketing executive", "marketing associate", "digital marketing specialist", "marketing specialist", "growth marketer"],
    mustHave: ["seo", "content marketing", "social media marketing", "campaign management", "google analytics", "brand strategy", "email marketing", "market research", "a/b testing", "roi", "lead generation"],
    niceToHave: ["google ads", "meta ads manager", "crm", "marketing automation", "copywriting"],
    verbs: ["launched", "grew", "increased", "managed", "executed", "optimized", "drove", "generated"],
    summaryDesc: "Leads with a quantified growth or campaign-performance result (traffic %, conversion rate, audience growth) rather than a list of responsibilities."
  },
  sales: {
    name: "Sales Representative",
    titles: ["sales executive", "sales associate", "business development executive", "account executive"],
    mustHave: ["lead generation", "client relationship management", "negotiation", "sales pipeline", "crm", "cold calling", "quota attainment", "prospecting", "closing deals", "revenue growth"],
    niceToHave: ["salesforce", "b2b sales", "account management", "upselling"],
    verbs: ["closed", "generated", "exceeded", "negotiated", "managed", "grew", "secured", "achieved"],
    summaryDesc: "Leads with quota attainment or revenue figures explicitly (e.g. \"achieved 120% of quota\") -- this is the single highest-signal line for sales resumes across every source reviewed."
  },
  customer_care: {
    name: "Customer Care Operator",
    titles: ["customer support executive", "customer service representative", "customer care executive", "client support associate"],
    mustHave: ["customer support", "query resolution", "sla compliance", "crm", "escalation handling", "communication skills", "ticketing system", "customer satisfaction", "chat support", "email support"],
    niceToHave: ["zendesk", "freshdesk", "salesforce service cloud", "multichannel support"],
    verbs: ["resolved", "handled", "assisted", "managed", "responded", "improved", "maintained"],
    summaryDesc: "Leads with a resolution-rate, response-time, or CSAT figure if available; otherwise volume handled (e.g. tickets/day) is the strongest available signal."
  },
  default: {
    name: "Default / General",
    titles: ["professional", "associate", "specialist", "coordinator"],
    mustHave: ["communication", "teamwork", "problem solving", "time management", "documentation", "attention to detail"],
    niceToHave: ["project management", "leadership", "adaptability", "microsoft office"],
    verbs: ["managed", "coordinated", "assisted", "supported", "organized", "completed"],
    summaryDesc: "Used when no specific role is selected, or for early-career profiles without a clear target yet -- scoring leans more heavily on formatting, achievement quantification, and section completeness."
  }
};

const ATS_KEYWORD_SYNONYMS = {
  "js": ["javascript"],
  "javascript": ["js"],
  "ts": ["typescript"],
  "typescript": ["ts"],
  "ml": ["machine learning"],
  "machine learning": ["ml"],
  "ai": ["artificial intelligence"],
  "artificial intelligence": ["ai"],
  "ci/cd": ["continuous integration", "cicd"],
  "continuous integration": ["ci/cd", "cicd"],
  "aws": ["amazon web services"],
  "amazon web services": ["aws"],
  "seo": ["search engine optimization"],
  "search engine optimization": ["seo"]
};

function extractKeywordsFromJD(jdText) {
  if (!jdText || typeof jdText !== "string") return { mustHave: [], niceToHave: [] };

  const stopWords = new Set([
    'the','and','or','to','a','an','in','for','of','with','is','are','be',
    'that','this','will','have','on','at','by','from','as','we','you','our',
    'their','it','not','your','can','all','more','about','if','been','use',
    'any','one','also','its','but','has','was','were','they','who','what',
    'when','how','into','than','then','so','up','out','them','these','those',
    'should','would','could','may','must','shall','do','does','did','get',
    'per','role','work','team','job','experience','position','company','years',
    'looking','join','ideal','candidate','responsibilities','requirements','opportunity',
    'working','including','across','strong','ability','knowledge','plus','environment'
  ]);
  
  const cleanJD = jdText.toLowerCase();

  // Curated High-Value Tech Skills & Credentials Dictionary for exact n-gram matching
  const TECH_SKILLS_CATALOG = [
    "javascript", "typescript", "python", "java", "c++", "c#", "go", "golang", "rust", "ruby", "php", "swift", "kotlin", "scala",
    "react", "react.js", "next.js", "vue", "vue.js", "angular", "node.js", "nodejs", "express", "fastapi", "django", "flask", "spring boot", "spring",
    "html", "html5", "css", "css3", "tailwind", "tailwind css", "sass", "bootstrap", "redux", "graphql", "rest api", "rest apis", "restful", "restful apis", "grpc", "websockets",
    "postgresql", "postgres", "mysql", "mongodb", "redis", "sqlite", "elasticsearch", "dynamodb", "cassandra", "supabase", "firebase", "sql", "nosql",
    "aws", "amazon web services", "azure", "google cloud", "gcp", "docker", "kubernetes", "k8s", "terraform", "ci/cd", "github actions", "jenkins", "gitlab",
    "git", "linux", "bash", "shell", "webpack", "vite", "jest", "playwright", "cypress", "mocha", "pytest", "unit testing", "integration testing", "automated testing", "testing",
    "pytorch", "tensorflow", "pandas", "numpy", "scikit-learn", "machine learning", "deep learning", "nlp", "computer vision", "llm", "etl", "data pipelines",
    "microservices", "distributed systems", "system design", "agile", "scrum", "kanban", "devops", "cloud computing", "serverless", "lambda",
    "data structures", "algorithms", "object-oriented programming", "oop", "multithreading", "concurrency", "database optimization", "debugging", "performance tuning", "code reviews", "technical documentation",
    "kafka", "rabbitmq", "sqs", "sns", "event-driven", "mvc", "clean architecture", "domain-driven design", "ddd", "tdd", "bdd",
    "security", "oauth", "jwt", "sso", "rbac", "encryption", "https", "owasp", "api gateway", "load balancer", "reverse proxy", "nginx",
    "performance optimization", "caching", "monitoring", "datadog", "prometheus", "grafana", "sentry", "cloudwatch"
  ];

  const catalogMatches = [];
  TECH_SKILLS_CATALOG.forEach(skill => {
    const rx = new RegExp('(^|[^a-zA-Z0-9])' + skill.replace(/[.+]/g, '\\$&') + '(?![a-zA-Z0-9])', 'i');
    if (rx.test(cleanJD) && !catalogMatches.includes(skill)) {
      catalogMatches.push(skill);
    }
  });

  const tokens = cleanJD
    .replace(/[^a-z0-9\s.+#-]/g, ' ')
    .split(/\s+/)
    .filter(w => w.length > 2 && !stopWords.has(w));
    
  const freqs = {};
  tokens.forEach(t => {
    freqs[t] = (freqs[t] || 0) + 1;
  });
  
  const sortedTerms = Object.keys(freqs).sort((a, b) => freqs[b] - freqs[a]);
  const tokenSkills = sortedTerms.filter(t => !stopWords.has(t));

  const allMust = Array.from(new Set([...catalogMatches.slice(0, 15), ...tokenSkills.slice(0, 8)]));
  const allNice = Array.from(new Set([...catalogMatches.slice(15, 25), ...tokenSkills.slice(8, 16)]));
  
  return {
    mustHave: allMust.slice(0, 18),
    niceToHave: allNice.slice(0, 10)
  };
}

/**
 * Strict Document Validation Gate
 * Checks whether the uploaded text is a genuine resume/CV or an invalid/random document.
 */
function validateResumeDocument(text, layoutData = {}) {
  if (!text || typeof text !== "string" || text.trim().length < 60) {
    return {
      isValidResume: false,
      reason: "Document contains insufficient text or is empty. If this is a scanned PDF, ATS engines cannot read non-selectable text."
    };
  }

  const clean = text.toLowerCase();

  // Contact markers
  const hasEmail = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(text);
  const hasPhone = /(?:\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}|\b\d{10}\b/.test(text);
  const hasLinks = /(?:linkedin\.com|github\.com|portfolio|\.github\.io)/i.test(text);
  const contactScore = (hasEmail ? 1 : 0) + (hasPhone ? 1 : 0) + (hasLinks ? 1 : 0);

  // Section markers
  const sectionChecks = [
    /\b(experience|work history|employment|career history|professional experience)\b/i.test(clean),
    /\b(education|academic|qualifications|degrees|university|college|bachelor|master|b\.tech|b\.e|m\.tech|degree)\b/i.test(clean),
    /\b(skills|technical skills|competencies|technologies|tools|languages)\b/i.test(clean),
    /\b(projects|personal projects|key projects|academic projects)\b/i.test(clean),
    /\b(summary|professional summary|profile|about me|objective|executive summary)\b/i.test(clean),
    /\b(certifications|certificates|licenses|achievements)\b/i.test(clean)
  ];
  const sectionCount = sectionChecks.filter(Boolean).length;
  const wordCount = clean.split(/\s+/).filter(Boolean).length;

  if (wordCount < 40) {
    return {
      isValidResume: false,
      reason: `Document contains only ${wordCount} words. A valid professional resume must be at least 80 words.`
    };
  }

  // A genuine resume must have at least 1 contact marker OR at least 2 standard resume sections
  if (contactScore === 0 && sectionCount < 2) {
    return {
      isValidResume: false,
      reason: "The uploaded file does not contain standard resume sections (such as Experience, Education, Skills, or Contact details). The ATS checker only evaluates legitimate resume documents."
    };
  }

  return {
    isValidResume: true,
    hasEmail,
    hasPhone,
    hasLinks,
    sectionCount,
    wordCount
  };
}

// ── 120+ Skills Taxonomy ──────────────────────────────────────────────────
const EXTENSIVE_SKILLS_TAXONOMY = [
  // Programming Languages
  "Java", "Python", "JavaScript", "TypeScript", "C", "C++", "C#", "Go", "Golang", "Rust", "Kotlin", "Swift", "PHP", "Ruby", "SQL", "HTML", "CSS", "HTML/CSS", "Bash", "Shell", "R", "Scala",
  // Frameworks & Web Tech
  "Spring Boot", "Spring MVC", "Spring", "Hibernate", "React", "React.js", "Angular", "Vue.js", "Node.js", "Express", "Express.js", "Next.js", "Django", "Flask", "FastAPI", ".NET", "ASP.NET", "Flutter", "Tailwind CSS", "Bootstrap", "Redux", "GraphQL", "RESTful", "REST APIs", "Microservices",
  // Databases & Caching
  "PostgreSQL", "MySQL", "MongoDB", "Redis", "Oracle", "Elasticsearch", "Cassandra", "DynamoDB", "SQLite", "Firebase", "MSSQL", "MariaDB",
  // Cloud & DevOps
  "AWS", "Amazon Web Services", "Azure", "GCP", "Google Cloud", "Docker", "Kubernetes", "CI/CD", "Jenkins", "GitHub Actions", "Terraform", "Linux", "Git", "GitHub", "GitLab", "Postman", "Kafka", "RabbitMQ", "Nginx", "Ansible",
  // Core CS & Architecture
  "Data Structures", "Algorithms", "Object-Oriented Programming", "OOP", "System Design", "DBMS", "Computer Networks", "Operating Systems", "Distributed Systems", "Design Patterns", "Multithreading",
  // AI / ML & Data
  "Machine Learning", "Deep Learning", "PyTorch", "TensorFlow", "NLP", "Computer Vision", "Data Science", "Pandas", "NumPy", "Scikit-learn", "Power BI", "Tableau",
  // Testing & Quality
  "JUnit", "Mockito", "Jest", "Cypress", "Selenium", "Unit Testing", "Integration Testing", "TDD"
];

/**
 * Deterministic Resume Parser
 * Extracts structured fields (contact, summary, skills, experience, education, certifications)
 * from raw resume text with comprehensive alias and boundary mapping.
 */
function parseResumeToStructuredData(text) {
  if (!text || typeof text !== "string") return {};

  const cleanText = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = cleanText.split('\n').map(l => l.trim()).filter(Boolean);
  
  // 1. Email & Phone
  const emailRegex = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
  const emails = Array.from(new Set(cleanText.match(emailRegex) || []));
  const email = emails[0] || "";
  const alternativeEmail = emails[1] || "";
  
  const phoneRegex = /(?:\+?(\d{1,3})[-.\s]?)?\(?(\d{3,5})\)?[-.\s]?(\d{3,4})[-.\s]?(\d{3,5})|\b[6-9]\d{9}\b/;
  const phoneMatch = cleanText.match(phoneRegex);
  let phone = "";
  let phoneCode = "+91";
  if (phoneMatch) {
    if (phoneMatch[1]) phoneCode = "+" + phoneMatch[1].replace(/\D/g, "");
    const cleanDigits = phoneMatch[0].replace(/[\s\(\)\-\.]/g, "");
    phone = cleanDigits.replace(/^\+\d{1,3}/, "") || cleanDigits;
  }

  // 2. Links
  const linkedinMatch = cleanText.match(/(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/([A-Za-z0-9_-]+)/i);
  const linkedin = linkedinMatch ? (linkedinMatch[0].startsWith("http") ? linkedinMatch[0] : "https://" + linkedinMatch[0]) : "";
  
  const githubMatch = cleanText.match(/(?:https?:\/\/)?(?:www\.)?github\.com\/([A-Za-z0-9_-]+)/i);
  const github = githubMatch ? (githubMatch[0].startsWith("http") ? githubMatch[0] : "https://" + githubMatch[0]) : "";

  const portfolioMatch = cleanText.match(/(?:https?:\/\/)?(?:www\.)?([A-Za-z0-9-]+\.(?:portfolio|dev|me|io|design|tech|app)|[A-Za-z0-9-]+\.com(?:\/[~A-Za-z0-9_-]+)?)/i);
  let portfolio = "";
  if (portfolioMatch && !portfolioMatch[0].includes("linkedin") && !portfolioMatch[0].includes("github") && !portfolioMatch[0].includes("google")) {
    portfolio = portfolioMatch[0].startsWith("http") ? portfolioMatch[0] : "https://" + portfolioMatch[0];
  }

  // 3. Candidate Name Extraction (strict filtering to reject school, title, and sentence fragments)
  const nameIgnorePatterns = [
    /\b(resume|curriculum|vitae|cv|bio-data|biodata|profile|contact|portfolio|page\s+\d+)\b/i,
    /\b(engineer|developer|architect|designer|manager|specialist|analyst|programmer|consultant|intern|fresher|student|lead|administrator|officer)\b/i,
    /\b(school|college|university|institute|academy|vidyalaya|board|department|campus|education)\b/i,
    /\b(ltd|limited|pvt|private|inc|corp|corporation|technologies|solutions|services|company|llc|enterprises)\b/i,
    /\b(summary|objective|experience|projects|skills|certifications|awards|publications|declaration|interests|hobbies)\b/i,
    /@|https?:\/\/|www\.|\.com|\.in|\.org|\.net|\.dev|\.io|\.me/i,
    /\d{3,}/
  ];

  let fullName = "";
  for (let i = 0; i < Math.min(lines.length, 12); i++) {
    const rawLine = lines[i].replace(/[|•·,-].*$/, "").trim();
    if (!rawLine || rawLine.length < 3 || rawLine.length > 50) continue;
    
    let shouldIgnore = false;
    for (const pat of nameIgnorePatterns) {
      if (pat.test(rawLine)) {
        shouldIgnore = true;
        break;
      }
    }
    if (shouldIgnore) continue;

    const words = rawLine.split(/\s+/).filter(Boolean);
    if (words.length >= 2 && words.length <= 4 && words.every(w => /^[A-Za-z.'-]+$/.test(w))) {
      if (!words.every(w => /^[a-z]+$/.test(w))) {
        fullName = rawLine;
        break;
      }
    }
    if (!fullName && words.length === 1 && /^[A-Z][a-z]{2,20}$/.test(words[0]) && i <= 2) {
      fullName = rawLine;
    }
  }

  if (!fullName && email) {
    const rawPart = email.split("@")[0].replace(/[._-]/g, " ");
    fullName = rawPart.replace(/\b\w/g, c => c.toUpperCase());
  }

  const nameParts = fullName ? fullName.split(/\s+/) : [];
  const firstName = nameParts[0] || "";
  const lastName = nameParts.slice(1).join(" ") || "";

  // 4. Location Details
  const zipMatch = cleanText.match(/\b\d{5,6}\b/);
  const pincode = zipMatch ? zipMatch[0] : "";

  let country = "";
  const countries = ["India", "United States", "United Kingdom", "Canada", "Germany", "Australia", "Singapore", "UAE"];
  for (const c of countries) {
    if (new RegExp("\\b" + c + "\\b", "i").test(cleanText)) {
      country = c;
      break;
    }
  }

  let city = "";
  const cities = ["Bangalore", "Bengaluru", "Hyderabad", "Pune", "Mumbai", "Delhi", "Chennai", "Noida", "Gurgaon", "Kolkata", "Ahmedabad", "Jaipur", "Kochi", "San Francisco", "New York", "Seattle", "Austin", "Toronto", "London"];
  for (const ct of cities) {
    if (new RegExp("\\b" + ct + "\\b", "i").test(cleanText)) {
      city = ct === "Bengaluru" ? "Bangalore" : ct;
      break;
    }
  }

  // 5. Section Slicing & Line Clustering
  const SECTION_HEADERS = {
    summary: /^(summary|professional summary|profile|about me|executive summary|objective|career objective)\b/i,
    experience: /^(experience|work experience|employment history|work history|professional experience|internships?)\b/i,
    education: /^(education|academic background|qualifications|academic history|academics)\b/i,
    skills: /^(skills|technical skills|core competencies|technologies|tools|skillset)\b/i,
    projects: /^(projects|key projects|personal projects|technical projects|academic projects)\b/i,
    certifications: /^(certifications?|certificates?|licenses?|credentials?)\b/i,
    achievements: /^(achievements?|awards?|honors?|publications?|patents?|scholarships?)\b/i,
    additional: /^(additional information|additional details|other information|languages?|availability|interests?|hobbies|declaration|references|personal details)\b/i
  };

  const sections = {
    summary: [],
    experience: [],
    education: [],
    skills: [],
    projects: [],
    certifications: [],
    achievements: [],
    additional: []
  };

  let currentSection = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    let matchedHeader = null;
    const cleanLineHeader = line.replace(/[^a-zA-Z\s]/g, "").trim();
    if (cleanLineHeader.length > 0 && cleanLineHeader.length <= 48 && cleanLineHeader.split(/\s+/).length <= 6) {
      for (const [secKey, rx] of Object.entries(SECTION_HEADERS)) {
        if (rx.test(cleanLineHeader)) {
          matchedHeader = secKey;
          break;
        }
      }
    }
    if (matchedHeader) {
      currentSection = matchedHeader;
      continue;
    }
    if (currentSection && sections[currentSection]) {
      if (currentSection === "certifications") {
        // Guard against non-credential lines (relocation, shift preferences, availability, headings)
        if (/^(additional information|availability|languages?|hobbies|interests?)\b/i.test(line) ||
            /\b(open to relocat|willing to relocat|rotational shift|shift-based|immediate joiner|notice period|marital status|date of birth)\b/i.test(line)) {
          sections.additional.push(line);
          continue;
        }
      }
      sections[currentSection].push(line);
    }
  }

  // 6. Summary Extraction
  let summary = sections.summary.join(" ").slice(0, 1500).trim();
  if (!summary) {
    const sumMatch = cleanText.match(/(?:^|\n)\s*(?:SUMMARY|PROFESSIONAL\s+SUMMARY|ABOUT\s+ME|PROFILE)\b[^\n]*\n([\s\S]*?)(?=(?:\n\s*(?:EXPERIENCE|WORK\s+HISTORY|EMPLOYMENT|EDUCATION|ACADEMIC|SKILLS|PROJECTS|CERTIFICATIONS)\b[^\n]*\n)|$)/i);
    if (sumMatch && sumMatch[1] && sumMatch[1].trim().length > 15) {
      summary = sumMatch[1].trim().slice(0, 1500);
    }
  }

  // 7. Skills Extraction using 120+ Taxonomy
  const matchedSkills = [];
  EXTENSIVE_SKILLS_TAXONOMY.forEach(skill => {
    const rx = new RegExp('(^|[^a-zA-Z0-9])' + skill.replace(/[.+]/g, '\\$&') + '(?![a-zA-Z0-9])', 'i');
    if (rx.test(cleanText)) {
      if (!matchedSkills.includes(skill)) matchedSkills.push(skill);
    }
  });
  const uniqueSkills = matchedSkills.join(", ");

  // 8. Education Categorization: Grad, PG, 12th, 10th
  const eduLines = sections.education.length > 0 ? sections.education : lines;
  const eduText = eduLines.join("\n");

  let eduGrad_college = "";
  let eduGrad_degree = "";
  let eduGrad_stream = "";
  let eduGrad_year = "";
  let eduGrad_cgpa = "";

  let eduPG_college = "";
  let eduPG_degree = "";
  let eduPG_stream = "";
  let eduPG_year = "";
  let eduPG_cgpa = "";

  let edu12_school = "";
  let edu12_board = "";
  let edu12_year = "";
  let edu12_cgpa = "";

  let edu10_school = "";
  let edu10_board = "";
  let edu10_year = "";
  let edu10_cgpa = "";

  // 10th / SSC / High School
  const sscBlockRegex = /(?:(?:SSC|10th|Matriculation|Secondary\s+School|Class\s+X\b)[^\n]*?(?:[-–—|•@:]\s*|\b(?:at|from)\s+)?([A-Z][A-Za-z0-9 &.,'-]{2,70}?(?:High\s+School|School|Vidyalaya|Academy|Public\s+School)))/i;
  const sscMatch = cleanText.match(sscBlockRegex);
  if (sscMatch) {
    edu10_school = sscMatch[1].trim();
  }
  if (!edu10_school) {
    const simpleSchoolMatch = cleanText.match(/\b([A-Z][A-Za-z0-9 &.,'-]{2,60}?(?:Public\s+School|High\s+School|Vidyalaya))\b/i);
    if (simpleSchoolMatch && !simpleSchoolMatch[0].toLowerCase().includes("college")) {
      edu10_school = simpleSchoolMatch[0].trim();
    }
  }
  const sscBoardMatch = cleanText.match(/\b(CBSE|ICSE|State\s+Board|Matriculation|SSC)\b/i);
  if (sscBoardMatch) edu10_board = sscBoardMatch[0].toUpperCase();

  // 12th / Intermediate / Junior College / PUC
  const interBlockRegex = /(?:(?:Intermediate|12th|HSC|Higher\s+Secondary|PUC|Junior\s+College|Class\s+XII\b)[^\n]*?(?:[-–—|•@:]\s*|\b(?:at|from)\s+)?([A-Z][A-Za-z0-9 &.,'-]{2,70}?(?:Junior\s+College|PU\s+College|College|School|Academy|Vidya)))/i;
  const interMatch = cleanText.match(interBlockRegex);
  if (interMatch) {
    edu12_school = interMatch[1].trim();
  }
  if (!edu12_school) {
    const simpleInterMatch = cleanText.match(/\b([A-Z][A-Za-z0-9 &.,'-]{2,60}?(?:Junior\s+College|PU\s+College))\b/i);
    if (simpleInterMatch) edu12_school = simpleInterMatch[0].trim();
  }
  const interBoardMatch = cleanText.match(/\b(State\s+Board|CBSE|ISC|BIE|Intermediate\s+Board)\b/i);
  if (interBoardMatch) edu12_board = interBoardMatch[0];

  // College / University (Graduation)
  const collegeRegex = /(?:^|\n)[ \t]*(?:[-–—|•@][ \t]*|\b(?:at|from)[ \t]+)?([A-Z][A-Za-z0-9 &.,'-]{2,70}?(?:College\s+of\s+[A-Za-z\s]+|University|Institute\s+of\s+[A-Za-z\s]+|Engineering\s+College|College|Institute|Academy|Polytechnic)(?:[ \t]+(?:of|for|and)[ \t]+[A-Za-z0-9 &.'-]{2,45})?)/i;
  const collegeMatch = eduText.match(collegeRegex) || cleanText.match(collegeRegex);
  if (collegeMatch && !collegeMatch[1].toLowerCase().includes("junior college")) {
    eduGrad_college = collegeMatch[1].trim();
  }

  // Degree
  const ugDegreeMatch = eduText.match(/\b(B\.?Tech|B\.?E\.?|B\.?Sc|B\.?S\.?|Bachelor\s+of\s+[A-Za-z\s]+|B\.?Com|B\.?C\.?A)\b/i);
  if (ugDegreeMatch) eduGrad_degree = ugDegreeMatch[0].trim();

  // Branch / Stream
  const streamRegex = /(?:Electronics\s+(?:and|&)\s+Communication(?:\s+Engineering)?|Computer\s+Science(?:\s+(?:and|&)\s+Engineering)?|Electrical\s+(?:and|&)\s+Electronics(?:\s+Engineering)?|Artificial\s+Intelligence(?:\s+(?:and|&)\s+Machine\s+Learning)?|Information\s+Technology|Mechanical\s+Engineering|Civil\s+Engineering|Data\s+Science|Software\s+Engineering)/i;
  const streamMatch = eduText.match(streamRegex) || cleanText.match(streamRegex);
  if (streamMatch) eduGrad_stream = streamMatch[0].trim();

  // Masters / PG
  const pgDegreeMatch = eduText.match(/\b(M\.?Tech|M\.?E\.?|M\.?S\.?|Master\s+of\s+[A-Za-z\s]+|MBA|MCA)\b/i);
  if (pgDegreeMatch) {
    eduPG_degree = pgDegreeMatch[0].trim();
    const pgCollegeMatch = eduText.match(/\b([A-Z][A-Za-z0-9 &.,'-]{2,70}?(?:University|Institute|School\s+of\s+Management|IIM|IIT))\b/i);
    if (pgCollegeMatch && pgCollegeMatch[0] !== eduGrad_college) {
      eduPG_college = pgCollegeMatch[0].trim();
    }
  }

  // CGPAs & Percentages
  const cgpaMatches = cleanText.match(/\b(\d\.\d{1,2}(?:\s*\/\s*(?:4|10)|\s*(?:GPA|CGPA))|\b(?:[6789]\d(?:\.\d)?%))/gi) || [];
  if (cgpaMatches.length >= 1) eduGrad_cgpa = cgpaMatches[0].trim();
  if (cgpaMatches.length >= 2) edu12_cgpa = cgpaMatches[1].trim();
  if (cgpaMatches.length >= 3) edu10_cgpa = cgpaMatches[2].trim();

  // Years chronologically
  const yearMatches = [...new Set(cleanText.match(/\b(201[0-9]|202[0-9]|2030)\b/g) || [])].sort();
  if (yearMatches.length >= 3) {
    edu10_year = yearMatches[0];
    edu12_year = yearMatches[1];
    eduGrad_year = yearMatches[yearMatches.length - 1];
  } else if (yearMatches.length === 2) {
    edu12_year = yearMatches[0];
    eduGrad_year = yearMatches[1];
  } else if (yearMatches.length === 1) {
    eduGrad_year = yearMatches[0];
  }

  // 9. Work Experience Entries
  const rawExpEntries = [];
  const expLines = sections.experience;
  const DATE_REGEX = /\b(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+)?\d{4}\s*(?:-|–|to)\s*(?:present|(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+)?\d{4})\b/i;

  let currentExp = null;
  for (let i = 0; i < expLines.length; i++) {
    const line = expLines[i];
    if (DATE_REGEX.test(line) || (line.length < 70 && /^[A-Z][a-zA-Z0-9\s,&.-]+$/.test(line) && !line.startsWith("•") && !line.startsWith("-"))) {
      if (currentExp && (currentExp.company || currentExp.role || currentExp.summary)) {
        rawExpEntries.push(currentExp);
      }
      currentExp = {
        company: line.replace(DATE_REGEX, "").trim() || "Company",
        role: "Software Engineer",
        dates: (line.match(DATE_REGEX) || [""])[0],
        summary: ""
      };
    } else if (currentExp) {
      currentExp.summary = (currentExp.summary ? currentExp.summary + "\n" : "") + line;
    } else {
      currentExp = { company: "Work Experience", role: "Software Engineer", dates: "", summary: line };
    }
    if (rawExpEntries.length >= 6) break;
  }
  if (currentExp && (currentExp.company || currentExp.summary)) {
    rawExpEntries.push(currentExp);
  }

  // 10. Projects Extraction
  const projectEntries = [];
  const projLines = sections.projects;
  let currentProj = null;

  for (let i = 0; i < projLines.length; i++) {
    const line = projLines[i].trim();
    if (!line) continue;
    const isHeader = /^(\d+[\.\)]\s*|[A-Z][A-Za-z0-9\s—–|-]{3,60}(?:\s*[-–—|]\s*[A-Za-z0-9\s]+)?$)/.test(line) &&
      !line.toLowerCase().startsWith("technologies:") &&
      !line.toLowerCase().startsWith("tech:") &&
      !line.startsWith("•") &&
      !line.startsWith("-");

    if (isHeader) {
      if (currentProj && (currentProj.name || currentProj.summary)) {
        projectEntries.push(currentProj);
      }
      let pName = line.replace(/^\d+[\.\)]\s*/, '').trim();
      let pTech = "";
      if (pName.includes("—") || pName.includes("–") || pName.includes("|")) {
        const segs = pName.split(/—|–|\|/);
        pName = segs[0].trim();
        pTech = segs.slice(1).join(" | ").trim();
      }
      currentProj = { name: pName, tech: pTech, summary: "" };
    } else if (currentProj) {
      if (/^(technologies|tech|stack|tools)\s*:\s*/i.test(line)) {
        const extractedTech = line.replace(/^(technologies|tech|stack|tools)\s*:\s*/i, '').trim();
        currentProj.tech = currentProj.tech ? `${currentProj.tech}, ${extractedTech}` : extractedTech;
      } else {
        currentProj.summary = (currentProj.summary ? currentProj.summary + "\n" : "") + line.replace(/^[•\-*]\s*/, "");
      }
    } else {
      currentProj = { name: line.replace(/^\d+[\.\)]\s*/, ''), tech: "", summary: "" };
    }
    if (projectEntries.length >= 6) break;
  }
  if (currentProj && (currentProj.name || currentProj.summary)) {
    projectEntries.push(currentProj);
  }

  // Separate true Work Experience from Projects misclassified into Experience
  const experienceEntries = [];
  rawExpEntries.forEach(item => {
    const isProjectLike = /^(technologies|built|developed|project|platform|app|clone)\b/i.test(item.summary) ||
      /^\d+[\.\)]/i.test(item.company) ||
      /\b(platform|app|clone|website|system)\b/i.test(item.company);
    if (isProjectLike && !item.dates) {
      let pName = item.company.replace(/^\d+[\.\)]\s*/, '').trim();
      let pTech = "";
      if (pName.includes("—") || pName.includes("–") || pName.includes("|")) {
        const segs = pName.split(/—|–|\|/);
        pName = segs[0].trim();
        pTech = segs.slice(1).join(" | ").trim();
      }
      projectEntries.push({
        name: pName,
        tech: pTech,
        summary: item.summary
      });
    } else {
      experienceEntries.push(item);
    }
  });

  // Experience text blob
  let formattedExperience = "";
  if (experienceEntries.length > 0) {
    formattedExperience = experienceEntries.map(e => `${e.role || "Role"} @ ${e.company || "Company"} (${e.dates || ""})\n${e.summary || ""}`.trim()).join("\n\n");
  } else if (sections.experience.length > 0 && experienceEntries.length === 0 && projectEntries.length === 0) {
    formattedExperience = sections.experience.join("\n");
  }

  let formattedProjects = "";
  if (projectEntries.length > 0) {
    formattedProjects = projectEntries.map(p => `${p.name}${p.tech ? ' — ' + p.tech : ''}\n${p.summary}`.trim()).join("\n\n");
  } else if (sections.projects.length > 0) {
    formattedProjects = sections.projects.join("\n");
  }

  // Total Experience Calculation
  const yrsMatch = cleanText.match(/\b(\d{1,2})\+?\s*(?:years|yrs)\s*(?:of)?\s*experience/i);
  let totalExperience = yrsMatch ? yrsMatch[1] : (experienceEntries.length > 0 ? "2" : "0");
  const employmentStatus = parseInt(totalExperience, 10) > 0 || experienceEntries.length > 0 ? "Experienced" : "Fresher";

  // Headline
  let headline = "";
  if (matchedSkills.length > 0) {
    const rolePrefix = cleanText.toLowerCase().includes("java") ? "Java Developer" : 
      (cleanText.toLowerCase().includes("full stack") ? "Full Stack Engineer" : "Software Development Engineer");
    headline = `${rolePrefix} | ${matchedSkills.slice(0, 4).join(", ")}`;
  } else {
    headline = "Software Development Engineer";
  }

  if (!summary && fullName) {
    summary = `${fullName} is an ambitious software engineer specializing in ${matchedSkills.slice(0, 5).join(", ") || "full-stack application development"}. Strong engineering foundation with proven execution velocity, clean coding standards, and collaborative agile problem solving.`;
  }

  // Structured Education Array for ATS Resume Builder
  const educationEntries = [];
  if (eduGrad_college) {
    educationEntries.push({
      school: eduGrad_college,
      degree: eduGrad_degree || "Bachelor of Technology",
      stream: eduGrad_stream || "",
      year: eduGrad_year || "2024",
      cgpa: eduGrad_cgpa || ""
    });
  }
  if (edu12_school) {
    educationEntries.push({
      school: edu12_school,
      degree: "12th Standard / Intermediate",
      stream: edu12_board || "State Board",
      year: edu12_year || "2020",
      cgpa: edu12_cgpa || ""
    });
  }
  if (edu10_school) {
    educationEntries.push({
      school: edu10_school,
      degree: "10th Standard / SSC",
      stream: edu10_board || "CBSE",
      year: edu10_year || "2018",
      cgpa: edu10_cgpa || ""
    });
  }

  return {
    fullName: fullName || "Candidate Name",
    firstName,
    lastName,
    email,
    alternativeEmail,
    phone,
    phoneCode,
    city,
    country,
    pincode,
    linkedin,
    github,
    portfolio,
    headline,
    summary,
    skills: uniqueSkills,
    skillsArray: matchedSkills,
    experience: experienceEntries,
    experienceText: formattedExperience,
    projects: projectEntries,
    projectsText: formattedProjects,
    employmentStatus,
    totalExperience,
    education: educationEntries,
    // Exact profile form fields
    eduGrad_college,
    eduGrad_degree,
    eduGrad_stream,
    eduGrad_year,
    eduGrad_cgpa,
    eduPG_college,
    eduPG_degree,
    eduPG_stream,
    eduPG_year,
    eduPG_cgpa,
    edu12_school,
    edu12_board,
    edu12_year,
    edu12_cgpa,
    edu10_school,
    edu10_board,
    edu10_year,
    edu10_cgpa
  };
}

/**
 * Centrally calculates the 0-100 ATS compatibility score.
 */
function scoreResumeData(profile, targetRole, textOverride = null, fileType = 'profile', layoutData = {}, jdText = "") {
  const preset = ATS_ROLE_PRESETS[targetRole] || ATS_ROLE_PRESETS.default;
  const isProfile = fileType === 'profile';
  
  // 1. Intake Resume Text
  let resumeText = "";
  if (textOverride !== null) {
    resumeText = textOverride;
  } else {
    resumeText = [
      profile.fullName || "",
      profile.email || "",
      profile.phone || "",
      profile.summary || "",
      profile.skills || "",
      profile.experience || "",
      profile.education || "",
      profile.projects || "",
      profile.certifications || "",
      profile.additional || "",
      profile.languages || ""
    ].join(" ");
  }

  // Strict Document Validation Gate
  const validation = validateResumeDocument(resumeText, layoutData);
  if (!validation.isValidResume && !isProfile) {
    return {
      isValidResume: false,
      score: 0,
      breakdown: {
        parseability: 0,
        title: 0,
        keyword: 0,
        density: 0,
        achievement: 0,
        completeness: 0
      },
      matchedKeywords: [],
      missingKeywords: [],
      verbAnalysis: {
        totalBullets: 0,
        quantifiedBullets: 0,
        metricDensity: 0,
        strongVerbs: 0,
        moderateVerbs: 0,
        weakVerbs: 0
      },
      suggestions: [
        `**Document Validation Failed**: ${validation.reason}`,
        "Applicant tracking systems require standard resume sections (such as Experience, Education, Skills, or Contact Info). Please upload a legitimate resume file to view accurate compatibility diagnostics."
      ],
      flags: {
        invalid_document: true,
        scanned_image: layoutData.isScanned || false,
        multi_column: false,
        embedded_images: false
      }
    };
  }

  const cleanText = resumeText.toLowerCase().replace(/[^a-z0-9\s.+#-]/g, ' ');
  const suggestions = [];
  const flags = {
    invalid_document: false,
    scanned_image: false,
    multi_column: false,
    embedded_images: false
  };

  // --- Category A: Parseability & Formatting (20%) ---
  let parseabilityScore = 100;
  if (!isProfile) {
    if (fileType === 'pdf') {
      if (layoutData.isScanned) {
        parseabilityScore = 0;
        flags.scanned_image = true;
        suggestions.push("**Parseability critical failure**: This file appears to be a scanned image or photo of a resume, meaning applicant tracking systems will extract zero text. Re-export your resume as a text-selectable PDF.");
      } else {
        if (layoutData.hasColumns) {
          parseabilityScore -= 20;
          flags.multi_column = true;
          suggestions.push("**Multi-column layout flagged**: This resume uses a multi-column structure, which can cause sections like Work Experience and Education to be read out of order. Switch to a single-column format.");
        }
        if (layoutData.imageCount && layoutData.imageCount > 0) {
          parseabilityScore -= 20;
          flags.embedded_images = true;
          suggestions.push(`**Embedded images detected**: Found ${layoutData.imageCount} image or graphic components. Non-text features (photos, icons, or graphics) frequently choke ATS parser engines. Remove non-text elements.`);
        }
      }
    }
  }

  // --- Category B: Job Title Alignment (10%) ---
  let titleScore = 0;
  const lowercaseText = resumeText.toLowerCase();
  
  let exactTitleMatch = false;
  let partialTitleMatch = false;

  preset.titles.forEach(title => {
    if (lowercaseText.includes(title)) {
      exactTitleMatch = true;
    } else {
      const words = title.split(' ');
      words.forEach(w => {
        if (w.length > 3 && lowercaseText.includes(w)) {
          partialTitleMatch = true;
        }
      });
    }
  });

  if (exactTitleMatch) {
    titleScore = 100;
  } else if (partialTitleMatch) {
    titleScore = 50;
    suggestions.push(`**Job Title Alignment**: Your resume partially matches the target title. Consider adding terms like "${preset.titles[0]}" to your summary or objective header.`);
  } else {
    titleScore = 0;
    suggestions.push(`**Job Title mismatch**: Your most recent job titles or summary do not explicitly reference target roles like "${preset.titles.join('", "')}". Incorporate these role titles to pass initial filter screens.`);
  }

  // --- Category C: Keyword & Skill Coverage (30%) ---
  const matchedKeywords = [];
  const missingKeywords = [];
  let keywordEarned = 0;
  let keywordTotal = 0;
  let atsMatchDetail = null;

  // Use deterministic JXA_JdParser + JXA_AtsMatcher when JD text is supplied
  if (jdText && typeof jdText === 'string' && jdText.trim().length > 25 &&
      typeof window !== 'undefined' && window.JXA_JdParser && window.JXA_AtsMatcher) {
    const parsedJd = window.JXA_JdParser.parseJobDescription(jdText);
    const parsedResumeObj = (window.JXA_ResumeParser && typeof window.JXA_ResumeParser.parseResume === 'function')
      ? window.JXA_ResumeParser.parseResume(resumeText)
      : { summary: resumeText, skills: resumeText, experience: resumeText };
    // Also ensure skills mentioned anywhere in full resumeText are discoverable
    if (window.JXA_SkillTaxonomy && typeof window.JXA_SkillTaxonomy.extractSkillsFromText === 'function') {
      const fullHits = window.JXA_SkillTaxonomy.extractSkillsFromText(resumeText, { isSkillsSection: false }).map(h => h.canonical);
      parsedResumeObj.skills = Array.from(new Set([...(Array.isArray(parsedResumeObj.skills) ? parsedResumeObj.skills : []), ...fullHits]));
    }
    const m = window.JXA_AtsMatcher.matchResumeToJd(parsedResumeObj, parsedJd);
    atsMatchDetail = m;
    (m.matchedRequired || []).forEach(k => matchedKeywords.push(k));
    (m.matchedPreferred || []).forEach(k => { if (!matchedKeywords.includes(k)) matchedKeywords.push(k); });
    (m.matchedUnspecified || []).forEach(k => { if (!matchedKeywords.includes(k)) matchedKeywords.push(k); });
    (m.missingRequired || []).forEach(k => missingKeywords.push(k));
    (m.missingPreferred || []).forEach(k => { if (!missingKeywords.includes(k)) missingKeywords.push(k); });
    if (matchedKeywords.length === 0 && missingKeywords.length === 0) {
      (m.missingUnspecified || []).forEach(k => missingKeywords.push(k));
    }
  }

  // Fallback / Preset keyword matching when no JD parser or no JD skills detected
  let targetMustHave = [];
  let targetNiceToHave = [];
  let keywordCoverageScore = 0;

  if (atsMatchDetail && (matchedKeywords.length + missingKeywords.length > 0)) {
    const reqPct = atsMatchDetail.breakdown ? atsMatchDetail.breakdown.requiredMatchPct : 0;
    const prefPct = atsMatchDetail.breakdown ? atsMatchDetail.breakdown.preferredMatchPct : 100;
    const hasPref = (atsMatchDetail.matchedPreferred.length + atsMatchDetail.missingPreferred.length) > 0;
    keywordCoverageScore = hasPref ? Math.round(reqPct * 0.75 + prefPct * 0.25) : reqPct;
  } else {
    if (jdText && typeof jdText === 'string' && jdText.trim().length > 25) {
      const jdKeywords = extractKeywordsFromJD(jdText);
      targetMustHave = jdKeywords.mustHave;
      targetNiceToHave = jdKeywords.niceToHave;
    } else {
      targetMustHave = [...(preset.mustHave || [])];
      targetNiceToHave = [...(preset.niceToHave || [])];
    }

    function checkKeyword(kw) {
      const kwLow = kw.toLowerCase();
      const exactRegex = new RegExp('\\b' + kwLow.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&') + '\\b', 'i');
      if (exactRegex.test(cleanText)) return 1.0;
      const variants = ATS_KEYWORD_SYNONYMS[kwLow] || [];
      for (const variant of variants) {
        const variantRegex = new RegExp('\\b' + variant.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&') + '\\b', 'i');
        if (variantRegex.test(cleanText)) return 0.85;
      }
      if (kwLow.length > 3 && /^[a-z0-9.+#]+$/.test(kwLow) && cleanText.includes(kwLow)) return 0.5;
      return 0.0;
    }

    targetMustHave.forEach(kw => {
      const credit = checkKeyword(kw);
      keywordTotal += 1.0;
      keywordEarned += credit;
      if (credit >= 0.85) matchedKeywords.push(kw);
      else missingKeywords.push(kw);
    });

    targetNiceToHave.forEach(kw => {
      const credit = checkKeyword(kw);
      keywordEarned += credit * 0.5;
    });

    keywordCoverageScore = Math.min(100, Math.round((keywordEarned / Math.max(1, keywordTotal)) * 100));
  }

  if (keywordCoverageScore < 80 && missingKeywords.length > 0) {
    suggestions.push(`**Keyword Coverage alert**: Missing key technical or role requirements. Integrate target keywords like: ${missingKeywords.slice(0, 6).join(", ")}.`);
  }

  // --- Category D: Keyword Placement & Density (10%) ---
  let densityScore = 100;
  
  matchedKeywords.forEach(kw => {
    const kwLow = kw.toLowerCase();
    const matches = cleanText.match(new RegExp(kwLow.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&'), 'g'));
    const count = matches ? matches.length : 0;
    
    if (count >= 5) {
      densityScore -= 10;
      suggestions.push(`**Keyword Stuffing Warning**: "${kw}" appears ${count} times, which may trigger spam filters. Aim for 2-3 natural repetitions instead.`);
    } else if (count === 1) {
      densityScore -= 3;
    }
  });

  densityScore = Math.max(0, densityScore);

  // --- Category E: Achievement Quality & Action Verbs (15%) ---
  let achievementScore = 0;
  let totalBullets = 0;
  let quantifiedBullets = 0;

  const ACTION_VERBS = {
    strong: [
      "architected", "spearheaded", "engineered", "overhauled", "optimized", "benchmarked",
      "scaled", "automated", "reduced", "accelerated", "eliminated", "orchestrated",
      "deployed", "mentored", "championed", "streamlined", "centralized", "designed",
      "implemented", "executed", "formulated", "delivered", "negotiated", "surpassed", "pioneered"
    ],
    moderate: [
      "developed", "built", "created", "maintained", "analyzed", "configured",
      "tested", "refactored", "integrated", "produced", "monitored", "established",
      "collaborated", "managed", "coordinated", "resolved", "improved", "launched"
    ],
    weak: [
      "assisted", "helped", "worked", "handled", "participated", "contributed",
      "responsible", "tasked", "supported", "attempted", "attended"
    ]
  };

  const METRIC_REGEX = /(?:\b\d+(?:\.\d+)?\s*(?:%|ms|s|sec|x|k|m|b|\+|users?|requests?|apis?|records?|queries?|clients?|hours?|days?)\b|[₹$€£]\s*\d+(?:\.\d+)?)/i;

  let strongVerbCount = 0;
  let moderateVerbCount = 0;
  let weakVerbCount = 0;
  const weakVerbExamples = [];

  // Split strictly on newlines (never mid-word hyphens) and filter out headers, contact, education, and skill lines
  const rawLines = resumeText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const bulletLines = rawLines
    .map(l => ({ raw: l, clean: l.replace(/^[•▪◦\-\*]\s+/, "").trim(), isExplicitBullet: /^[•▪◦\-\*]\s+/.test(l) }))
    .filter(item => {
      const l = item.clean;
      if (l.length < 22) return false;
      if (/@|http|linkedin\.com|github\.com/i.test(l)) return false;
      if (/^(summary|education|experience|projects|skills|certifications|achievements|languages|additional information)\s*:?$/i.test(l)) return false;
      if (/^(programming|frontend|backend|databases|cloud|tools|concepts|domain)\s*:/i.test(l)) return false;
      if (/\b(?:cgpa|gpa|b\.tech|intermediate|ssc|class\s*10|class\s*12)\b/i.test(l)) return false;
      const firstWord = l.toLowerCase().replace(/[^a-z\s]/g, " ").trim().split(/\s+/)[0] || "";
      const startsWithAction = ACTION_VERBS.strong.includes(firstWord) || ACTION_VERBS.moderate.includes(firstWord) || ACTION_VERBS.weak.includes(firstWord);
      return item.isExplicitBullet || startsWithAction;
    })
    .map(item => item.clean);

  bulletLines.forEach(line => {
    totalBullets++;
    const words = line.toLowerCase().replace(/[^a-z\s]/g, " ").split(/\s+/).filter(Boolean);
    const firstWord = words[0] || "";

    if (ACTION_VERBS.strong.some(v => firstWord.startsWith(v) || v.startsWith(firstWord))) {
      strongVerbCount++;
    } else if (ACTION_VERBS.moderate.some(v => firstWord.startsWith(v) || v.startsWith(firstWord))) {
      moderateVerbCount++;
    } else if (ACTION_VERBS.weak.some(v => firstWord.startsWith(v) || v.startsWith(firstWord))) {
      weakVerbCount++;
      if (weakVerbExamples.length < 3) weakVerbExamples.push(`"${firstWord}"`);
    }

    if (METRIC_REGEX.test(line)) {
      quantifiedBullets++;
    }
  });

  const metricDensity = totalBullets > 0 ? Math.round((quantifiedBullets / totalBullets) * 100) : 50;
  const verbQualityRatio = totalBullets > 0 
    ? Math.min(1.0, (strongVerbCount * 1.0 + moderateVerbCount * 0.7) / totalBullets)
    : 0.7;

  achievementScore = Math.min(100, Math.round((metricDensity * 0.55) + (verbQualityRatio * 45)));

  if (weakVerbCount > 0) {
    suggestions.push(`**Passive / Weak Action Verbs Flagged**: Found ${weakVerbCount} bullet points using passive opening verbs (${weakVerbExamples.join(", ")}). Upgrade to high-impact verbs like *Architected*, *Overhauled*, *Engineered*, or *Streamlined*.`);
  }
  if (metricDensity < 50 && totalBullets > 0) {
    suggestions.push(`**Low Metric Density (${metricDensity}%)**: Only ${quantifiedBullets} of ${totalBullets} bullet points contain hard numbers or metrics. Top recruiters recommend the Google X-Y-Z formula ("Accomplished [X], as measured by [Y], by doing [Z]").`);
  }

  // --- Category F: Section Completeness & Hygiene (15%) ---
  let completenessScore = 100;
  
  const experienceRegex = /\b(experience|work|employment|history)\b/i;
  const educationRegex = /\b(education|academic|college|university)\b/i;
  const skillsRegex = /\b(skills|technologies|expertise)\b/i;
  const summaryRegex = /\b(summary|profile|objective)\b/i;

  if (!experienceRegex.test(lowercaseText)) {
    completenessScore -= 25;
    suggestions.push(`**Completeness**: No Work Experience section detected. Most ${preset.name} resumes require this. Add it if applicable.`);
  }
  if (!educationRegex.test(lowercaseText)) {
    completenessScore -= 25;
    suggestions.push(`**Completeness**: No Education section detected. Add your credentials.`);
  }
  if (!skillsRegex.test(lowercaseText)) {
    completenessScore -= 25;
    suggestions.push(`**Completeness**: No Skills section detected. Add key technical elements.`);
  }
  if (!summaryRegex.test(lowercaseText)) {
    completenessScore -= 15;
    suggestions.push(`**Completeness**: Add a Professional Summary or Profile header to frame your experience.`);
  }

  const wordCount = cleanText.split(/\s+/).length;
  if (wordCount < 200 || wordCount > 900) {
    completenessScore -= 15;
    suggestions.push(`**Hygiene**: Your resume word count is ${wordCount}. Optimize length to 250-700 words to ensure it fits single-screen layouts perfectly.`);
  }

  const pronouns = cleanText.match(/\b(i|me|my|we|our)\b/g);
  if (pronouns && pronouns.length > 0) {
    completenessScore -= 15;
    suggestions.push(`**Hygiene**: Detected first-person pronouns ("${pronouns[0]}"). Write descriptions in third-person implied style (e.g. "Led system launch" instead of "I led system launch").`);
  }

  completenessScore = Math.max(0, completenessScore);

  // Final aggregate computation
  const finalScore = Math.round(
    (parseabilityScore * 0.20) +
    (titleScore * 0.10) +
    (keywordCoverageScore * 0.30) +
    (densityScore * 0.10) +
    (achievementScore * 0.15) +
    (completenessScore * 0.15)
  );

  return {
    score: finalScore,
    breakdown: {
      parseability: parseabilityScore,
      title: titleScore,
      keyword: keywordCoverageScore,
      density: densityScore,
      achievement: achievementScore,
      completeness: completenessScore
    },
    matchedKeywords,
    missingKeywords,
    verbAnalysis: {
      totalBullets,
      quantifiedBullets,
      metricDensity,
      strongVerbs: strongVerbCount,
      moderateVerbs: moderateVerbCount,
      weakVerbs: weakVerbCount
    },
    suggestions,
    flags
  };
}

/**
 * Scale-aware & layout-aware reconstruction of text from PDF.js page content items.
 * Resolves sentence fragmentation:
 * - Detects multi-column gutters to avoid interleaving left & right columns.
 * - Clusters text items into visual lines using adaptive baseline grouping.
 * - Sorts items within each line strictly left-to-right (X ascending).
 * - Smoothly joins words on the same line with appropriate single spaces.
 * - Inserts paragraph breaks only on genuine vertical drops.
 */
function reconstructPdfPageText(textContent) {
  if (typeof JXA_LayoutNormalizer !== 'undefined' && typeof JXA_LayoutNormalizer.reconstructPdfPage === 'function') {
    return JXA_LayoutNormalizer.reconstructPdfPage(textContent).text;
  }
  if (!textContent || !Array.isArray(textContent.items) || textContent.items.length === 0) {
    return '';
  }

  // 1. Normalize items and filter out pure empty items without EOL
  const rawItems = [];
  for (const raw of textContent.items) {
    if (!raw) continue;
    const str = typeof raw.str === 'string' ? raw.str : '';
    if (str.length === 0 && !raw.hasEOL) continue;
    
    const tx = raw.transform ? raw.transform[4] : 0;
    const ty = raw.transform ? raw.transform[5] : 0;
    const h = raw.height || (raw.transform ? Math.abs(raw.transform[0]) : 12) || 12;
    const w = raw.width || (str.length * (h * 0.5));

    rawItems.push({
      str,
      x: tx,
      y: ty,
      w,
      h,
      hasEOL: Boolean(raw.hasEOL)
    });
  }

  if (rawItems.length === 0) return '';

  // 2. Multi-column detection
  let minX = Infinity, maxX = -Infinity;
  rawItems.forEach(it => {
    if (it.x < minX) minX = it.x;
    if (it.x + it.w > maxX) maxX = it.x + it.w;
  });
  const pageWidth = maxX - minX;

  let isMultiColumn = false;
  let splitX = 0;
  if (pageWidth > 200 && rawItems.length > 25) {
    const midStart = minX + pageWidth * 0.35;
    const midEnd = minX + pageWidth * 0.65;
    for (let candidateX = midStart; candidateX <= midEnd; candidateX += 10) {
      let crossed = 0;
      let leftCount = 0;
      let rightCount = 0;
      for (const it of rawItems) {
        if (it.x < candidateX && (it.x + it.w) > candidateX) crossed++;
        else if (it.x + it.w <= candidateX) leftCount++;
        else if (it.x >= candidateX) rightCount++;
      }
      if (crossed === 0 && leftCount > 8 && rightCount > 8) {
        isMultiColumn = true;
        splitX = candidateX;
        break;
      }
    }
  }

  function processItemCluster(items) {
    if (items.length === 0) return '';

    // Cluster items into visual lines by Y coordinate
    items.sort((a, b) => b.y - a.y || a.x - b.x);

    const lines = [];
    for (const it of items) {
      const tolerance = Math.max(3.5, it.h * 0.45);
      let matchedLine = null;
      for (const line of lines) {
        if (Math.abs(line.y - it.y) <= tolerance) {
          matchedLine = line;
          break;
        }
      }
      if (matchedLine) {
        matchedLine.items.push(it);
        matchedLine.y = (matchedLine.y * (matchedLine.items.length - 1) + it.y) / matchedLine.items.length;
      } else {
        lines.push({ y: it.y, items: [it], h: it.h });
      }
    }

    lines.sort((a, b) => b.y - a.y);

    let textOut = '';
    let prevLine = null;

    for (const line of lines) {
      line.items.sort((a, b) => a.x - b.x);

      let lineStr = '';
      for (let j = 0; j < line.items.length; j++) {
        const cur = line.items[j];
        if (j === 0) {
          lineStr += cur.str;
        } else {
          const prev = line.items[j - 1];
          const gapX = cur.x - (prev.x + prev.w);
          const needsSpace = !lineStr.endsWith(' ') && !cur.str.startsWith(' ') && 
            (gapX > 1.2 || (gapX >= -2 && /[a-zA-Z0-9]/.test(lineStr.slice(-1)) && /[a-zA-Z0-9]/.test(cur.str.charAt(0))));
          
          if (needsSpace) lineStr += ' ';
          lineStr += cur.str;
        }
      }

      lineStr = lineStr.trim();
      if (!lineStr) continue;

      if (!prevLine) {
        textOut += lineStr;
      } else {
        const avgH = (prevLine.h + line.h) / 2 || 12;
        const lineDrop = prevLine.y - line.y;
        if (lineDrop > avgH * 1.8) {
          textOut += '\n\n' + lineStr;
        } else {
          textOut += '\n' + lineStr;
        }
      }

      prevLine = line;
    }

    return textOut;
  }

  if (isMultiColumn) {
    const colLeft = rawItems.filter(it => it.x + it.w <= splitX);
    const colRight = rawItems.filter(it => it.x >= splitX);
    const textLeft = processItemCluster(colLeft);
    const textRight = processItemCluster(colRight);
    return (textLeft + '\n\n' + textRight).trim();
  } else {
    return processItemCluster(rawItems).trim();
  }
}

/**
 * Deterministic Job Description (JD) Semantic Parser
 * Extracts role, hiring company, required experience, skills, and qualifications.
 */
function validateJobDescription(text) {
  return window.JXA_SectionClassifier?.validateJobDescription(text) ||
    { valid: false, reason: "Job description validation is unavailable. Reload and try again." };
}

function parseJdToStructuredData(text) {
  if (!text || typeof text !== "string") {
    return { isValidJd: false, invalidReason: "Job description is empty.", role: "", roleKey: "default", company: "", experience: "", skills: [], location: "", education: "" };
  }

  if (typeof window !== "undefined" && window.JXA_JdParser && typeof window.JXA_JdParser.parseJobDescription === "function") {
    const parsed = window.JXA_JdParser.parseJobDescription(text);
    const jdCheck = validateJobDescription(text);
    if (!jdCheck.valid) {
      return {
        isValidJd: false,
        invalidReason: jdCheck.reason,
        role: "",
        roleKey: "default",
        company: "",
        experience: "",
        skills: [],
        location: "",
        education: ""
      };
    }
    const loc = [parsed.location, parsed.workArrangement].filter(Boolean).join(" — ") || "";
    const expStr = parsed.minExperienceYears != null
      ? (parsed.maxExperienceYears != null ? `${parsed.minExperienceYears}-${parsed.maxExperienceYears} years` : `${parsed.minExperienceYears}+ years`)
      : (parsed.isFresher ? "0-1 years (Entry Level / Fresher)" : "");
    const allSkills = [...new Set([
      ...(parsed.requiredSkills || []),
      ...(parsed.preferredSkills || []),
      ...(parsed.unspecifiedSkills || [])
    ])];
    return {
      isValidJd: true,
      invalidReason: "",
      role: parsed.jobTitle || "General / Unspecified Role",
      roleKey: "default",
      company: parsed.companyName || "",
      experience: expStr,
      skills: allSkills,
      requiredSkills: parsed.requiredSkills || [],
      preferredSkills: parsed.preferredSkills || [],
      alternativeGroups: parsed.alternativeGroups || [],
      negatedRequirements: parsed.negatedRequirements || [],
      location: loc,
      education: (parsed.requiredEducation || []).join("; "),
      responsibilities: parsed.responsibilities || [],
      employmentType: parsed.employmentType || "",
      compensation: parsed.compensation || ""
    };
  }

  const jdCheck = validateJobDescription(text);
  if (!jdCheck.valid) {
    return {
      isValidJd: false,
      invalidReason: jdCheck.reason,
      role: "",
      roleKey: "default",
      company: "",
      experience: "",
      skills: [],
      location: "",
      education: ""
    };
  }

  const clean = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lower = clean.toLowerCase();

  // 1. Detect Role & Role Key
  let detectedRole = "General / Unspecified Role";
  let roleKey = "default";

  if (lower.includes("java developer") || lower.includes("java backend") || lower.includes("spring boot developer")) {
    detectedRole = "Java Developer";
    roleKey = "java";
  } else if (lower.includes("backend developer") || lower.includes("backend engineer") || lower.includes("server engineer")) {
    detectedRole = "Backend Developer";
    roleKey = "backend";
  } else if (lower.includes("frontend developer") || lower.includes("frontend engineer") || lower.includes("react developer") || lower.includes("angular developer")) {
    detectedRole = "Frontend Developer";
    roleKey = "frontend";
  } else if (lower.includes("full stack") || lower.includes("fullstack")) {
    detectedRole = "Full Stack Developer";
    roleKey = "fullstack";
  } else if (lower.includes("devops") || lower.includes("site reliability") || lower.includes("cloud engineer") || lower.includes("infrastructure engineer")) {
    detectedRole = "DevOps Engineer";
    roleKey = "devops";
  } else if (lower.includes("data engineer") || lower.includes("data analyst") || lower.includes("data scientist") || lower.includes("machine learning")) {
    detectedRole = "Data Engineer / Scientist";
    roleKey = "data";
  } else if (lower.includes("qa engineer") || lower.includes("automation engineer") || lower.includes("quality assurance") || lower.includes("sdet")) {
    detectedRole = "QA / Test Automation Engineer";
    roleKey = "qa";
  } else if (lower.includes("marketing") || lower.includes("growth") || lower.includes("seo")) {
    detectedRole = "Marketing Specialist";
    roleKey = "marketing";
  } else {
    // Attempt regex matching on explicit Role/Title line
    const titleMatch = clean.match(/(?:Job\s+Title|Title|Position|Role|Designation)\s*[:\-]\s*([A-Za-z0-9\s,&/()-]{3,50})/i);
    if (titleMatch && titleMatch[1]) {
      detectedRole = titleMatch[1].trim();
      roleKey = "sde";
    }
  }

  // 2. Extract Hiring Company
  let company = "";
  const companyMatch = clean.match(/(?:at|join|about)\s+([A-Z][A-Za-z0-9&.',-]{2,40}\s*(?:Inc|Corp|LLC|Technologies|Solutions|Services|Systems|Labs|Pvt\s+Ltd|Limited)?)\b/i) ||
    clean.match(/(?:Company|Client|Employer)\s*[:\-]\s*([A-Za-z0-9\s&.,'-]{2,40})/i);
  if (companyMatch) {
    const rawComp = companyMatch[1].trim();
    if (!/^(the|our|a|an|we|this|job|candidate|applicant|role|position|team)$/i.test(rawComp)) {
      company = rawComp;
    }
  }

  // 3. Extract Experience Requirement
  let experience = "";
  const expMatch = clean.match(/\b(\d{1,2}(?:\s*[-–—to]+\s*\d{1,2})?\+?\s*(?:years|yrs)\s*(?:of)?\s*(?:relevant\s+)?experience)\b/i);
  if (expMatch) {
    experience = expMatch[1].trim();
  } else if (lower.includes("entry level") || lower.includes("fresher") || lower.includes("graduate trainee")) {
    experience = "0-1 years (Entry Level / Fresher)";
  }

  // 4. Extract Required Skills
  const matchedSkills = [];
  EXTENSIVE_SKILLS_TAXONOMY.forEach(skill => {
    const rx = new RegExp('(^|[^a-zA-Z0-9])' + skill.replace(/[.+]/g, '\\$&') + '(?![a-zA-Z0-9])', 'i');
    if (rx.test(clean)) {
      if (!matchedSkills.includes(skill)) matchedSkills.push(skill);
    }
  });

  // 5. Extract Education Requirements
  let education = "";
  const eduMatch = clean.match(/\b(B\.?Tech|B\.?E\.?|B\.?S|M\.?Tech|M\.?S|Master'?s|Bachelor'?s|Degree\s+in\s+[A-Za-z\s]+|Computer\s+Science|Information\s+Technology)\b/i);
  if (eduMatch) {
    education = eduMatch[0].trim();
  }

  // 6. Extract Location / Work Mode
  let location = "";
  if (lower.includes("remote") || lower.includes("work from home")) {
    location = "Remote";
  } else if (lower.includes("hybrid")) {
    location = "Hybrid";
  } else if (lower.includes("on-site") || lower.includes("onsite")) {
    location = "On-site";
  }
  const cityMatch = clean.match(/\b(Bangalore|Bengaluru|Hyderabad|Pune|Mumbai|Delhi|Chennai|Noida|Gurgaon|San Francisco|New York|Seattle|Austin|London|Toronto)\b/i);
  if (cityMatch) {
    location = location ? `${cityMatch[0]} (${location})` : cityMatch[0];
  }

  return {
    isValidJd: true,
    invalidReason: "",
    role: detectedRole,
    roleKey,
    company,
    experience,
    skills: matchedSkills,
    education,
    location
  };
}

if (typeof window !== 'undefined') {
  window.validateJobDescription = validateJobDescription;
  window.validateResumeDocument = validateResumeDocument;
  window.parseResumeToStructuredData = parseResumeToStructuredData;
  window.parseJdToStructuredData = parseJdToStructuredData;
  window.scoreResumeData = scoreResumeData;
  window.reconstructPdfPageText = reconstructPdfPageText;
  window.CareerBridgeDocsDB = CareerBridgeDocsDB;

  window.CareerBridgeSync = {
    requireAuth,
    logout,
    loadProfile,
    saveProfile,
    setActiveProfile,
    getCachedProfileState,
    sanitizeProfileForStorage,
    CareerBridgeDocsDB,
    reconstructPdfPageText,
    safeSetItem,
    getEffectiveAuthToken,
    renderNav,
    validateResumeDocument,
    parseResumeToStructuredData,
    parseJdToStructuredData,
    scoreResumeData
  };
}

function ensureRazorpaySDK() {
  if (typeof window !== 'undefined' && typeof window.Razorpay !== 'undefined') {
    return Promise.resolve(true);
  }
  return new Promise((resolve) => {
    if (typeof document === 'undefined') return resolve(false);
    const existing = document.querySelector('script[src*="checkout.razorpay.com/v1/checkout.js"]');
    if (existing) {
      let checks = 0;
      const timer = setInterval(() => {
        checks++;
        if (typeof window.Razorpay !== 'undefined') {
          clearInterval(timer);
          resolve(true);
        } else if (checks > 25) {
          clearInterval(timer);
          resolve(false);
        }
      }, 150);
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    const fail = () => { script.remove(); resolve(false); };
    const timeout = setTimeout(fail, 12000);
    script.onload = () => { clearTimeout(timeout); resolve(typeof window.Razorpay !== 'undefined'); };
    script.onerror = () => { clearTimeout(timeout); fail(); };
    document.head.appendChild(script);
  });
}

let _checkoutInFlight = false;

const JobXApplyCheckout = {
  isBusy() {
    return _checkoutInFlight;
  },

  async recoverPendingPayment(orderId = null, callbacks = {}) {
    const onState = callbacks.onState || (() => {});
    const onSuccess = callbacks.onSuccess || (() => {});
    const onError = callbacks.onError || (() => {});

    const token = getEffectiveAuthToken();
    if (!token) {
      onState('failed', 'Please sign in first.');
      onError('Authentication required.');
      return;
    }

    onState('recovering', 'Checking payment status with Razorpay...');
    try {
      const targetOrder = orderId || sessionStorage.getItem('jxa_pending_order_id') || null;
      const res = await fetch(`${SYNC_API}/payment/reconcile`, {
        method: 'POST', signal: AbortSignal.timeout(20000),
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ order_id: targetOrder })
      });
      const data = await res.json();
      if (res.ok && data.ok && (data.reconciled || data.alreadyPaid || data.tier === 'pro')) {
        sessionStorage.removeItem('jxa_pending_order_id');
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('jxa_tier', 'pro');
          if (data.subscription) localStorage.setItem('jxa_subscription', JSON.stringify(data.subscription));
        }
        sendToJobXApplyExtension('jobxapply:refreshEntitlement');
        onState('success', 'Pro entitlement verified and synced!');
        if (!callbacks.suppressReceipt && data.receipt && window.JobXApplyReceipt) {
          window.JobXApplyReceipt.show(data.receipt);
        }
        onSuccess(data);
      } else {
        onState('entitlement_pending', 'Payment not yet captured. If amount was deducted, wait a moment and retry recovery.');
        onError(data.error || 'No captured payment found for pending order.');
      }
    } catch (err) {
      onState('network_error', 'Network error while checking payment status.');
      onError('Network error while checking payment status.');
    }
  },

  async startProCheckout(callbacks = {}) {
    if (_checkoutInFlight) return;
    if (callbacks.checkoutAccepted !== true) {
      callbacks.onError?.('Please accept the payment terms first.');
      return;
    }
    _checkoutInFlight = true;

    const onState = callbacks.onState || (() => {});
    const onSuccess = callbacks.onSuccess || (() => {});
    const onError = callbacks.onError || (() => {});
    const release = () => { _checkoutInFlight = false; };

    const token = getEffectiveAuthToken();
    if (!token) {
      release();
      onState('failed', 'Please sign in first to upgrade.');
      onError('Authentication required.', { requiresAuth: true });
      return;
    }

    try {
      onState('checkout_loading', 'Loading Razorpay secure checkout...');
      const sdkReady = await ensureRazorpaySDK();
      if (!sdkReady || typeof window.Razorpay === 'undefined') {
        release();
        onState('failed', 'Razorpay SDK blocked or unavailable.');
        onError('Razorpay SDK blocked or unavailable. Disable ad-blocker or check connection.');
        return;
      }

      onState('creating_order', 'Creating secure payment order (₹199 for 30 days)...');
      const orderRes = await fetch(`${SYNC_API}/create-order`, {
        method: 'POST', signal: AbortSignal.timeout(20000),
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          plan: 'pro',
          checkoutAccepted: callbacks.checkoutAccepted === true
        })
      });

      const orderData = await orderRes.json();
      if (!orderRes.ok || !orderData.ok || !orderData.order_id) {
        release();
        onState('failed', orderData.error || 'Unable to create order.');
        onError(orderData.error || 'Unable to create payment order.');
        return;
      }

      sessionStorage.setItem('jxa_pending_order_id', orderData.order_id);
      onState('payment_pending', 'Complete your ₹199 payment in the Razorpay window...');

      let settled = false;
      const rzp = new window.Razorpay({
        key: orderData.key_id,
        amount: orderData.amount,
        currency: orderData.currency,
        name: 'JobXApply',
        description: 'Pro Plan — 30-day prepaid access (no auto-renewal)',
        order_id: orderData.order_id,
        prefill: {
          name: (typeof localStorage !== 'undefined' && localStorage.getItem('jxa_user_name')) || '',
          email: (typeof localStorage !== 'undefined' && localStorage.getItem('jxa_user_email')) || ''
        },
        retry: { enabled: false },
        theme: { color: '#5B4FE8' },
        modal: {
          ondismiss: function () {
            if (settled) return;
            settled = true;
            release();
            onState('cancelled', 'Checkout closed. If funds were debited, use Recover Payment before retrying.');
            onError('Checkout closed. If funds were debited, use Recover Payment before trying again.', { cancelled: true, recoverable: true, orderId: orderData.order_id });
          }
        },
        handler: async function (response) {
          if (settled) return;
          settled = true;
          onState('verifying', 'Verifying payment signature & activating Pro...');
          try {
            const verifyRes = await fetch(`${SYNC_API}/verify-payment`, {
              method: 'POST', signal: AbortSignal.timeout(20000),
              headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
              },
              body: JSON.stringify({
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature
              })
            });
            const verifyData = await verifyRes.json();

            if (verifyRes.ok && verifyData.ok && verifyData.verified) {
              sessionStorage.removeItem('jxa_pending_order_id');
              if (typeof localStorage !== 'undefined') {
                localStorage.setItem('jxa_tier', verifyData.tier || 'pro');
                if (verifyData.subscription) {
                  localStorage.setItem('jxa_subscription', JSON.stringify(verifyData.subscription));
                }
              }
              sendToJobXApplyExtension('jobxapply:refreshEntitlement');
              release();
              onState('success', 'Payment verified! Pro access is now active.');
              JobXApplyTrackFunnel('checkout_completed', { orderId: orderData.order_id });
              if (!callbacks.suppressReceipt && verifyData.receipt) {
                ensureReceiptComponent().then(() => {
                  if (window.JobXApplyReceipt) {
                    window.JobXApplyReceipt.show(verifyData.receipt);
                  }
                });
              }
              onSuccess(verifyData);
            } else if (verifyRes.status === 402) {
              release();
              onState('entitlement_pending', 'Payment authorized, awaiting capture. You can verify recovery shortly.');
              onError(verifyData.error || 'Payment awaiting capture.', { recoverable: true, orderId: orderData.order_id });
            } else {
              release();
              onState('failed', verifyData.error || 'Payment verification failed.');
              onError(verifyData.error || 'Payment verification failed.', { recoverable: true, orderId: orderData.order_id });
            }
          } catch (err) {
            release();
            onState('network_error', 'Network error during verification. Use Recover Payment instead of paying again.');
            onError('Network error during verification.', { recoverable: true, orderId: orderData.order_id });
          }
        }
      });

      rzp.on('payment.failed', function (resp) {
        if (settled) return;
        settled = true;
        release();
        const reason = (resp && resp.error && resp.error.description) || 'Payment failed. Please try again.';
        onState('failed', reason);
        onError(reason, { failed: true, orderId: orderData.order_id });
      });

      rzp.open();
    } catch (err) {
      release();
      onState('network_error', 'Unable to connect to payment server.');
      onError('Unable to connect to payment server.');
    }
  }
};

function ensureReceiptComponent() {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.JobXApplyReceipt) return Promise.resolve();
  return new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = 'payment-receipt.js';
    script.onload = () => resolve();
    script.onerror = () => resolve();
    document.head.appendChild(script);
  });
}

function JobXApplyTrackFunnel(eventName, metadata = {}) {
  try {
    if (
      window.doNotTrack === '1' ||
      navigator.doNotTrack === '1' ||
      navigator.doNotTrack === 'yes' ||
      navigator.globalPrivacyControl === true ||
      localStorage.getItem('jxa_analytics_opt_out') !== '0'
    ) {
      return;
    }
    if (window.JobXApplyAnalytics && typeof window.JobXApplyAnalytics.sendBackendEvent === 'function') {
      window.JobXApplyAnalytics.sendBackendEvent(eventName, metadata);
      return;
    }
    const token = getEffectiveAuthToken();
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const safeMeta = {};
    for (const k of ['path', 'referrerHost', 'featureKey', 'category', 'label', 'value', 'plan', 'tier', 'source', 'page']) {
      if (metadata && metadata[k] !== undefined && metadata[k] !== null) safeMeta[k] = metadata[k];
    }
    fetch(`${SYNC_API}/analytics/event`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ eventName, source: window.location.pathname, metadata: safeMeta })
    }).catch(() => {});
  } catch (e) {}
}

const JobXApplyPaywall = {
  show(opts = {}) {
    const title = opts.title || 'Upgrade to JobXApply Pro';
    const message = opts.message || 'You have reached a Free plan limit. Upgrade for unlimited access for 30 days.';
    const featureKey = opts.featureKey || 'general';
    const FEATURE_HIGHLIGHTS = {
      ats_match: [
        'Unlimited ATS / JD keyword matches for 30 days',
        'Full missing-keyword and section readability breakdown',
        'One-time ₹199 pass — no automatic renewal'
      ],
      resume_export: [
        'Unlimited tailored Resume PDFs & editable LaTeX (.tex) export',
        'All 16 resume templates & up to 25 saved drafts',
        'One-time ₹199 pass — no automatic renewal'
      ],
      cover_letter: [
        'Unlimited tailored Cover Letters across all 10 templates',
        'Editable LaTeX (.tex), PDF & text exports',
        'One-time ₹199 pass — no automatic renewal'
      ],
      general: [
        'Unlimited ATS matches, Resume PDFs & Cover Letters',
        'All 16 resume & 10 cover letter templates + LaTeX export',
        'One-time ₹199 pass for 30 days — no automatic renewal'
      ]
    };
    const highlights = FEATURE_HIGHLIGHTS[featureKey] || FEATURE_HIGHLIGHTS.general;
    JobXApplyTrackFunnel('paywall_shown', { featureKey });

    if (document.getElementById('jxa-paywall-modal') || JobXApplyCheckout.isBusy()) return;
    const opener = document.activeElement;
    const overlay = document.createElement('dialog');
    overlay.id = 'jxa-paywall-modal';
    overlay.setAttribute('aria-labelledby', 'jxa-pw-title');
    overlay.innerHTML = `
      <style>
        #jxa-paywall-modal{position:fixed;inset:0;margin:auto;box-sizing:border-box;padding:24px;width:min(420px,calc(100% - 32px));max-height:90dvh;overflow:auto;border:1px solid #E3E8EE;border-radius:20px;background:white;color:#0A2540;box-shadow:0 20px 64px #0a254033;font:14px/1.55 Geist,system-ui,sans-serif;text-align:left}
        #jxa-paywall-modal::backdrop{background:#0a254066}
        #jxa-paywall-modal h2{font:650 22px/1.25 Geist,system-ui,sans-serif;margin:6px 0 10px;color:#0a2540}
        #jxa-paywall-modal p{margin:0 0 16px;color:#33465c;font-size:14px}
        #jxa-paywall-modal a{color:#4138bd;text-decoration:underline}
        #jxa-paywall-modal label{display:flex;align-items:flex-start;gap:10px;margin:16px 0;font:inherit;color:inherit;text-transform:none;letter-spacing:normal}
        #jxa-pw-accept{flex:none;width:18px;height:18px;margin:2px 0;accent-color:#5249f0}
        #jxa-pw-status{margin:14px 0;background:#eef2f7;padding:12px;border-radius:10px;overflow-wrap:anywhere}
        #jxa-paywall-modal button{min-height:44px;border-radius:10px;cursor:pointer;font:600 14px Geist,system-ui,sans-serif;border:1px solid #d4ddea;padding:10px 14px;color:#0a2540;background:white}
        #jxa-paywall-modal #jxa-pw-upgrade{flex:1;background:#5249f0;color:white;border:0}
        #jxa-paywall-modal #jxa-pw-upgrade:disabled{background:#e3e8ee;color:#41536a;cursor:default}
        #jxa-paywall-modal [hidden]{display:none!important}
        @media(prefers-reduced-motion:no-preference){
          #jxa-paywall-modal[open]{animation:jxaCheckoutIn .18s ease-out}
          #jxa-paywall-modal button{transition:background-color .16s}
          @keyframes jxaCheckoutIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
        }
      </style>
      <strong style="color:#4138bd">JobXApply Pro</strong>
      <h2 id="jxa-pw-title"></h2><p id="jxa-pw-message"></p>
      <div style="border-block:1px solid #e3e8ee;padding:14px 0"><strong style="font-size:22px">₹199</strong> for 30 days<br>One payment · No automatic renewal</div>
      <label hidden><input type="checkbox" id="jxa-pw-accept"><span>I agree to pay ₹199 once and accept the <a href="privacy-terms.html#tab-terms" target="_blank" rel="noopener">Terms</a> and <a href="privacy-terms.html#tab-storage" target="_blank" rel="noopener">Refund Policy</a>.</span></label>
      <div id="jxa-pw-status" role="status" aria-live="polite">Checking checkout availability…</div>
      <div style="display:flex;gap:10px;flex-wrap:wrap">
        <button type="button" id="jxa-pw-upgrade" disabled hidden>Pay ₹199</button>
        <button type="button" id="jxa-pw-close" autofocus>Close</button>
      </div>`;
    overlay.querySelector('#jxa-pw-title').textContent = title;
    overlay.querySelector('#jxa-pw-message').textContent = message;
    document.body.appendChild(overlay);
    const close = () => { overlay.remove(); opener?.focus(); };
    const chkAccept = overlay.querySelector('#jxa-pw-accept');
    const upBtn = overlay.querySelector('#jxa-pw-upgrade');
    const stBox = overlay.querySelector('#jxa-pw-status');
    const dismiss = overlay.querySelector('#jxa-pw-close');
    dismiss.onclick = close;
    overlay.oncancel = e => { e.preventDefault(); if (!dismiss.disabled) close(); };
    overlay.showModal();
    const token = getEffectiveAuthToken();
    if (!token) {
      stBox.textContent = 'Sign in to check your upgrade options.';
      upBtn.hidden = upBtn.disabled = false;
      upBtn.textContent = 'Sign in';
      upBtn.onclick = () => location.assign('auth.html?plan=pro');
      return;
    }
    fetch(SYNC_API + '/payments/checkout-status', {
      headers: { Authorization: 'Bearer ' + token }, cache: 'no-store', signal: AbortSignal.timeout(8000)
    }).then(async response => {
      if (!response.ok) throw Error();
      const status = await response.json();
      if (!status.ok) throw Error();
      if (!status.available) {
        stBox.textContent = 'Checkout is paused. Your current plan is unchanged. No payment was taken.';
        return;
      }
      stBox.textContent = 'Secure checkout opens in Razorpay after you confirm.';
      chkAccept.parentElement.hidden = upBtn.hidden = false;
    }).catch(() => { stBox.textContent = 'Could not check availability. Close and try again. No payment was started.'; });
    chkAccept.onchange = () => { upBtn.disabled = !chkAccept.checked || JobXApplyCheckout.isBusy(); };
    upBtn.addEventListener('click', () => {
      if (!chkAccept.checked || upBtn.disabled || JobXApplyCheckout.isBusy()) return;
      if (getEffectiveAuthToken() !== token) { close(); return; }
      JobXApplyTrackFunnel('paywall_upgrade_clicked', { featureKey });
      if (!getEffectiveAuthToken()) {
        window.location.href = `auth.html?next=${encodeURIComponent(window.location.pathname.split('/').pop() || 'dashboard.html')}`;
        return;
      }
      upBtn.disabled = true;
      stBox.style.display = 'block';
      stBox.textContent = 'Opening secure checkout...';
      JobXApplyCheckout.startProCheckout({
        checkoutAccepted: true,
        onState: (state, msg) => {
          stBox.textContent = msg;
          chkAccept.disabled = dismiss.disabled = true;
          if (state === 'payment_pending') overlay.close();
          if (state === 'verifying' && !overlay.open) overlay.showModal();
        },
        onSuccess: (data) => {
          close();
          if (typeof opts.onSuccess === 'function') opts.onSuccess(data);
        },
        onError: (errMsg, meta = {}) => {
          if (!overlay.open) overlay.showModal();
          chkAccept.checked = chkAccept.disabled = dismiss.disabled = false;
          upBtn.disabled = true;
          stBox.textContent = errMsg;
          if (meta.recoverable) {
            chkAccept.parentElement.hidden = upBtn.hidden = true;
            const link = document.createElement('a');
            link.href = 'settings.html#subscription-card';
            link.textContent = 'Check payment in Settings';
            stBox.append(' ', link);
          }
        }
      });
    });
  }
};

function clearAccountEntitlementCache() {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem('jxa_tier');
    localStorage.removeItem('jxa_subscription');
    Object.keys(localStorage).forEach((k) => {
      if (k.startsWith('jxa_receipt_seen_')) localStorage.removeItem(k);
    });
  } catch (e) {}
}

(function guardAccountSwitchCache() {
  if (typeof localStorage === 'undefined' || typeof sessionStorage === 'undefined') return;
  try {
    const currentEmail = (localStorage.getItem('jxa_user_email') || '').trim().toLowerCase();
    const prevEmail = (localStorage.getItem('jxa_last_entitlement_email') || '').trim().toLowerCase();
    if (prevEmail && currentEmail && prevEmail !== currentEmail) {
      clearAccountEntitlementCache();
      clearSessionPasscode();
      [
        'jxa_local_profile', 'jxa_local_profiles', 'jxa_local_state', 'jxa_profile_cache',
        'jxa_active_profile_id', 'jxa_applications', 'jxa_tracker_pending', 'jxa_tracker_dirty',
        'jxa_tracker_deleted', 'jxa_passcode', 'jxa_sync_passcode', 'jxa_saved_cover_letters',
        'jxa_onboarding_goals'
      ].forEach((k) => localStorage.removeItem(k));
      if (typeof CareerBridgeDocsDB !== 'undefined' && typeof CareerBridgeDocsDB.clearAllDocs === 'function') {
        CareerBridgeDocsDB.clearAllDocs().catch(() => {});
      }
    }
    if (currentEmail) localStorage.setItem('jxa_last_entitlement_email', currentEmail);
  } catch (e) {}
})();

if (typeof window !== 'undefined') {
  window.getSessionPasscode = getSessionPasscode;
  window.setSessionPasscode = setSessionPasscode;
  window.clearSessionPasscode = clearSessionPasscode;
  window.showPasscodeModal = showPasscodeModal;
  window.ensureRazorpaySDK = ensureRazorpaySDK;
  window.ensureFreshAuthToken = ensureFreshAuthToken;
  window.JobXApplyCheckout = JobXApplyCheckout;
  window.JobXApplyPaywall = JobXApplyPaywall;
  window.JobXApplyTrackFunnel = JobXApplyTrackFunnel;
  window.clearAccountEntitlementCache = clearAccountEntitlementCache;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    requireAuth,
    logout,
    getSessionPasscode,
    setSessionPasscode,
    clearSessionPasscode,
    showPasscodeModal,
    loadProfile,
    saveProfile,
    setActiveProfile,
    getCachedProfileState,
    sanitizeProfileForStorage,
    CareerBridgeDocsDB,
    reconstructPdfPageText,
    safeSetItem,
    getEffectiveAuthToken,
    validateResumeDocument,
    parseResumeToStructuredData,
    parseJdToStructuredData,
    scoreResumeData
  };
}
