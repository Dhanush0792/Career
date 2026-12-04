# System Architecture & STRIDE Threat Model

## 1. Reconstructed Architecture & Trust Boundaries

```mermaid
flowchart TB
    subgraph Untrusted ["Untrusted Zone"]
        VIS["Public Visitor / Attacker"]
        PORTALS["Third-Party Job Portals & Malicious Sites (<all_urls>)"]
    end

    subgraph Client ["Client Surfaces (Netlify + Browser Extension)"]
        WEB["Static Frontend (frontend/*.html)\nshared-shell.js, public-nav.js, payment-receipt.js"]
        ADM["Admin Console (frontend/admin/*.html)\nadmin-shell.js"]
        EXT_CS["Extension Content Script (content.js)\nInjected into <all_urls>"]
        EXT_BG["Extension Service Worker (background.js)\npopup.js, sidepanel.js"]
    end

    subgraph Backend ["Node.js API Server (Render: sync-server.js)"]
        AUTH["auth-handler.js\nJWT HS256 / Supabase JWT / Passcode"]
        BIZ["payment-service.js + entitlement-service.js\nplan-catalog.js"]
        DOC["LaTeX Template Substitution\n& Feedback Handler"]
    end

    subgraph Data ["Persistence & External Providers"]
        PG[("Supabase PostgreSQL (15 tables)\nJSON/Memory Fallback if PG down")]
        RZP["Razorpay Gateway"]
        SUPA["Supabase Auth"]
        RESEND["Resend Email API"]
    end

    VIS --> WEB & ADM
    PORTALS <-->|"DOM + CustomEvents (TB-1)"| EXT_CS
    WEB <-->|"window CustomEvents + localStorage (TB-2)"| EXT_CS
    EXT_CS <-->|"chrome.runtime.sendMessage (TB-3)"| EXT_BG
    WEB & ADM & EXT_BG <-->|"HTTPS + Bearer JWT / CORS (TB-4)"| AUTH
    AUTH --> BIZ & DOC
    BIZ <-->|"Parameterized SQL / FOR UPDATE (TB-5)"| PG
    BIZ <-->|"HTTPS + HMAC (TB-6)"| RZP
    WEB <-->|"OAuth"| SUPA
    DOC --> RESEND
```

### Trust Boundaries
- **TB-1 (Hostile Webpages ↔ `extension/content.js`)**: `content.js` runs on `<all_urls>`. Any webpage can dispatch `CustomEvent`s on `window` or craft deceptive form inputs (`type="password"`, hidden inputs). Currently **broken** by `isAuthorizedAppOrigin()` (`F-01`).
- **TB-2 (Frontend Page ↔ Browser Storage / `window`)**: `shared-shell.js` stores `jxa_token`, `jxa_refresh_token`, and `jxa_passcode` in `localStorage` and dispatches them on `window` (`F-07`, `F-32`).
- **TB-3 (`content.js` ↔ `background.js`)**: Extension service worker trusts messages from `content.js` on the same extension ID (`sender.id === chrome.runtime.id`), making `content.js` compromises escalate to `background.js` privileges.
- **TB-4 (Clients ↔ Render Backend)**: Enforced by `getRequestUser()`, rate limiters, and CORS. Currently weakened by `F-02` (CORS reflection on SSE/backup), `F-03` (PG suspended-user omission), and `F-18` (`X-Forwarded-For` spoofing).
- **TB-5 (Backend ↔ PostgreSQL / Fallback JSON)**: In `db.js`, PG failure silently drops into local JSON/in-memory stores for non-payment paths (`F-04`).

---

## 2. STRIDE Threat Model

| Category | Key Threat Identified | Findings |
|---|---|---|
| **S — Spoofing** | Malicious `.netlify.app`/`.vercel.app` site spoofs JobXApply origin to `content.js`; client spoofs `X-Forwarded-For` IP | `F-01`, `F-18` |
| **T — Tampering** | `preview: true` tampers with quota accounting; `user_metadata` email claim spoofing; `auth.html?redirect=` DOM manipulation | `F-05`, `F-06`, `F-14` |
| **R — Repudiation** | Silent `catch (e) {}` blocks in `db.js`; unauthenticated `POST /api/resume/generate` without user audit trail; mock email returning `ok: true` | `F-16`, `F-24`, `F-26` |
| **I — Information Disclosure** | `F-01` profile theft via spoofed origin; `F-02` CORS backup/SSE reflection; `F-07` `window` token/passcode broadcast; `F-27` `pgInitError` | `F-01`, `F-02`, `F-07`, `F-27` |
| **D — Denial of Service** | Uncaught `new URL(req.url, req.headers.host)` process crash; maintenance mode `ReferenceError`; unbounded `loginFailures` / `revokedTokens` maps; unbounded PG pool | `F-12`, `F-13`, `F-17`, `F-26` |
| **E — Elevation of Privilege** | Suspended PG users retain full access; `admin/portal-maps.html` DOM XSS executes in admin context; client-side `jxa_role` trust | `F-03`, `F-09`, `F-10` |

---

## 3. Authoritative Sources of Truth

| Domain | Intended Authoritative Source | Current Gap |
|---|---|---|
| **Identity & Session** | PostgreSQL `users` + `HS256` JWT | PG `getUserBy*` omits `status`; `sb-*-auth-token` survives logout (`F-03`, `F-08`) |
| **Roles** | PostgreSQL `users.role` + `ADMIN_EMAILS` | Frontend `shared-shell.js` & `admin-shell.js` trust `localStorage.jxa_role` (`F-09`) |
| **Pricing & Plans** | `backend/plan-catalog.js` | **Solid** (`₹199 / 30 days`, `one_time_prepaid`) |
| **Subscriptions** | `subscription_entitlements` `(user_id, environment)` | Admin `/tier` & `PUT /profile` only update `users.tier`, desyncing from `subscription_entitlements` (`F-19`) |
| **Usage Quotas** | `usage_counters` + `usage_operations` | Bypassed by `preview: true` and unauthenticated `POST /api/resume|cover-letter/generate` (`F-05`, `F-16`) |
