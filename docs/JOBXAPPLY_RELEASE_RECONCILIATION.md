# JobXApply security reconciliation

The preserved 128-path overlay had fingerprint d441db14ac9861408efa5ca3c3db392404462dfabb0833ccb6ef508bf6c254ab. The original historical candidate was not recovered. The review below concerns the changes preserved in the recovery archive. Severity describes the defect identified by code review. No exploit reproduction was performed.

| Recovered file | Decision | Technical basis |
| --- | --- | --- |
| extension/background.js | ACCEPT WITH CORRECTION | Medium, extension message authorization. Restrict tracker synchronization to extension pages and bind mapping writes to the sender's existing portal domain. Reject prototype keys for writes and deletes. Omit the proposed fixed field list and load-time pruning, which could discard previously saved mappings. |
| extension/content.js | ACCEPT | Low, attachment filename handling and detection bridge scope. Strip path and control characters from attachment names, keep a bounded PDF filename, require same-window and same-origin bridge messages, and target replies to the page origin. |
| extension/cover-letter-engine.js | ACCEPT | Low, malformed LaTeX output. Use a single escaping pass so replacement output is preserved, and escape additional literal punctuation. |
| extension/workspace-page.js | REJECT | Existing job descriptions reach a text sink. Repeated decoding before stripping can erase literal angle-bracket text and malformed input can truncate the remaining description. The recovered change does not establish a browser execution issue. |
| backend/adversarial-security-suite.js | REJECT | The changed fixture substitutes an intentionally unreachable database and does not establish that the production server is ready. The disposable PostgreSQL checks already exercise real startup and outage handling. |
| frontend/admin/admin-feedback.js | ACCEPT | Medium, stored attachment rendering boundary. Create image elements with typed properties and restrict the source to supported image data URLs. Invalid entries remain inert. |
| frontend/assets/js/pages/apply-sandbox.js | ACCEPT | Low, demo log rendering boundary. Append a text node, which preserves literal input and line breaks. |
| frontend/assets/js/pages/contact-2.js | REJECT | Client-only image signature and network error changes are outside the verified release boundary. The partial signature checks do not establish image validity or enforce the server intake policy. |
| frontend/assets/js/pages/cover-letter-2.js | ACCEPT WITH CORRECTION | Medium, editable or synchronized preview reaches an HTML sink. Use DOMPurify for rich output. When unavailable, use an inert template and assign only extracted text. This avoids parsing into a separate active-capable document. |
| frontend/assets/js/pages/gov-resizer.js | ACCEPT | Low, bound input size and reject mislabeled or unsupported formats before image decode. Valid PNG, JPEG and WebP were exercised through the file control in Edge. |
| frontend/assets/js/pages/profile-setup-1.js | REJECT | The patch adds document-specific size and format policy to several existing flows and a DOCX fallback that cannot establish package structure. Keep the current server and parser validation until those policies are evaluated with supported documents. |
| frontend/assets/js/resume-studio.js | REJECT | The alternate sanitizer changes the markup and attribute allowlists. It could drop supported resume editing or formatting attributes. No authorization to replace the existing rendering policy was needed for this release. |
| frontend/payment-receipt.js | REJECT | The change adjusts print timing. No related release security defect was established. |
| test/sec-verification.js | ACCEPT | Update the static bridge expectation to the current authorized external message path. |
| tests/prepub-e2e-suite.js | REJECT | New JWT test assumptions are separate from the verified native device run. Do not replace production-auth evidence with a compatibility fixture. |
| tests/security-hardening-regressions.js | REJECT | The recovered broad suite spans unrelated and offensive-style regression scenarios. Keep the narrower regression evidence for the affected surfaces. |

## Evidence

Exact frozen v0.2.16 to rebuilt v0.2.17 Edge upgrade passed with vault, personas, documents, tracker and pending state intact. Exact v0.2.17 passed account isolation, renewal, delayed-response and conflict checks. All three ZIPs passed hash, integrity and source parity. Four affected script URLs were delivered under the production script CSP in a local fixture. The fixture exercised PNG, JPEG and WebP through the real resizer control and rejection of a plain text file. The no-DOMPurify fallback was exercised in an isolated same-origin browser fixture. The local route fixture does not establish end-to-end authenticated admin or cover-letter behavior. Git-history, workspace and archive secret scan returned zero pattern matches. Prior disposable PostgreSQL verification applies because server runtime and migrations did not change in this final pass.

## Previous drift and recovery record

# JobXApply release reconciliation

**Hold for commit approval.** The original snapshot and per-file manifest were unavailable. The approved fingerprint ab65885ee9951c69d609ecf799067ac7e2c3fe07c68eac495e6c97230095b409 was not reproduced. A hash alone cannot identify every modification within the common inventory. The release report path contained the owner's mission text at the start of this pass. The local recovery ZIP preserves it alongside the current release inputs.

## Recovered extension differences

All four source differences survived line-ending normalization. Background adds custom-map validation and message handling checks. Content sanitizes PDF filenames. Cover-letter engine changes LaTeX escaping. Workspace page bounds and repeats markup decoding and stripping. They appear deliberate security changes. Author and approval status are unverified. The newer ZIPs matched those sources. The package script copies a single generated archive to the three distribution paths, which is consistent with the evidence. Archive metadata alone cannot explain the differences. The artifact test had also been repinned to the newer ZIP. This candidate restores the old pin, four packaged sources and exact approved archive bytes. An owner security decision is required before shipping the older archive.

