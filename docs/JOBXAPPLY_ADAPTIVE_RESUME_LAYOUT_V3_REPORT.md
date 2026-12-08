# Adaptive Resume Layout V3

## Reproduction

Measured the supplied one-page Resume.pdf from the local Downloads folder. Its text occupied 68.8% of the page height. The production-shaped input was reconstructed from the PDF, using text geometry and annotations to recover the two project boundaries, ten bullets and project links. Both engine revisions then received the same reconstructed input. The original saved editor draft was unavailable, so the regenerated baseline does not reproduce its exact top margin.

| Measurement | Supplied PDF | Previous renderer, same input | V3 renderer, same input |
| --- | ---: | ---: | ---: |
| Page size | A4, 595.28 × 841.89 pt | A4 | A4 |
| Pages | 1 | 1 | 1 |
| Body text | 9.4–9.7 pt | 9.4–9.7 pt | 10.25 pt |
| Section headings | 11.2 pt | 11.2 pt | 11.7 pt |
| Candidate name | 18 pt | 17.22 pt | 19 pt |
| First text top | 18.65 pt | 46.04 pt | 38.76 pt |
| Last text bottom | 598.18 pt | 635.47 pt | 752.71 pt |
| Text span as share of page height | 68.8% | 70.0% | 84.8% |
| Original project descriptions recovered | 10 | 10 in canonical input | 10 in extracted output |
| Original hyperlink destinations preserved | 5 | 5 | 5 |

The revised PDF uses 9.75 pt for some secondary metadata and 9.2 pt for the contact line. No candidate data was added to the repository. The regenerated before and after files are private local artifacts.

## Root causes and layout selection

The old engine estimated lines from character counts and record totals. Crossing the density threshold selected a 9.7 pt preset before the contents were wrapped. The PDF renderer separately reduced body text in bullets, skills and education metadata, used approximate Helvetica widths even for Times, and could run an export-only tightening pass. LaTeX used independent fixed sizes and margins.

The browser and backend now share Standard-14 glyph advances and the same wrapping, row, heading, spacing and pagination rules for measurement. A measurement pass records page count and occupied text bounds without encoding the PDF. Candidate selection starts with the chosen density preference and checks whether a larger sparse preset or moderate, dense or compact alternative fits. It only trades away spacing for a page when the trailing page is short, or when the compact preference explicitly permits denser flow. Documents can use multiple pages. The calculation is not used by readiness scoring.

| Preset | Body | Heading | Leading | Section / entry gaps |
| --- | ---: | ---: | ---: | ---: |
| Sparse | 11.5 pt | 13 pt | 1.38 | 12 / 7 pt |
| Moderate | 10.8 pt | 12 pt | 1.32 | 10 / 6 pt |
| Comfortable | 11 pt | 12.2 pt | 1.36 | 11 / 7 pt |
| Dense | 10.25 pt | 11.7 pt | 1.25 | 8 / 4.5 pt |
| Compact fallback | 10 pt | 11.5 pt | 1.20 | 7 / 4 pt |

Default vertical and horizontal margins are 0.55 in and the existing 0.65 in respectively. Existing explicit margins, density, paper and typography settings still take precedence. The PDF keeps available space for a record heading and the first one or two wrapped bullet lines. Longer records may continue across pages. Hard-to-break tokens wrap inside the page. Variable section and entry gaps preserve hierarchy without filling empty space arbitrarily.

## Source and renderer changes

- [Shared layout flow](../frontend/assets/js/resume-layout-flow.js) measures and renders the Standard-14 document flow. [PDF serialization](../backend/resume-pdf.js) retains its existing output format and links.
- [Resume engine](../frontend/assets/js/resume-engine.js) selects the measured candidate, uses compact professional link labels and preserves destinations. Education shows stated board, grades and expected graduation where recorded. Duplicate SSC/HSC presentation labels are normalized. Projects show their name, stated duration, destination links and technology stack separately.
- [Resume Studio](../frontend/resume-builder.html) displays the chosen measured body size and page estimate, retains project duration, and exposes board and current-study fields. [Role intelligence](../frontend/assets/js/resume-intelligence.js) and its [UI](../frontend/assets/js/resume-intelligence-ui.js) surface technologies explicitly recorded in selected work for review. They do not add them to Skills automatically.
- [Readiness](../frontend/assets/js/resume-readiness.js) checks both project link targets where both are present. Scoring weights and applicability rules are unchanged.

The HTML preview uses the chosen page dimensions, typography, margins and spacing. Browser font metrics and scrolling may differ from the page-breaking PDF flow. LaTeX receives the same page and layout parameters and keep-with-next hints, but TeX determines final line breaks and pagination. The browser extension's server-generated PDF uses the shared backend path. Its separate local fast PDF generator was not changed.

## Verification and artifacts

- **PASS** — 48 generated combinations of eight scenario families and all six templates. Verified 56 PDF pages with text inside page bounds, no substantial text-span overlap and annotation rectangles inside the page. Checked one-page and multi-page cases, long projects and links, no automatic skill injection, manual Letter layout and expected graduation.
- **PASS** — Same-input PDF regression recovered all ten source bullets and all five original link destinations. Generated samples and a six-template montage were visually inspected. Browser Chrome verified the editor, project duration, skill review, LaTeX source view, PDF download, and responsive layout at 1366×768, 1440×900, 1920×1080 and 390×844.
- **PASS** — Existing Resume Builder API 48/48, role intelligence, ATS assessment, readiness benchmark with 144 fixtures, and extension 104/104 passed. Free and Pro gates are unchanged.
- **PARTIAL** — Axe still reports contrast and accessible-name findings in Resume Studio. A TeX compiler was unavailable, so the LaTeX source was verified in the generator and browser, without compiling a LaTeX PDF. Standard-14 PDF export still has its existing supported-character limits. Preview and export are not asserted to be pixel-identical.

Local artifacts include the private regenerated baseline and revised PDFs, the synthetic PDF set, rendered montage, measurement JSON, and desktop and mobile browser screenshots. No commit, push, deployment or production changes were made.
