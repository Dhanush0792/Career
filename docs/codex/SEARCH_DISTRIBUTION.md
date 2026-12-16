# Search distribution baseline, 15 December 2026

Both extensionless and .html routes were opened on the hosted site. Each checked variant retained its requested pathname. The root was previously verified in Search Console and in-browser; the repeat root probe was inconclusive. The hosted browser had an active account, so these navigation observations cannot establish anonymous access. Isolated Edge and curl could not reach the host. HTTP status, individual redirect hops and response headers were therefore unverified. Robots below are HTML directives. Inlinks count distinct local top-level HTML source pages with a static href to the file before edits.

| Route stem | Hosted content | Canonical path | Robots | In old sitemap | Static inlinks |
|---|---|---|---|---:|---:|
| index | Public landing or tool | / | index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1 | yes | 29 |
| ats-checker | Public landing or tool | /ats-checker.html | index, follow | yes | 26 |
| extension-landing | Public landing or tool | /extension-landing.html | index, follow | yes | 10 |
| pricing | Public landing or tool | /pricing.html | index, follow | yes | 26 |
| gov-resizer | Public landing or tool | /gov-resizer.html | index, follow | yes | 26 |
| gov-ssc-cgl | Public landing or tool | /gov-ssc-cgl.html | index, follow | yes | 3 |
| resume-builder-info | Public landing or tool | /resume-builder-info.html | default | no | 5 |
| cover-letter-info | Public landing or tool | /cover-letter-info.html | default | no | 0 |
| tracker-info | Public landing or tool | /tracker-info.html | index, follow | no | 5 |
| resume-builder | Resume Studio | /resume-builder.html | index, follow | yes | 22 |
| cover-letter | Cover Letter Studio | /cover-letter.html | index, follow | yes | 6 |
| jobs | Job discovery preview | /jobs.html | index, follow | yes | 0 |
| tracker | Tracker | none | noindex, nofollow | yes | 23 |
| dashboard | Account dashboard | none | noindex, nofollow | no | 1 |
| extension-setup | Pairing and setup | /extension-setup.html | index, follow | yes | 2 |
| salary-calculator | Public landing or tool | /salary-calculator.html | index, follow | yes | 26 |
| contact | Public landing or tool | /contact.html | index, follow | yes | 27 |

## Google exclusion decisions

Of the 19 reported as discovered, keep the blog index and its three articles, Features, the IBPS and SSC guides, the resizer, pricing, resume importance, both career roadmaps, salary calculator and tools (14). Replace the resume, cover-letter and tracker workspace entries with their public information pages. Exclude authenticated extension setup and the job discovery preview (5 workspace/preview entries).

The previous Search Console window (23 Nov–13 Dec) showed 0 clicks, 13 impressions and average position 40.9. The visible query ats calculator received 5 impressions and exact job apply page url received 1. Branded and other target query positions were unavailable. Use equal 21-day windows after release. Google reported nine indexed URLs and 19 discovered; the successful Nov 24 sitemap was last read Dec 12. The homepage canonical was confirmed. Bing owner inspection and Brave acceptance remain pending.

The public-page Edge function can override the homepage, Features and pricing title, descriptions, H1 and introduction if published values exist. Active production override values were not independently established.

## 16 December 2026 - Branding and search distribution follow-up

### Hosted search baseline (signed-in browser, before deployment)

- Bing Webmaster Tools: property accessible and existing sitemap already imported on 24 Nov 2026, last crawled same day, Success, 24 discovered URLs, 0 sitemap errors/warnings. No second import needed. Home report 0 clicks and 0 impressions for Sep 16–Dec 15.
- Bing URL Inspection: homepage (discovered Nov 24), ATS Checker and extension landing (discovered Nov 25) all `Discovered but not crawled`; cannot appear on Bing. Homepage Live URL test at 07:29 IST says it can be indexed subject to quality checks, with two diagnostics: title length and meta-description length. This distinguishes crawl eligibility from index inclusion. Local homepage title/description had already been shortened by a prior edit; no duplicate rewrite needed. IndexNow dashboard returned onboarding, not evidence of accepted submissions; local key and 25 permitted canonical URLs validate in dry run. No new submission.
- Brave submission page visibly says Success/Submitted, notes up to three days for changes. Branded query was autocorrected to `job apply`, no JobXApply result in visible list; exact brand retry encountered verification challenge, so exact/domain queries and Brave crawler fetch remain unverified. No repeat submission.
- Google ordinary branded query autocorrects to `Job Apply`; choosing exact JobXApply produced homepage, About, ATS Checker, Portals and How It Works results with older titles. This confirms some Google discovery but not universal brand ranking or current favicon. DuckDuckGo branded query showed competitors and no JobXApply result among visible organic results. Results are point-in-time, location/session-dependent.
- Direct HTTPS curl from this restricted runner could not connect to the production host. Bing Live URL confirms homepage fetch eligibility only; HTTP codes for updated assets must be confirmed after deployment. No production changes.

