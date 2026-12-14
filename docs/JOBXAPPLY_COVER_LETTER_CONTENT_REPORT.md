# JobXApply cover letter generation and preview

The website previously joined the profile summary with a stock pitch and a list of skills. The extension's active draft flow also copied the profile summary and listed matched keywords. Older extension presets contained unsupported claims. The preview used a transform that shrank the paper visually while its original layout width could still overflow the preview pane.

## Changes

- The shared deterministic generator ranks saved work, internships, projects, achievements, certifications and education by target-role terms and concrete contributions. Career stage breaks ties and tone changes the emphasis and phrasing. It uses recorded details and omits the résumé summary.
- The website uses the selected role, supplied company and saved profile. The extension can also use its existing JD-matched skills to rank profile evidence. It keeps the existing export entitlement check. Neither flow makes claims about the employer's culture, priorities or products.
- The generator omits invalid contacts and generic URLs. A generic recipient stays in the greeting, and duplicate recipient titles are removed. Missing details are omitted.
- The preview uses layout-aware zoom and restores full scale for print. The ATS evidence button and Career Profile employment checkbox and removal action now have scoped styles. Templates, the editor and saved input synchronization remain in place.

## Verification

Run `node backend/cover-letter-content-test-suite.js` for fictional software, finance, fashion, healthcare, education, sales and operations cases. It checks evidence selection, tone and stage, sparse profiles, invalid links, recipients and extension tailoring.

Run `node tests/cover-letter-browser.cjs` for Edge verification at 1366, 1440, 1920 and 390 pixels wide. It checks fitted paper bounds, zoom controls, editing, LaTeX output, PDF generation, the toolbar's axe checks and both screenshot controls. Auth and profile APIs use local fixtures. The backend suite passed 79 checks and the extension verifier passed 104.

Role relevance uses textual overlap. Sparse profiles produce shorter letters, and contributions outside the supported action-phrase patterns may be omitted. The link check validates URL structure and common placeholder destinations without requesting the URLs. Hosted synchronization and the public extension download were outside this verification.
