# File Upload, Document Parser & LaTeX Security Report

## 1. Architecture Summary

- **No `multer`, `busboy`, `pdflatex`, or `child_process` Execution in Production**:
  - `backend/sync-server.js` performs **zero** OS subprocess calls (`exec`/`spawn`) for LaTeX or document parsing.
  - `POST /api/resume/generate` (`:2962-3215`) and `POST /api/cover-letter/generate` (`:3217-3357`) load static `.tex` files from `backend/templates/` and return escaped LaTeX text.
  - Resume PDF/DOCX parsing (`pdf.js` 2.16.105, `mammoth.js` 1.4.8) runs **client-side** in `frontend/ats-checker.html`.
  - `extension/resume-pdf-builder.js` generates PDFs purely in JS memory without external binaries.

---

## 2. Confirmed Findings

### `F-22` [MEDIUM] Feedback Screenshot Upload Lacks Magic-Byte Validation
- **Location:** `backend/sync-server.js:1335-1353`
- **CWE:** CWE-434 (Unrestricted Upload of File with Dangerous Type), CWE-345
- **Evidence:** `POST /api/feedback` validates `item.dataUrl` only via regex `/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/` (4 files max, 1.5 MB decoded max, 8 MB body max). It never decodes the first bytes to verify actual PNG (`89 50 4E 47`), JPEG (`FF D8 FF`), or WebP (`52 49 46 46 ... 57 45 42 50`) headers, allowing arbitrary disguised base64 payloads to be stored and rendered in `<img src>` (`frontend/admin/feedback.html:367-369`).
- **Remediation:** Decode the base64 prefix on the server and assert matching magic bytes for PNG, JPEG, or WebP before persisting.

### `F-29` [LOW] LaTeX Template Lookup Allows Prototype Property Resolution & Leaks Error Text
- **Location:** `backend/sync-server.js:3003-3016, 3212, 3278-3291, 3354`
- **CWE:** CWE-1321 / CWE-209
- **Evidence:** `templates` is a plain object literal (`{ "01": "..." }`). Supplying `templateId: "toString"` or `"constructor"` resolves `Function.prototype.toString`, causing `path.join(templatesDir, fileName)` to throw `TypeError`, returning HTTP 500 with raw `err.message`. (Directory traversal `../` is properly blocked by explicit allowlist lookup + `path.resolve` prefix check.)
- **Remediation:** Use `Object.hasOwn(templates, templateId)` (or a `Map` / `Object.create(null)`) and return a sanitized error message without `err.message`.

### Client-Side PDF/DOCX Parsing (`frontend/ats-checker.html`)
- Runs inside the browser sandbox (`pdf.js` / `mammoth.js`), isolated from server filesystem/network. However, both scripts lack SRI hashes (`F-23`).
