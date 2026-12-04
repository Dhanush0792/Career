# JobXApply — Database & Payment Verification Report

**Date:** 2026-11-26  
**Authoritative Plan Model:** Free Tier (₹0) & Pro Pass (₹199 one-time for 30 calendar days, no auto-renewal)

---

## 1. Environment & Verification Status

| Component | Local Shell Status | Production (Render) Status | Evidence Classification |
|---|---|---|---|
| `DATABASE_URL` (Supabase PG) | Not set locally | **Set on Render** | Owner-Confirmed |
| `RAZORPAY_KEY_ID` / `SECRET` | Test keys present in `backend/.env` | **Set on Render (Test Mode)** | Owner-Confirmed |
| `RAZORPAY_WEBHOOK_SECRET` | Not in local `.env` | **Set on Render** | Owner-Confirmed |
| `REQUIRE_PG_FOR_PAYMENTS` | Optional locally | **Set on Render** | Owner-Confirmed |
| `TEST_CHECKOUT_EMAILS` | Configurable | **Set on Render** | Owner-Confirmed |
| `ENABLE_PUBLIC_CHECKOUT` | `false` | `false` (Safe Gate Active) | Verified |
| 2× ₹199 Test Mode Checkouts | N/A | Completed & stored in Supabase | **Owner-Verified** |
| `pg-integration-test.js` | **BLOCKED** (no `TEST_DATABASE_URL`) | Pending execution | Blocked Locally |

---

## 2. Payment Security & Integrity Controls Verified (41/41 Mocked + 32/32 Monetization)

- **Fail-Closed Persistence:** `db.assertPaymentPersistenceAvailable()` throws `503` if PostgreSQL is unavailable in production; `/health` and `/api/health` now also return `503` if `NODE_ENV === "production"` and `!db.isPgAvailable()`.
- **Server-Authoritative Pricing:** Client-supplied amounts or currencies are rejected (`400`); orders always use `plan-catalog.js` (`19900` paise INR, 30 days).
- **Signature & Webhook Security:** Constant-time HMAC-SHA256 verification (`crypto.timingSafeEqual`), raw body verification on `/api/payment/webhook`, idempotent event tracking (`webhook_events`), and replay protection.
- **Test vs. Live Environment Isolation:** Composite PKs/indexes scoped by `environment` (`test` vs `live`) on `payment_orders`, `payments`, `subscription_entitlements`, and `usage_counters`.
- **Refund & Expiration Logic:** Full/partial refund handling preserves unrelated active purchases; expired entitlements automatically enforce Free tier quotas.
- **Non-Blocking Receipt Emails:** `emailService.sendProActivationReceipt()` runs asynchronously after fulfillment and never reverses a payment if email fails.

---

## 3. Remaining Database & Payment Verification Steps

1. Run `TEST_DATABASE_URL="<isolated-pg-url>" node backend/pg-integration-test.js` to independently verify all 14 tables, RLS, transaction rollback, and concurrent quota locks against PostgreSQL.
2. Verify Razorpay webhook delivery in Render logs during a Test Mode payment.
3. Before enabling `ENABLE_PUBLIC_CHECKOUT=true`, execute 1 controlled Live Mode ₹199 verification using `LIVE_CHECKOUT_EMAILS=<founder_email>`, confirm `payment_receipts` and `admin_audit_logs`, then clear `LIVE_CHECKOUT_EMAILS`.
