# Owner Action Checklist (Before / During Production Deploy)

1. **Review Local Changes**: Inspect `git status` and `git diff` across `extension/`, `backend/`, `frontend/`, and `scripts/package-extension.js`.
2. **Verify Production Environment Variables (Render)**:
   - Confirm `NODE_ENV=production`
   - Confirm `JWT_SECRET` is set to a strong persistent secret (backend now fails closed on startup if missing in production).
   - Confirm `SUPABASE_JWT_SECRET`, `DATABASE_URL`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, and `TRUST_PROXY=true` (behind Render's proxy) are set.
   - Optionally configure `RESEND_API_KEY` and `EMAIL_FROM` if transactional receipt emails should be active (`email-service.js` now reports `disabled` when unconfigured).
3. **Commit & Push**: Commit verified changes and updated extension ZIPs (`frontend/jobxapply-extension.zip`, `backend/jobxapply-extension.zip`, `backend/jobxapply-edge-extension.zip`).
4. **Post-Deploy Smoke Check**: Verify `https://jobxapply-backend.onrender.com/api/status` returns `{ ok: true, status: "online" }` without `users` or `pgInitError`, and test extension pairing on `https://jobxapply.netlify.app`.
