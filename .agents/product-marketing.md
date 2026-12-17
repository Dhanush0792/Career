# JobXApply — Authoritative Product Marketing Context

**Last Verified:** 2026-12-16
**Source of Truth:** `backend/plan-catalog.js` (`PLAN_VERSION = 2026-11-v3`), `backend/resume-engine.js`, `extension/content.js`, `frontend/privacy-terms.html`, `frontend/about.html`.

---

## 1. Product Identity & Core Promise
- **Product:** JobXApply (operated under the MissionHouse brand).
- **One-Liner:** Apply without repeating yourself.
- **Category:** Career automation & job application workspace (browser extension + profile + resume/cover-letter studio + ATS keyword checker + application tracker).
- **Explicit Boundaries (Never Violate in Copy):**
  - **Manual submission:** JobXApply fills supported fields and highlights fields that need review; the user always reviews and submits manually.
  - **Deterministic engines (No external LLM):** Resume rendering, ATS keyword/section scoring, and cover-letter generation use deterministic rules, keyword/taxonomy matching, and LaTeX-derived templates—never external LLM APIs or fabricated claims.
  - **Advisory scores only:** ATS compatibility scores and Salary Benchmark ranges are directional estimates, not employer ATS guarantees or live market feeds.
  - **Google-only OAuth:** Sign-in uses Google OAuth via Supabase, with optional client-side AES-GCM encryption for sensitive fields.
  - **No auto-renewal:** Pro is a one-time ₹199 / 30-day prepaid pass. Public checkout stays disabled pending owner approval.

---

## 2. Target Audiences (Dual ICP)
1. **Track A — India Students, Freshers & Government Exam Aspirants:**
   - Applying across Naukri, LinkedIn, Internshala, Wellfound, and Indian exam portals (SSC CGL, IBPS PO).
   - High sensitivity to subscription traps; values ₹0 unlimited autofill, exam photo/signature resizer, and ₹199 prepaid sprint pass.
2. **Track B — Early-to-Mid Tech & Knowledge Workers (India + Global):**
   - Applying across Workday, Greenhouse, Lever, Ashby, LinkedIn, and Indeed.
   - Values multi-step form mapping, tailored ATS keyword matching, LaTeX (`.tex`) export, and unified application tracking.

---

## 3. Authoritative Plan Catalog (`backend/plan-catalog.js`)
- **Free Plan (`₹0` forever, no credit card):**
  - Unlimited job application autofill across supported portals
  - Unlimited Application Tracker & existing document attachment
  - 10 ATS / JD keyword matches per 30-day period
  - 5 Resume PDFs & 5 Cover Letters per 30-day period (max 2 JD-tailored each)
  - Up to 2 saved resume drafts
  - **12 Resume templates** (`F01`, `E01`, `J01–J10`) & **1 Cover Letter template** (`01`)
  - Cloud profile sync
- **Pro Plan (`₹199` for 30 days — one-time prepaid, no auto-renewal):**
  - Everything in Free (unlimited autofill & tracking)
  - Unlimited ATS / JD matches, Resume PDFs, and Cover Letters
  - Up to 25 saved resume drafts
  - **All 16 Resume templates** (`F01–F03`, `E01–E03`, `J01–J10`) & **All 10 Cover Letter templates** (`01–10`)
  - Editable LaTeX (`.tex`) resume export & advanced tracker analytics

---

## 4. Supported Portals & Browser Extension
- **Dedicated Portal Adapters (`extension/content.js`):** LinkedIn, Naukri, Wellfound, Indeed, Greenhouse, Lever, Workday, Ashby.
- **Heuristic Fallback & Known Portals:** iCIMS, SmartRecruiters, Internshala, Taleo, Freshteam, Glassdoor, Monster, Rippling, BambooHR, plus generic career forms.
- **Desktop Browser Requirement:** Autofill extension runs on desktop Chromium browsers (Chrome, Edge, Brave, Opera). Mobile browsers use web tools (profile, ATS checker, resume/cover-letter studio, resizer).
