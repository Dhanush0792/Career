# Secret Management, Supply Chain & Release Artifact Report

## 1. Secret Scanning & Git History

- **Git Tracked Secret Check**: `git ls-files backend/.env` = `0`; `.gitignore` excludes `.env`, `.env.*`, `database/user-registry.json`, `database/users/*`, and state JSONs.
- **Git History Scan**: Checked `git log --all --stat` for `*.env*`, `*secret*`, `*credential*`, `*key*` — **0 committed secret files** found in accessible git history.
- **Confirmed Secret Management Weaknesses**:
  - **`F-07` [HIGH]**: `shared-shell.js:1143-1149` dispatches raw `token` and `passcode` on `window` via `jobxapply:shareAuth`.
  - **`F-15` [MEDIUM]**: `auth-handler.js:16` generates a random ephemeral `JWT_SECRET` if unset rather than failing closed in production (`sync-server.js:41-42` only logs an error).
  - **`F-32` [LOW/MEDIUM]**: `jxa_token`, `jxa_refresh_token`, and `jxa_passcode` are stored in `localStorage` (`shared-shell.js:108-110, 605`; `admin/login.html:243-244`).

---

## 2. Software Bill of Materials (SBOM) & `npm audit`

| Scope | Package | Version | `npm audit` Status | Notes |
|---|---|---|---|---|
| Root (`package.json`) | `http-server` | `^14.1.1` | 0 vulns | Dev/local preview server only |
| Backend (`backend/package.json`) | `ajv` | `^8.12.0` | 0 vulns | JSON schema validator |
| Backend | `bcryptjs` | `^3.0.3` | 0 vulns | Password hashing |
| Backend | `dotenv` | `^17.4.2` | 0 vulns | Env loading |
| Backend | `jsonwebtoken` | `^9.0.3` | 0 vulns | HS256 JWT sign/verify |
| Backend | `pg` | `^8.11.3` | 0 vulns | PostgreSQL client |
| Backend | `razorpay` | `^2.9.8` | 0 vulns | Payment gateway SDK |
| Frontend CDN | `pdf.js` | `2.16.105` | **No SRI (`F-23`)** | Loaded from `cdnjs.cloudflare.com` in `ats-checker.html:54` |
| Frontend CDN | `mammoth.js` | `1.4.8` | **No SRI (`F-23`)** | Loaded from `cdnjs.cloudflare.com` in `ats-checker.html:55` |
| Frontend CDN | `dompurify` | `3.1.6` | **No SRI (`F-23`)** | Loaded from `cdn.jsdelivr.net` in `cover-letter.html:52` |
| Frontend CDN | `supabase-js` | `2.39.8` | **No SRI (`F-23`)** | Loaded from `cdn.jsdelivr.net` in `auth.html`, `auth-callback.html` |
| Frontend CDN | `checkout.razorpay.com/v1/checkout.js` | live | Dynamic gateway script | Expected (gateway-hosted) |

---

## 3. Release Artifact Integrity (`frontend/jobxapply-extension.zip`)

- **`F-21` [MEDIUM]**: `frontend/jobxapply-extension.zip` (served publicly via `/api/extension/download` and Netlify static download) is **out of sync** with `extension/` across **9 files**, including `background.js` (25,687 B in ZIP vs 36,032 B on disk), `content.js` (94,155 B vs 99,670 B), `manifest.json`, `popup.js`, `sidepanel.js`, and `shared.js`. Users downloading the ZIP receive an outdated extension missing recent security, quota, and autofill fixes.

---

## 4. Development Environment & AI Coding Agent Security

- Repository contains no malicious `postinstall` scripts (`backend/package.json` has only `start` and `test`).
- Note: `extension/content.js` and `backend/sync-server.js` contain historical AI-authored comments/shims (such as `isAuthorizedAppOrigin` permissive wildcards and `preview: true` skip paths) that bypassed security invariants, reinforcing the need for strict regression gates before release.
