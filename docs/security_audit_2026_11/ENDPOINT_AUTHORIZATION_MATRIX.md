# Endpoint Authorization Matrix

**Roles Evaluated:**
- `Visitor` (Unauthenticated)
- `Free` (Authenticated, `role='user'`, `tier='free'`)
- `Pro` (Authenticated, `role='user'`, `tier='pro'`)
- `Suspended` (Authenticated token, `status='suspended'`)
- `Admin` (Authenticated, `role='admin'`)

| Endpoint | Method | Visitor | Free | Pro | Suspended | Admin | Enforced Status & Gaps |
|---|---|---|---|---|---|---|---|
| `/health`, `/api/health`, `/api/plans`, `/api/cms`, `/api/maps` | GET | Allow | Allow | Allow | Allow | Allow | **PASS** — Public metadata |
| `/api/status` | GET | Allow | Allow | Allow | Allow | Allow | **FAIL (`F-27`)** — Leaks `pgInitError`, `totalUsers` |
| `/api/auth/register`, `/api/auth/login` | POST | Allow | Allow | Allow | **Should Deny** | Allow | **FAIL (`F-03`)** — `loginUser`/`loginAdmin` ignore `status='suspended'` |
| `/api/profile`, `/api/profile/export`, `/api/tracker` | GET/POST | 401 | Own Only | Own Only | **401 (Broken in PG)** | Own Only | **FAIL (`F-03`)** — PG `getUserById`/`getUserByEmail` omit `status` |
| `/api/profile` | DELETE | 401 | Own Only | Own Only | 401 (Broken in PG) | Own Only | **PASS** for IDOR; **FAIL (`F-03`)** for suspended check |
| `/api/resume/generate`, `/api/cover-letter/generate` | POST | **Allow (10/hr)** | 2/mo (Bypassable) | Unlimited | 401 (Broken in PG) | Unlimited | **FAIL (`F-05`, `F-16`)** — `preview: true` & anonymous bypass quotas |
| `/api/ats/analyze` | POST | Basic | Basic | Full | 401 (Broken in PG) | Full | **PASS** — Server enforces basic vs full |
| `/api/subscription`, `/api/usage` | GET | 401 | Own Only | Own Only | 401 (Broken in PG) | Own Only | **PASS** — Scoped to `activeUser.id` |
| `/api/usage/autofill/*` | POST | 401 | Own (10/mo) | Own (Unlim) | 401 (Broken in PG) | Own (Unlim) | **PASS** — Atomic `FOR UPDATE` reservation |
| `/api/create-order`, `/api/verify-payment`, `/api/payment/reconcile` | POST | 401 | Own Only | Own Only | 401 (Broken in PG) | Own Only | **PASS** for ownership; **PARTIAL (`F-28`)** lacks per-user rate limit |
| `/api/payment/webhook` | POST | HMAC Only | HMAC Only | HMAC Only | HMAC Only | HMAC Only | **PASS** — Raw-body `timingSafeEqual` HMAC |
| `/api/feedback` | POST | Allow | Allow | Allow | Allow | Allow | **PARTIAL (`F-22`)** — No image magic-byte check |
| `/api/events` (SSE) | GET | 401 | Ticket | Ticket | **Broken** | Ticket | **FAIL (`F-02`, `F-03`)** — CORS origin reflection + missing suspended check |
| `/api/admin/*` (stats, users, grants, payments, feedback, etc.) | GET/POST/PUT/DEL | 401 | 403 | 403 | 403 | Allow | **FAIL (`F-02`, `F-19`)** — Backup CORS reflection; missing body caps; `/tier` desync |
| `/api/maps` | POST | 401 | 403 | 403 | 403 | Allow | **PASS** (Backend); **FAIL (`F-10`)** DOM XSS in `admin/portal-maps.html` |
