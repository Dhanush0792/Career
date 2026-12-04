# JobXApply — Owner Action Checklist

> **Note:** Already-completed items (Render core env vars, Supabase PostgreSQL connection, 2 Razorpay Test Mode transactions, Google Search Console, Bing Webmaster Tools, and UptimeRobot) are excluded below.

---

## 1. Mandatory Before Production Deployment

### 1.1 Commit & Push Verified Changes to GitHub
- **Why:** Deploys all security, analytics, SEO, copy, and Edge-first UI updates to Render & Netlify.
- **Commands (run from `d:\Projects\CareerBridge`):**
  ```bash
  git status
  git add backend/ frontend/ extension/manifest.json scripts/ docs/
  git commit -m "feat(launch): security hardening, analytics, SEO/GEO assets, Edge release prep"
  git push origin main
  ```
- **Cost:** Free.

### 1.2 Run Real PostgreSQL Integration Test (`TEST_DATABASE_URL`)
- **Why:** Verifies all 14 Supabase PostgreSQL tables, RLS policies, atomic tracker saves, and concurrent quota locks against real PostgreSQL.
- **Where:** Use an isolated Supabase branch/test database (never run test cleanup on live customer tables).
- **Command:**
  ```powershell
  $env:TEST_DATABASE_URL="postgresql://..."
  node backend/pg-integration-test.js
  ```
- **Expected Result:** All assertions pass (`exit 0`).

---

## 2. Mandatory Before Microsoft Edge Add-ons Publication

### 2.1 Manual Live Portal QA (Desktop Microsoft Edge)
- **Why:** Confirm real-world autofill & PDF upload behavior on live portals before public store review.
- **How:** Open `edge://extensions` -> Enable Developer Mode -> Load unpacked from extracted `backend/jobxapply-edge-extension.zip`, then test (without submitting real applications) on LinkedIn Easy Apply, Workday, Greenhouse, Lever, Naukri, and Indeed.

### 2.2 Submit to Microsoft Edge Add-ons (Free)
- **URL:** https://partner.microsoft.com/en-us/dashboard/microsoftedge/overview
- **Package:** Upload `backend/jobxapply-edge-extension.zip`.
- **Assets Needed:** 2–4 real `1280x800` screenshots of the extension side panel & autofill in action + store text from `docs/JOBXAPPLY_EXTENSION_RELEASE_REPORT.md`.
- **Cost:** Free ($0).

### 2.3 Configure `ALLOWED_EXTENSION_IDS` on Render After Approval
- **URL:** https://dashboard.render.com -> Service -> **Environment**
- **Variable:** `ALLOWED_EXTENSION_IDS=<published-edge-extension-id>`
- **Why:** Locks production extension CORS/API access strictly to your published extension ID.

---

## 3. Mandatory Before Accepting Public Payments (`ENABLE_PUBLIC_CHECKOUT=true`)

1. **Confirm Webhook Delivery in Render Logs:** Trigger 1 Test Mode checkout via `TEST_CHECKOUT_EMAILS` and verify `POST /api/payment/webhook` logs `status=processed` (HTTP 200).
2. **Controlled Live Mode Verification (Founder Only):**
   - Keep `ENABLE_PUBLIC_CHECKOUT=false`.
   - Switch Render `RAZORPAY_KEY_ID` (`rzp_live_...`), `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` to Live Mode keys.
   - Set `LIVE_CHECKOUT_EMAILS=<your-verified-google-email>`.
   - Complete 1 real ₹199 Pro Pass purchase and confirm receipt + Supabase `payment_receipts` + extension Pro sync.
3. **Enable Public Checkout:** Clear `LIVE_CHECKOUT_EMAILS` and set `ENABLE_PUBLIC_CHECKOUT=true` on Render.

---

## 4. Post-Deploy Search Discoverability & Optional Enhancements

- **IndexNow Ping (Post-Deploy, Free):** Run `node scripts/submit-indexnow.js --live` once after Netlify finishes deploying the new sitemap & 3 blog articles.
- **Google Search Console / Bing Check:** Verify the 3 new `/blog-*.html` URLs and `llms-full.txt` return HTTP 200 and get indexed.
- **Optional — Transactional Email (Resend Free Tier, $0 up to 3,000/mo):** Sign up at https://resend.com, verify your sending domain, and add `RESEND_API_KEY` + `EMAIL_FROM` on Render to email Pro receipts & support notifications automatically.
- **Optional — Bot Protection (Cloudflare Turnstile, Free):** Create a widget at https://dash.cloudflare.com -> Turnstile, and add `TURNSTILE_SECRET_KEY` on Render if registration/contact spam occurs.
- **Later Phase — Chrome Web Store ($5 one-time fee):** Submit `backend/jobxapply-extension.zip` to Chrome Web Store after validating early Edge user feedback, then append the Chrome ID to `ALLOWED_EXTENSION_IDS` (comma-separated).
