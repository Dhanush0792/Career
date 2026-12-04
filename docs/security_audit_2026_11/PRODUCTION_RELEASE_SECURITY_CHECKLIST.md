# Production Release Security Checklist & Zero-Cost Incident Response Runbook

## 1. Release Gate Checklist

### Public Website & Free Beta Gate (`NO-GO` until checked)
- [ ] `F-01`: `isAuthorizedAppOrigin()` restricted to exact `https://jobxapply.netlify.app` (and `extension/background.js` tab URL check uses exact `URL.origin`).
- [ ] `F-02`: CORS origin reflection removed from `/api/events` and `/api/admin/database/backup` (`sync-server.js`).
- [ ] `F-03`: PG `getUserBy*` returns `status`; suspended users blocked in `loginUser`, `loginAdmin`, and SSE `/api/events`.
- [ ] `F-04`: `NODE_ENV=production` fails closed (`503`) if PostgreSQL is unavailable.
- [ ] `F-06`: `auth.html?redirect=` validates same-origin relative paths only.
- [ ] `F-07`, `F-08`, `F-09`: Remove `window` token/passcode broadcasts; clear `sb-*-auth-token` on logout; remove client-side `jxa_role` trust.
- [ ] `F-10`, `F-11`: Escape `innerHTML` in `admin/portal-maps.html` & `extension/content.js`; block password/hidden/payment autofill.
- [ ] `F-12`, `F-13`: Catch malformed `Host` / `new URL()` errors (`400`); fix maintenance mode `verifyAuthToken` `ReferenceError`.
- [ ] `F-21`, `F-23`: Rebuild `frontend/jobxapply-extension.zip` from `extension/`; add SRI hashes to CDN scripts.

### Public Paid Launch Gate (`NO-GO` until checked)
- [ ] All Free Beta items above verified.
- [ ] `F-05`, `F-16`: `preview: true` and unauthenticated quota bypasses closed.
- [ ] `F-19`, `F-22`, `F-24`, `F-30`: Admin `/tier` synced with `subscription_entitlements`; feedback magic-byte validation added; `RESEND_API_KEY` verified; receipt email properties fixed.
- [ ] `PG-01`: `node backend/pg-integration-test.js` executed and passed against `TEST_DATABASE_URL` + Supabase RLS verified under `anon` / `authenticated` roles.
- [ ] `RZP-01`: One controlled ₹199 Live Mode Razorpay purchase + webhook + email receipt + extension sync verified end-to-end.

---

## 2. Zero-Cost Incident Response Procedure

1. **Contain Immediately (0–15 min)**:
   - **Disable Paid Checkout**: Set `ENABLE_PUBLIC_CHECKOUT=false` in Render environment variables and restart service.
   - **Enable Maintenance Mode**: Set `maintenance.active = true` via Admin CMS (once `F-13` is fixed) or temporarily block traffic at Netlify/Render.
2. **Revoke & Rotate Compromised Credentials**:
   - Rotate `JWT_SECRET`, `SUPABASE_JWT_SECRET`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `RESEND_API_KEY`, and Supabase DB password in their respective dashboards.
   - Rotating `JWT_SECRET` immediately invalidates all local JWT sessions.
3. **Preserve Evidence**:
   - Export Render logs, `admin_audit_logs`, `webhook_events`, and `payment_orders` before mutating records.
4. **Remediate, Verify & Restore**:
   - Patch root cause, add regression test, verify locally against `TEST_DATABASE_URL`, deploy to Render/Netlify, and re-enable services.
5. **User Notification**:
   - If PII, tokens, or payment metadata were exposed, notify affected users via Resend (`SUPPORT_EMAIL`) detailing impact and recommended password/passcode rotation.
