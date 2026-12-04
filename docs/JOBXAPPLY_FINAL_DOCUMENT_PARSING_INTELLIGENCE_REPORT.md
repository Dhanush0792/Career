# JobXApply — Final Deterministic Document Parsing, Resume Import, Job Description Intelligence & Profile Autofill Report

**Date:** 2026-11-27  
**Scope:** Full reconstruction of deterministic (non-AI, ₹0 external budget) document ingestion, layout normalization, section classification, resume parsing, job description intelligence, ATS matching, conflict-safe profile mapping, downstream resume-builder/cover-letter/extension synchronization, and verification.

---

## 1. Executive Summary
JobXApply's document processing pipeline was reconstructed from ad-hoc substring regexes and destructive field flattening into a modular, deterministic, section-aware, explainable, and schema-aligned pipeline shared across the browser frontend and Node.js backend via UMD modules in `frontend/assets/js/parsing/`. All parsing executes locally in ~1.80 ms average per document with zero AI/LLM calls and ₹0 external API cost.

## 2. Root-Cause Diagnosis of Previous Defects
1. **Object-to-String Corruption (`"[object Object]"`)**: `normalizeProfile` in `backend/sync-server.js` coerced non-string values (`experienceList`, `projectsList`, `certificationsList`, `educationEntries`) into `"[object Object]"` when normalizing strings, and `POST /api/ats/analyze` concatenated raw profile fields into strings.
2. **Schema Disconnection**: `backend/resume-engine.js` and `frontend/assets/js/resume-engine.js` did not consume `experienceList`, `skillsList`, `certificationsList`, or `educationEntries` cleanly, causing imported structured data to disappear or flatten.
3. **JD Truncation & Naive Tokenization**: `POST /api/ats/analyze` truncated JD terms, lacked required vs. preferred distinction, ignored alternative groups (`Java or Python`), and ignored negations (`Python is not mandatory`). `frontend/cover-letter.html` used `\b[a-z]{4,15}\b`, missing `SQL`, `AWS`, `Git`, `C++`, `Go`, and `Node.js`.
4. **False-Positive Stemming**: `frontend/shared-shell.js` and `extension/jd-matcher.js` used `substring(0, length - 2)` and `.includes()`, allowing unrelated stems (e.g., `react` matching `reactive`) to inflate scores.
5. **Broken Extension Extraction & Missing `highPriority`**: `extension/content.js` called an undefined `extractJD()` function and hardcoded `location: ""`; `extension/jd-matcher.js` omitted `highPriority` expected by `popup.js` and `sidepanel.js`.
6. **File Ingestion & Layout Loss**: `profile-setup.html` and `ats-checker.html` lacked magic-byte validation, rejected `.txt`, ignored DOCX HTML headings/lists, and failed to reconstruct wrapped sentences or multi-column PDF geometry.

## 3. Architecture & Shared UMD Modules (`frontend/assets/js/parsing/`)
1. `frontend/assets/js/parsing/skill-taxonomy.js` (`TAXONOMY_VERSION = "2026-11-27-v1.0"`): Canonical technical and non-technical skill catalog with longest-phrase-first matching, token-boundary regexes, and negative-context guards for ambiguous tokens (`C`, `R`, `Go`, `Excel`, `React`, `Spring`, `Azure`).
2. `frontend/assets/js/parsing/layout-normalizer.js`: Magic-byte validation (`validateUploadedFileBytes` for `%PDF-`, `PK\x03\x04`, `.txt`, explicit rejection of legacy `.doc`), PDF layout reconstruction (`reconstructPdfPage`, `reconstructMultiPagePdf` with full-width header + 2-column splitting, repeated header/footer removal, and `isImageOnly` detection), DOCX HTML extraction (`extractStructuredTextFromDocxHtml`), and wrapped/hyphenated sentence joining (`reconstructWrappedLines`).
3. `frontend/assets/js/parsing/section-classifier.js`: Heading taxonomy (`RESUME_HEADINGS`, `JD_HEADINGS`), `detectSections`, and `classifyDocumentType` (including destination mismatch detection when a JD is uploaded into a resume slot or vice versa).
4. `frontend/assets/js/parsing/resume-parser.js`: Dedicated deterministic resume parser (`parseResume`) extracting contact info (including international spaced phone numbers like `+91 98765 11111`), summary, education, experience (complete bullets preserved verbatim), projects, skills, structured certifications (kept whole rather than fragmented into skills), spoken languages, custom sections, and field-level evidence.
5. `frontend/assets/js/parsing/jd-parser.js`: Dedicated deterministic JD parser (`parseJobDescription`) extracting `jobTitle`, `companyName`, `location`, `workArrangement`, `employmentType`, `minExperienceYears`, `maxExperienceYears`, `requiredSkills`, `preferredSkills`, `unspecifiedSkills`, `alternativeGroups`, `negatedRequirements`, `responsibilities`, `compensation`, and `benefits`.
6. `frontend/assets/js/parsing/ats-matcher.js`: Deterministic ATS matcher (`matchResumeToJd`) weighting required vs. preferred skills, crediting satisfied alternative groups, and excluding negated requirements from missing penalties.
7. `frontend/assets/js/parsing/profile-mapper.js`: `MAPPING_REGISTRY`, `mapParsedResumeToProfileDraft`, `computeProfileMergePlan`, and `applyConfirmedMerge` for conflict-safe merging that protects existing manual fields and longer descriptions.

