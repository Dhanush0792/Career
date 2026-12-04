# Business Logic & Payment Security Report

## 1. Payment Architecture Verification (`payment-service.js`, `plan-catalog.js`, `db.js`)

### Verified Controls (PASS in Mocked/Local Scope)
- **Authoritative Server Pricing (`plan-catalog.js`)**: `₹199` (`19900` paise INR), 30-day `one_time_prepaid`, `autoRenew: false`. Client-supplied `amount` or `currency` mismatches are rejected with HTTP 400.
- **HMAC & Gateway Verification (`payment-service.js:322-375`)**: Constant-time `crypto.timingSafeEqual` for checkout signatures and raw-body webhooks; fetches authoritative payment & order status from Razorpay API and requires `status === "captured"`.
- **Concurrency & Idempotency**: Uses `FOR UPDATE` row locks in `withPaymentTransaction`, `UNIQUE(environment, razorpay_payment_id)` on `payments`, and `UNIQUE(environment, event_id)` on `webhook_events`.
- **Environment & Allowlist Isolation**: Composite PK `(user_id, environment)` on `subscription_entitlements` isolates Test Mode from Live Mode; `TEST_CHECKOUT_EMAILS` enforces `user.emailVerified === true`.
- **Refund Handling**: Full refund of sole purchase revokes Pro; partial refund or full refund of historical purchase preserves active Pro.

---

## 2. Confirmed Business Logic & Payment Findings

### `F-05` [HIGH] Free-Tier Monthly Quota Bypass via `preview: true`
- **Location:** `backend/sync-server.js:2989-3000, 3255-3266`
- **CWE:** CWE-840 (Business Logic Errors)
- **Evidence:** Both `POST /api/resume/generate` and `POST /api/cover-letter/generate` skip `entitlementService.reserveUsage()` whenever `payload.preview === true`, yet still compile and return the **full, unwatermarked LaTeX document**. Any Free user can set `preview: true` to bypass the 2/month export limit indefinitely.
- **Remediation:** Require quota reservation for full document generation regardless of `preview`, or restrict `preview: true` to a truncated/watermarked preview without full LaTeX export.

### `F-16` [MEDIUM] Anonymous Bypass of Free-Tier Monthly Quotas
- **Location:** `backend/sync-server.js:2765-2775, 2962-3000, 3217-3275`
- **CWE:** CWE-840
- **Evidence:** Unauthenticated `POST /api/resume/generate` and `POST /api/cover-letter/generate` (template `01`) requests are subject only to 10/hour IP rate limits (`:resume-anon`, `:cover-letter-anon`) and never consume monthly quotas, letting Free users log out or call the API without an `Authorization` header to bypass the 2/month limit.

### `F-19` [MEDIUM] Admin `/tier` & `PUT /profile` Desync from `subscription_entitlements`
- **Location:** `backend/sync-server.js:1990, 2515`
- **CWE:** CWE-840
- **Evidence:** Updating a user's tier via `POST /api/admin/users/:id/tier` or `PUT /api/admin/users/:id/profile` only updates `users.tier` without updating `subscription_entitlements`. Because `getEffectiveEntitlement` (`payment-service.js:440`) reads `subscription_entitlements` first, any user with an existing `expired` or `refunded` entitlement row remains `free` even after an admin sets their tier to `pro`.

### `F-28` [LOW] Missing Per-User Rate Limit on `/api/create-order` & `/api/payment/reconcile`
- **Location:** `backend/sync-server.js:3362-3439`
- **Evidence:** No per-user rate limit on order creation or reconciliation (which issues up to 10 Razorpay API fetches per call).

### `F-30` [LOW] Receipt Email Property Mismatch
- **Location:** `backend/sync-server.js:3406-3412`
- **Evidence:** `sendProActivationReceipt` reads `result.receipt?.receiptNumber` (actual field is `receiptId`) and `result.expiresAt` (actual field is `result.subscription?.expiresAt`), causing receipt emails to omit the receipt ID and expiry date.

### `F-04` / Test-vs-Live Verification Boundary
- **Blocked Scope**: All 39 tests in `payment-test-suite.js` used `createMockRzp` and in-memory transactions. Real Supabase PostgreSQL `FOR UPDATE` locks (`pg-integration-test.js`) and live Razorpay Test/Live Mode webhook deliveries remain **BLOCKED** pending `TEST_DATABASE_URL` and owner-supervised checkout testing.
