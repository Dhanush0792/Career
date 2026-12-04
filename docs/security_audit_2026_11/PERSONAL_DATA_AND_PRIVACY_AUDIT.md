# Personal Data & Privacy Audit

## 1. Personal Data Inventory & Data-Flow Map

| Data Category | Fields Collected | Storage Locations | Transmission Paths |
|---|---|---|---|
| **Identity & Contact** | `fullName`, `firstName`, `lastName`, `email`, `alternativeEmail`, `phone`, `phoneCode`, `dob`, `fatherName`, `motherName`, `address`, `city`, `state`, `country`, `pincode` | PG `users`, `userdata.profile`, `localStorage`, `chrome.storage.local` | Web ↔ Render API ↔ Extension (`background.js`/`content.js`) |
| **Career, Academics & Docs** | `edu10_*`, `edu12_*`, `eduGrad_*`, `eduPG_*`, `eduMasters_*`, `eduPhD_*`, `experienceList`, `projectsList`, `skillsList`, `uploadedDocs` (base64 resumes/marksheets) | PG `userdata.profile` (optional AES-GCM `encryptedBlob` when user sets Sync Passcode), `chrome.storage.local` | Web → Render `/api/profile`; Extension → Job Portals (on autofill) |
| **Compensation & Compliance** | `currentSalary`, `currentFixedSalary`, `expectedSalary`, `workAuthStatus`, `requireSponsorship`, `visaType`, `genderIdentity`, `disabilityStatus`, `veteranStatus`, `raceEthnicity` | PG `userdata.profile`, `chrome.storage.local` | Web → Render `/api/profile`; Extension → Job Portals |
| **Auth & Security** | `passwordHash` (bcrypt), `passcodeHash` (SHA-256), `jxa_token`, `jxa_refresh_token`, `jxa_passcode` | PG `users`; `localStorage` (`jxa_*`, `sb-*-auth-token`); `chrome.storage.local` | HTTPS Bearer JWT; **`window` CustomEvents (`F-07`)** |
| **Payment & Feedback** | `payment_orders`, `payments` (`razorpay_payment_id`, `method`), `payment_receipts`, `feedbacks` (`reporterName`, `reporterEmail`, `screenshots`) | PG payment tables & `feedbacks`; `admin_audit_logs` | Render ↔ Razorpay; Contact Form → Render `/api/feedback` |

---

## 2. Privacy Controls & Confirmed Gaps

### Verified Controls
- **Data Export & Deletion**: `GET /api/profile/export` and `DELETE /api/profile` allow authenticated users to export or purge their account data.
- **No Third-Party Ad Trackers**: Analytics (`POST /api/analytics/event`) are first-party only; `admin/database/backup` calls `redactSensitiveUserData()`.
- **Admin Password/Passcode Redaction**: `GET /api/admin/users` strips `passwordHash` and `passcodeHash`.

### Confirmed Privacy Failures
1. **`F-01` [CRITICAL] Cross-Origin Profile Exfiltration via Extension**:
   - `extension/content.js:1586-1615` (`isAuthorizedAppOrigin`) trusts any `.netlify.app`, `.vercel.app`, `.onrender.com`, `.github.io`, or URL containing `jobxapply`/`careerhub`/`careerbridge`. Any attacker page on those hosts can dispatch `jobxapply:requestExtensionProfile` and receive the user's decrypted Master Profile (including PII, phone, address, CTC, and resumes).
2. **`F-07` [HIGH] `window` Broadcast of Token, Passcode & Decrypted Profile**:
   - `frontend/shared-shell.js:423-428, 1140-1152` and `frontend/dashboard.html:743-745` broadcast raw `token`, `email`, `passcode`, and decrypted profile objects on `window` via `CustomEvent`s.
3. **`F-02` [HIGH] Credentialed CORS Reflection on `/api/admin/database/backup` & `/api/events`**:
   - Untrusted origins are reflected with `Access-Control-Allow-Credentials: true` (`backend/sync-server.js:1909-1910, 2437-2442`).
4. **`F-11` [HIGH] Password Field Autofill & Hidden Input Exposure**:
   - `extension/content.js` autofills `portalpassword` with a predictable pattern (`JobXApply@${company}2026!`) and does not guard against hidden inputs in Phase 1.
5. **Privacy Policy vs. Implementation Note**:
   - `frontend/privacy-terms.html` describes zero-knowledge client-side encryption with a Sync Key; however, when no Sync Passcode is configured (the default for OAuth/standard users), `userdata.profile` is stored as plaintext JSON in PostgreSQL (`db.js`), and when configured, `jxa_passcode` is persisted in `localStorage` (`F-32`). Users should be accurately informed of this distinction.