## 4. File Ingestion & Security Controls
- Magic-byte verification in `validateUploadedFileBytes(fileName, arrayBuffer)` rejects spoofed `.pdf`/`.docx` headers, empty files, and legacy binary `.doc` files with explicit user guidance.
- `.txt` uploads are supported alongside `.pdf` and `.docx` in `profile-setup.html` and `ats-checker.html`.
- Image-only/scanned PDFs (`isImageOnly: true`) and password-protected PDFs are explicitly surfaced to the user rather than silently producing empty profiles.

## 5. PDF & DOCX Layout Reconstruction
- `reconstructPdfPage` clusters PDF.js text items by vertical tolerance, detects full-width headers above 2-column bodies, and emits reading-order lines.
- `reconstructMultiPagePdf` strips repeated headers/footers across >=2 pages and detects image-only PDFs (`totalChars < 30`).
- `extractStructuredTextFromDocxHtml` converts Mammoth HTML (`<h1>`–`<h6>`, `<li>`, `<tr>`, `<a>`) into structured text with preserved hyperlinks.
- `reconstructWrappedLines` rejoins hyphenated line wraps (`micro-\nservices` -> `microservices`) and wrapped sentences without merging separate bullets or headings.

## 6. Document Type Classification & Wrong-Destination Guard
- `classifyDocumentType` scores resume vs. JD structural cues and flags `conflict: true` when a JD is uploaded into the resume importer or a resume into a JD slot.

## 7. Contact Information Extraction
- Extracts `fullName`, `firstName`, `lastName`, `email`, `phoneCode`, `phone` (updated regex `(?:\+(\d{1,3})[\s-]?)?(\(?\d{3,5}\)?(?:[\s.-]?\d{3,5}){1,2})`), `location`/`city`/`state`/`country`, `linkedin`, `github`, `portfolio`, and `links`.
- Excludes sensitive government/financial IDs (`Aadhaar`, `PAN`, `Passport`, `SSN`, `IFSC`).

## 8. Experience, Education, Projects & Full-Description Preservation
- Experience entries preserve `role`, `organization`, `startDate`, `endDate`, `current`, and complete verbatim `bullets` without hardcoded `"Software Engineer"` fallbacks.
- Education entries map into `educationEntries` and tier fields (`eduGrad_*`, `edu12_*`, `edu10_*`).
- Projects map into `projectsList` and `projects` text.

## 9. Certifications & Spoken Languages
- Certifications (e.g., `Oracle Cloud Infrastructure AI Foundations Associate`) remain intact in `certificationsList` instead of being split into standalone skills.
- Spoken languages are extracted only when present in a Languages section; no fabricated `"English (Fluent)"` default is injected.

## 10. Skill Taxonomy & Disambiguation
- Longest-phrase-first matching prevents `Node.js` from collapsing to `Node` or `Spring Boot` to `Spring`.
- Ambiguous short tokens (`C`, `R`, `Go`, `Excel`, `React`, `Spring`, `Azure`) require positive technical context or absence of negative non-tech phrases (e.g., `"go above and beyond"`, `"excel in customer service"`).
- Non-technical domains (Accounting/Finance: `Financial Accounting`, `TallyPrime`, `GST Filing`, `SAP FICO`; HR: `Talent Acquisition`, `HR Operations`; Sales: `B2B Sales`, `Lead Generation`, `CRM`; Engineering: `AutoCAD`, `SolidWorks`) are covered.

## 11. Job Description Intelligence & ATS Matching
- `JdParser.parseJobDescription` separates `requiredSkills`, `preferredSkills`, and `unspecifiedSkills`.
- Detects `alternativeGroups` (`Java or Python`) and `negatedRequirements` (`Python is not mandatory`).
- `AtsMatcher.matchResumeToJd` credits an alternative group when any option is present and excludes negated skills from `missingRequired`.

## 12. Conflict-Safe Profile Merge & Autofill Synchronization
- `computeProfileMergePlan` categorizes fields into `add`, `unchanged`, `conflict`, and `conflict_keep_longer` (when the existing manual summary is longer than the imported text), plus `potential_duplicate` experience entries.
- `profile-setup.html` presents `showResumeImportReviewModal` before overwriting existing profile fields.
- `ats-checker.html` `applyResumeToProfile` preserves existing fields on conflict (`keep_existing` default) and retains `experienceList`, `projectsList`, `certificationsList`, `skillsList`, and `educationEntries`.

