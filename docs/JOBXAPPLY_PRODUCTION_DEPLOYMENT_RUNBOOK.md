# JobXApply — Production Deployment Runbook

**Date:** 2026-11-26  
**Frontend Host:** Netlify (`https://jobxapply.netlify.app`)  
**Backend Host:** Render (`https://jobxapply-backend.onrender.com`)  
**Database & Auth:** Supabase PostgreSQL & Supabase Auth

---

## 1. Pre-Deployment Verification & Backup

1. Run local automated verification:
   ```bash
   node test/seo-verification.js
   node test/sec-verification.js
   node extension/test-verifier.js
   node backend/test-suite.js
   node backend/monetization-test-suite.js
   node backend/payment-test-suite.js
   node backend/feedback-test-suite.js
   ```
2. Backup Supabase PostgreSQL before any schema/deploy change:
   ```bash
   pg_dump "$DATABASE_URL" --format=custom --no-owner --no-privileges -f jobxapply_pre_launch_$(date +%Y%m%d_%H%M%S).dump
   ```

---

## 2. Deployment Order (Backend First, Then Frontend)

1. **Stage & Push Approved Changes:**
   ```bash
   git add backend/ frontend/ extension/manifest.json scripts/ docs/
   git commit -m "feat(launch): commercial hardening, Edge release prep, analytics, SEO/GEO"
   git push origin main
   ```
2. **Backend Smoke Tests (Render):**
   - `curl -I https://jobxapply-backend.onrender.com/health` -> Expect `HTTP/1.1 200 OK` (`503` if PG unavailable).
   - `curl https://jobxapply-backend.onrender.com/api/status` -> Confirm `pgPersistence: true`, `publicCheckoutEnabled: false`.
3. **Frontend Smoke Tests (Netlify):**
   - Load `https://jobxapply.netlify.app/`, `/ats-checker.html`, `/pricing.html`, `/contact.html`, `/blog.html`, `/llms-full.txt`, `/assets/og-banner.png`.
   - Confirm browser console shows zero CSP errors and `POST /api/analytics/event` returns `200 OK`.
4. **Post-Deploy IndexNow Notification:**
   ```bash
   node scripts/submit-indexnow.js --live
   ```

---

## 3. Emergency Procedures

- **Emergency Payment Disablement:** In Render Dashboard -> Environment, set `ENABLE_PUBLIC_CHECKOUT=false` (and clear `LIVE_CHECKOUT_EMAILS` / `TEST_CHECKOUT_EMAILS`). Render restarts immediately and `/api/create-order` returns `503`.
- **Rollback Procedure:** Revert Render & Netlify to previous commit (`08ab890`). **Never drop** `payments`, `payment_receipts`, `subscription_entitlements`, `refunds`, or `admin_audit_logs`.

## Admin discovery rollout

Deploy the Render backend from the linked `main` branch before checking the Netlify editor. The older backend returns an authentication error for unknown routes. A healthy `/api/health` response alone cannot confirm the discovery publisher is installed.

Confirm Render reports the intended GitHub revision as live. Check that `/api/discovery/llms.txt` and `/api/discovery/llms-full.txt` return HTTP 200 and plain text without authentication, then compare their bodies with the corresponding Netlify paths. Netlify falls back to its bundled discovery files during backend errors or slow startup. A public HTTP 200 during fallback does not establish publication of a newer revision.
