# Unified document intelligence

## Local implementation

- **PASS — Reproduced extraction failure.** Wrapped-line reconstruction treated unrelated adjacent lines as one paragraph and erased title-case section boundaries. Experience dates on their own lines could then create date-only entries. The existing layout normalizer and section classifier now preserve recognized boundaries, and the resume parser keeps adjacent dates with their records.
- **PASS — Shared extraction.** Career Profile, ATS resume upload and ATS JD upload use `layout-normalizer.js` for signatures, PDF.js layout and links, Mammoth DOCX structure and TXT decoding. PDF diagnostics still use their own measured image and column evidence from the same PDF pages. Documents have a 10 MB limit and a 25-page PDF limit. Unreadable and locked PDFs produce distinct errors. PDF OCR and legacy DOC are out of current coverage.
- **PASS — Confirmed import.** The review formerly applied several collections regardless of the user's selections and could replace existing flat skills and certifications. The mapper now exposes records and scalar proposals independently, protects conflicts by default, and deduplicates re-imported records. The review updates the actual persona and uses authenticated profile save. ATS profile handoff opens the same review. It no longer writes to local profile storage directly.
- **PARTIAL — Field coverage and evidence.** Existing contact, role, education, employment, project, skill, certification, language and custom section contracts carry through. Explicit grades preserve their scale and availability stays in its own field. Name components require explicit labels. Extracted evidence includes source text, section, rule and categorical confidence where supported. Ambiguous employment and location proposals start unchecked. Precise per-field page coordinates, nested requirement logic beyond the existing alternatives, and a corpus spanning all requested domains remain open.
- **PARTIAL — Downstream coverage.** Website ATS retains the existing scoring model. JD validation is shared with the Node service, including the extension's targeted resume endpoint. Resume Studio reads approved import fields and shares normalization with the server. The extension PDF path consumes the parsed JD to prioritize only existing skills. The extension ATS and cover-letter flows still have independent matching or generation code.

## Verification

| Check | Local result |
| --- | --- |
| Existing parsing evaluation | PASS, 10 unit cases, 2 adversarial cases and 6 template round trips. Existing corpus has 50 resumes and 50 JDs, with 20 held-out fixtures per document type. Held-out resume skill F1 was 98.17% and JD required-skill F1 was 100% on these fixtures. In the standalone run the observed mean parse time was 0.84 ms and maximum was 5.90 ms. The concurrent regression run measured 2.08 ms mean and 45.67 ms maximum. |
| Career Profile → Resume Studio | PASS in Chrome with an isolated signed test account and real local API. Uploaded DOCX, retained two separate experience records and grades, declined one project, confirmed other records, reopened, re-imported to add the project and verified no duplicate employment. A standalone imported draft also kept its own data after refresh. |
| ATS | PASS in Chrome for a technical PDF, nontechnical DOCX resume and DOCX JD, and unrelated article rejection. The browser test exercised the pinned PDF.js and Mammoth libraries. |
| Extension | PASS for real MV3 JD extraction and a locally authenticated targeted PDF, using the unpacked extension and an isolated form. Confirmed selected file status, duplicate-file protection and stale URL rejection. |
| Wider coverage | PARTIAL. Corpus-wide entity gold labels, per-field precision and recall, OCR, hosted sync and production extension verification remain open. |

Changed the shared browser parsing modules in `frontend/assets/js/parsing/`, the Career Profile and ATS entry points, the shared-shell JD adapter and server endpoints, plus the parsing regression suite. The reports and tests contain synthetic records.

Next, extend the labelled corpus with domain, format and record-level evidence targets. Prioritize conflicting education records and unclassified sections, then use those fixtures to migrate the remaining extension ATS and cover-letter paths to shared JD requirements.
