# JobXApply — Browser Extension Release Report (Microsoft Edge Add-ons First)

**Date:** 2026-11-26  
**Extension Version:** `0.1.0` (Manifest V3)  
**Primary Marketplace Target:** **Microsoft Edge Add-ons** (followed by Chrome Web Store after initial user validation)  
**Release Packages:**
- `backend/jobxapply-edge-extension.zip` (`250,387` bytes — excludes `test-verifier.js` & `mock-profile-data.js`)
- `backend/jobxapply-extension.zip` (`250,387` bytes — identical clean Chromium MV3 bundle)

---

## 1. Compatibility & Manifest Audit

- **Chromium & Edge MV3 Compatibility:** Uses standard `manifest_version: 3`, module `background.js` service worker, `sidePanel` API (supported in Edge 114+ and Chrome 114+), `chrome.storage.local`, `activeTab`, `scripting`, `tabs`, and `contextMenus`.
- **`externally_connectable` Tightened:** Removed `https://*.netlify.app/*` wildcard; restricted to `https://jobxapply.netlify.app/*`, `https://careerhub-app.netlify.app/*`, `http://localhost:*/*`, and `http://127.0.0.1:*/*`.
- **Human-in-the-Loop Safety:** Extension populates forms and attaches PDFs via `DataTransfer` only on user trigger; never auto-submits applications and never bypasses CAPTCHAs or logins.
- **Website Distribution Updated:** `extension-landing.html` and `extension-setup.html` highlight Microsoft Edge as the primary release target, provide manual ZIP install instructions for Chrome/Brave/Opera while store review is pending, and display a clear desktop-only requirement for mobile visitors.

---

## 2. Automated vs. Manual Portal Compatibility Matrix

| Portal | Automated DOM/Unit Tests | Live Manual QA | Supported Capabilities | Known Limitations | Status |
|---|---|---|---|---|---|
| **Lever** | **PASS** (strict barrier + field mapping) | Pending | Name, email, phone, org, location, PDF upload | Custom screening questions vary per company | Automated Pass / Manual Pending |
| **LinkedIn Easy Apply** | **PASS** (JD extraction & ATS match) | Pending | JD capture, multi-step fields, resume attach | Modal DOM changes require periodic selector updates | Automated Pass / Manual Pending |
| **Workday** | **PASS** (JD extraction & aliases) | Pending | Multi-page career fields, compensation | Complex custom dropdowns/iframes may need manual review | Automated Pass / Manual Pending |
| **Greenhouse** | Mapped in `content.js` | Pending | Standard candidate fields & PDF upload | Embedded iframe boards depend on host permissions | Manual Pending |
| **Indeed** | Mapped in `content.js` | Pending | Standard form fields & screening | External redirects vary by employer | Manual Pending |
| **Naukri** | Mapped in `content.js` | Pending | Profile fields, CTC, notice period | Custom React/modal dialogs need manual review | Manual Pending |

---

## 3. Microsoft Edge Add-ons Store Listing Draft

- **Title:** `JobXApply - AI Job Autofill & ATS Resume Checker`
- **Short Description:** `Autofill job application forms from your master career profile with privacy-first local sync and human-in-the-loop review.`
- **Detailed Description:** `JobXApply helps job seekers and students organize one master career profile and populate supported web application forms in a single review step. Features include local AES-GCM encrypted profile sync, side-panel career vault access, PDF resume attachment support, and links to JobXApply's ATS Resume Checker and Resume Builder. Always review all populated fields before submitting any application.`
- **Category:** `Productivity`
- **Privacy Policy URL:** `https://jobxapply.netlify.app/privacy-terms.html`
- **Support URL:** `https://jobxapply.netlify.app/contact.html`
- **Permission Justifications:**
  - `storage`: Stores user's cached career profile and sync state locally (`chrome.storage.local`).
  - `activeTab` & `scripting`: Executes user-triggered autofill actions and file-input attachment on the active job application tab.
  - `sidePanel`: Displays the JobXApply side panel (`Vault`, `Dashboard`, `Track`, `Autofill`) alongside job applications (Edge 114+ compatible, with tab fallback).
  - `tabs` & `contextMenus`: Detects active tab URL to display portal compatibility status and provides right-click autofill triggers.
  - `content_scripts (<all_urls>, document_idle)` & `host_permissions (<all_urls>)`: `jd-extractor.js` and `content.js` run at `document_idle` to detect job application forms across arbitrary employer career subdomains (e.g. `*.myworkdayjobs.com`, `boards.greenhouse.io`, `jobs.lever.co`) and listen for user-triggered autofill commands.

### Concise Manual Live-Portal QA Checklist (Before Edge Store Submission)
- [ ] **LinkedIn Easy Apply:** Verify multi-step modal fields, resume PDF attach, and no auto-submit.
- [ ] **Workday:** Verify multi-page form detection, experience/education fields, and compensation inputs.
- [ ] **Greenhouse:** Verify standard candidate fields, links, and PDF upload.
- [ ] **Lever:** Verify `name` vs `org` isolation, location, and resume upload.
- [ ] **Naukri:** Verify profile fields, CTC, and notice period controls.
- [ ] **Indeed:** Verify desktop form population and custom screening question handling.

---

## 4. Post-Publication Extension ID Configuration

Once Microsoft Edge Add-ons issues your published Extension ID:
1. In **Render Dashboard -> Environment**, set `ALLOWED_EXTENSION_IDS=<your-edge-extension-id>` (comma-separated when Chrome ID is added later).
2. Redeploy/restart Render and verify `chrome-extension://<your-edge-extension-id>` syncs profile + Pro tier status cleanly.