### Before/after branding

- Existing authoritative mark: navy rounded-square orange/white X, frontend/assets/brand/icon-512.png and identical assets/app-logo.png. Root ICO and Apple icon already matched; ICO only had 16/32/48 frames and root PNG was 32px. Legacy blue document-X still present in assets/favicon-16.png, favicon-32.png, apple-touch-icon.png, logo-256.png, logo-master-1024.png and og-banner.png. Sitemap generator still advertised the legacy banner. Rebuilt compatibility assets from approved marked icon and existing 1024px logo kit master; root ICO now 16/32/48/96, root/asset PNG 96, Apple 180. All 25 sitemap pages use the same stable root links. Existing app-icon.svg is the current vector; no web manifest exists, so none was invented. Organization image uses current brand icon with 512 dimensions; removed unsupported Firefox claim in homepage software schema. Sitemap advertises existing versioned 1200x630 social JPEG; legacy banner serves same current art. Existing immutable cache may retain older asset URLs; engine recrawl and hosting are not verified.

### Organic search intent, not estimated volume

| Priority | Canonical destination | Search intent and competition |
|---|---|---|
| 1 | /ats-checker.html | Free resume-to-job-description check, missing skill evidence; competing tools Civi and Vage advertise no-signup job-specific match tools. Broad ATS checker is competitive. Keep tool page distinct from ATS education blog. |
| 2 | /extension-landing.html | Workday and Greenhouse application autofill extension; narrowed title and description to actual supported workflows and manual submission. Portal directory answers compatibility intent separately. |
| 3 | /gov-resizer.html | Free exam signature/photo compression; specialist competitors include ImgBox and SnapCompress. Existing SSC guide must remain informational; live photo caveat preserved. Do not claim regulatory acceptance or exact file size guarantees. |
| 4 | /resume-builder-info.html | ATS resume builder with PDF export; public landing vs noindexed signed-in Studio. |
| 5 | /cover-letter-info.html | Cover letter builder for a job description; avoid fake AI/instant guarantee. |
| 6 | /tracker-info.html | Job application tracker and follow-ups; public landing vs private tracker. |

Research examples: https://www.usecivi.com/free-ats-checker ; https://vage.in/resume-job-match ; https://www.theimgbox.com/tools/ssc-photo-signature-resize ; https://snap-compress.com/ssc-signature-resizer . Google favicon documentation: https://developers.google.com/search/docs/appearance/favicon-in-search . These show competing page intent, not search volume or ranking forecasts. No duplicate exact titles/descriptions on the 25 canonical routes; semantic overlap is controlled by distinct intent and the existing canonical/alias scheme, but cannibalization requires post-deploy query/page data. Updated five landing titles and aligned descriptions/social fields, contextual portal link, and bundled llms.txt landing links. Existing explicit AI crawler policy unchanged; published CMS overrides may still need owner review after rollout.

### Verification

- PASS node test/seo-verification.js 32/32; node tests/public-page-publishing.mjs; node tests/discovery-rollout.mjs; node scripts/submit-indexnow.js --dry-run (25 routes); node tests/search-distribution.mjs (25 routes, exact canonical/unique metadata, consistent icons and cards, GET/HEAD redirects retaining query, private/non-GET pass-through, search crawler rules).
- PASS node tests/csp-browser-verification.cjs (28 routes, 0 CSP violations/page errors; before final missing resizer icon declaration correction). PASS node tests/search-acquisition-browser.cjs: local HTTP 200 for icon, brand SVG, sharing JPEG, robots, sitemap, llms; landing navigation at 390/1440; fictional Java ATS summary visible at both widths; desktop setup target present. Resizer width 398 at mobile 390 (existing issue, no layout change). No actual external marketplace/ZIP install or real account activity in this pass.
- Deployment approval remains mandatory. Because working tree contains unrelated extension and cover-letter changes (including previously recorded Edge NO-GO), do not deploy all uncommitted work indiscriminately. Review intended release scope and verify production homepage metadata, HTTP media types/asset hashes, canonical chains and Bing Live URL again; then request Google homepage indexing and notify IndexNow with changed canonical URLs only. Monitor the same 21-day search windows; no outreach or ranking guarantee.