Path | Approved SHA-256 | Working SHA-256
--- | --- | ---
extension/background.js | cd73fe3fbd52765f85652419c3f1525b59ad1c51a4a6ee2169195cb526bcf9a4 | 3140340e3b38077b93ad8daca524cb15a34ada4256dfa66282d58a4b8a7974c6
extension/content.js | cbd7832b27744f1b0a264b3d98688a045372153bdd4b04d565149d68ca90883c | b16ad4f221506be62ad72d5de9031416215c3bc45612768633e549d3f2cef118
extension/cover-letter-engine.js | 2102162882ba54beda9cdc4586c2625fe6524f8eed1b0cd32a03e22bd0e3ce82 | 2916f9c257d4584b1a2b01071e7520603671cacfcb98efd648e94f1d69d238df
extension/workspace-page.js | 17677e97bdfb13d380828b2c3122266f7a62109cc2fe03240381e9a4e318a43c | 34423c6e47d0205bbf53d55b9326ab6ef65d2dd6b6c4b33ad1f7e8c23217305a
backend/jobxapply-edge-extension.zip | 97c48a03a34a5838eb312192148f5783b668e04689b32df38681e4f5ac757e94 | c90e250068b07ea5f3bfebfdd8254d5786c609856410987673c212af199477a0
backend/jobxapply-extension.zip | 97c48a03a34a5838eb312192148f5783b668e04689b32df38681e4f5ac757e94 | c90e250068b07ea5f3bfebfdd8254d5786c609856410987673c212af199477a0
frontend/jobxapply-extension.zip | 97c48a03a34a5838eb312192148f5783b668e04689b32df38681e4f5ac757e94 | c90e250068b07ea5f3bfebfdd8254d5786c609856410987673c212af199477a0

## Additional paths

The following tracked changes were absent from the prior 127-path inventory. Candidate uses the base versions. Their working versions are in recovery. Browser changes affect admin feedback, sandbox, contact, cover letter, government resizer, profile setup, résumé and receipt behavior. The other edits change verification code. A new security regression test was also kept in recovery and excluded. These are consistent with a parallel hardening pass. Attribution is unverified. Retain pending independent review.

Path | Base SHA-256 | Working SHA-256
--- | --- | ---
backend/adversarial-security-suite.js | 9f4a8ca35174cad0a8ec5a03fb74dc23d7cc44ac72cd40ef4f8200aafb3e182f | 6e8a8cdd8f891660ac427df20870e008780e5e5988ddb19efeba4ed07c3cc498
frontend/admin/admin-feedback.js | 472567a4da9b5ce904de930d43c621422cca52c3d28f24316ba4c32bbb30f338 | ec177b481b56b467a170826ff373245cf16e3dd154deb81ef82e634834459ced
frontend/assets/js/pages/apply-sandbox.js | 2f08a0a1536b0465aa32c3512890dfec17e5fede7693d40f4bd7ce2d5ee444b8 | 8874eeb4625c276b89c66ec5e02e4d30472700faf807e5b1abce7ae6d7907c7f
frontend/assets/js/pages/contact-2.js | 26e1d416fac7217e3a9a5e31e26a3668e41fadc4bf35a4a35625a4a699698a2b | 393adf712922bd093695cc06e918874231c2fd577904dbd5655e008928b3cf3a
frontend/assets/js/pages/cover-letter-2.js | 96c89c1c345239b3c4af4c8d90a2ea7381bd75ce684722604ad02a2d32b08fd8 | dfb67b10b013ea0dce257017f1c532121aafbbf1b7a22468559907c50af48da1
frontend/assets/js/pages/gov-resizer.js | 101fbd72af735448849fbf1a9ca92a758a1221222949b40fb2143522ee92b17b | eba6ecee3db369a3b932e6efd429067cd8252363957f6c3dc8c00ddc567f8eaf
frontend/assets/js/pages/profile-setup-1.js | 6a491419f0eba4bb6de91777b37aea280acf610eee376998b42362696191bc47 | 514350985be601762a6e6d9b5c9c7ca1f3097e7a3bbc12ad0f99943afbb9f2ea
frontend/assets/js/resume-studio.js | 09de38cbc073a8f5a295b722af4fd05d2b2a668585d26023d7e76c232809a949 | b87d95707962e76ffc091c77374a3d2f384af9d660bf4cf36b1fbc1980f5dd97
frontend/payment-receipt.js | 389726d4166cd3f9a22d74eb16572027f585c710f573999cfa853edae0ce1ab2 | 79ddd466b347533caa1eab8f228307640dbb60fd50dca2efeae6dd5da4833854
test/sec-verification.js | 0ea086dea459384b9548aa809cedd1250f59d65990c12c59fce89d66b16cf4bf | 5fb684341d280e26a1d25fde05afcd8914c2549732a5c816c87642902316626a
tests/prepub-e2e-suite.js | 0e9369c581e97f3f587e7309dbc8cc26a50dc32b1bf37a46a8997af0da382c4a | 74b49c314011494fa093d81da90c2b361e6796b39e15f9d1327d81bcd63cec5c

The isolated candidate additionally corrected 4 stale content-versioned script references. The social JPEG is present. Existing production configuration, PostgreSQL, Gmail and marketing implementation were carried forward. No migration was added or applied.

## Evidence

PASS exact ZIP hashes, CRCs, manifest and source parity. PASS frozen Edge delayed sync, unsaved draft protection, reordering, persona and account isolation across restart, and controlled renewal. PASS conflict unit, mocked Gmail, marketing closure and attribution checks. Candidate-specific production-mode PostgreSQL, runtime role verification and secret scanning remain open. Hosted configuration and disabled controls are owner-reported. No hosted operations took place.