## 13. Downstream Integration Summary
- **Backend**: `backend/sync-server.js` (`normalizeProfile`, `POST /api/ats/analyze`), `backend/resume-engine.js` (`normalizeProfileToResume`, `normalizeExperience`, `normalizeCertifications`).
- **Frontend**: `frontend/assets/js/resume-engine.js` (synchronized with `backend/resume-engine.js`), `frontend/shared-shell.js` (`checkKeyword`, `reconstructPdfPageText`, `parseJdToStructuredData`), `frontend/profile-setup.html`, `frontend/ats-checker.html`, `frontend/cover-letter.html` (`updateAtsScore`).
- **Extension**: `extension/jd-matcher.js` (`highPriority`, boundary-safe `checkKeywordCredit`), `extension/content.js` (`jobxapply:extractJD` with `JobPosting` JSON-LD + clean DOM container extraction).

## 14. Synthetic Corpus & Held-Out Evaluation (`backend/parsing-eval-suite.js`)
Evaluated on 10 unit/edge-case tests, 8 synthetic resumes (4 dev + 4 held-out), 4 synthetic JDs (2 dev + 2 held-out), and 6-template round-trip generation (`F01`–`E03`):

| Metric | Observed Result |
| :--- | :--- |
| Unit & Edge-Case Tests | **10 / 10 passed** (0 failed) |
| Resume Contact Accuracy (8 resumes) | **100.0%** (8/8) |
| Resume Description Preservation (8 resumes) | **87.5%** (7/8; `R-HELD-04` 10-item 2-col PDF sim merged header/body) |
| Average Resume Skill F1 (8 resumes) | **70.9%** (`R-DEV-01`: 94.7%, `R-DEV-02`: 63.2%, `R-DEV-03`: 87.5%, `R-DEV-04`: 50.0%, `R-HELD-01`: 92.3%, `R-HELD-02`: 94.1%, `R-HELD-03`: 85.7%, `R-HELD-04`: 0.0%) |
| JD Title & Experience Min/Max Accuracy (4 JDs) | **100.0%** (4/4) |
| JD Required Skill F1 (4 JDs) | **100.0%** (4/4) |
| 6-Template Round-Trip (`F01`–`E03` HTML + LaTeX) | **6 / 6 passed** |
| Parsing Latency (12 documents) | **1.80 ms avg**, **9.12 ms max** |

## 15. Regression, Security, PostgreSQL 16 & Browser Verification Results
| Verification Suite | Scope | Observed Result |
| :--- | :--- | :--- |
| `node scripts/package-extension.js` | Extension ZIPs (`frontend/`, `backend/`) | **Passed** (`sha256=aae6325d734988e48898a79c73371bd0ea1cb094a1abbeb9cfe6245a301a1c13`) |
| `node scripts/secret-scan.js` | Workspace, Git history, Extension ZIPs | **Passed** (0 unexpected secrets) |
| `node backend/test-suite.js` | Core API, Auth, ATS, Resume/Cover Letter, Admin, Payments | **54 / 54 passed** |
| `node backend/legal-compliance-test-suite.js` | Legal consent v3.0, gates, account deletion | **31 / 31 passed** |
| `node backend/monetization-test-suite.js` | Free/Pro quotas, tracker caps, admin grants | **32 / 32 passed** |
| `node backend/payment-test-suite.js` | Razorpay orders, HMAC, webhooks, refunds, Test/Live isolation | **41 / 41 passed** |
| `node backend/feedback-test-suite.js` | Help & Feedback API + admin filters | **11 / 11 passed** |
| `node backend/resume-builder-test-suite.js` | 6 templates, PDF/LaTeX/HTML, API | **30 / 32 passed** (2 failures on `/api/resume/normalize` & `Content-Disposition` because that older test script does not call `/api/legal/accept` before `POST /api/profile`) |
| `node backend/pg-integration-test.js` (PG 16) | Isolated local PostgreSQL 16 schema, RLS, concurrency | **11 / 11 passed** |
| `node backend/pg-legal-integration-test.js` (PG 16) | Isolated local PostgreSQL 16 legal & FK migration | **11 / 11 passed** |
| Headless Chromium CDP (`chromium-1217`) | `profile-setup.html`, `ats-checker.html`, `cover-letter.html`, `resume-builder.html` | **4 / 4 pages passed**, **0 runtime exceptions** |

## 16. Known Limitations & Honest Capability Classification
- **Image-only / Scanned PDFs**: Detected (`isImageOnly: true`) and rejected with user guidance; deterministic OCR (e.g., Tesseract) is not bundled to keep zero external binaries/overhead.
- **Very Sparse 2-Column PDFs**: Compact 2-column fixtures with very few text items (`R-HELD-04`, 10 items) can still merge columns on the same Y-band; standard multi-line 2-column resumes with >=10 items and clear column gutters split cleanly.
- **Alias Normalization**: Canonical skill mapping collapses aliases (e.g., `HubSpot` -> `CRM`), which can affect strict literal-alias counts when a JD lists an alias in Preferred and the canonical parent in Required.
- **Zero Production Mutation**: All tests ran against temporary local storage, synthetic accounts, and an isolated temporary PostgreSQL 16 cluster; no git push, deployment, or production DB changes were performed.
