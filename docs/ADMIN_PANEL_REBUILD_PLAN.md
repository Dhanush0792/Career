# JobXApply admin rebuild plan

December 10, 2026

## What the audit found

| Area | Repository finding | Live evidence |
| --- | --- | --- |
| Page speed | The backend reads CMS configuration before routing requests. On a fresh admin session the browser also waits for statistics to verify access. Some screens then serialize independent requests. | The exact source and duration of the reported live delays still need a request trace. |
| Inspect user | Two handlers match the user profile route. The earlier handler returns the raw profile and applications, so the later redacted handler is shadowed on that path. The drawer also collapses different request failures into one error. | The screenshot confirms the drawer failure. Its HTTP status and server-side cause were unavailable. The source-level data exposure should be fixed before expanding inspection. |
| Delete user | A backend deletion route exists and protects admin/self accounts. The current Users interface exposes suspension, reinstatement and session revocation. It does not expose a delete control. | No live deletion was attempted. The existing admin deletion path must be checked against the self-service erasure path, including the external authentication account. |
| Banner | The schema and editor support message, severity and activation. The existing consumer is dashboard-specific. There is no image, CTA or publication state. | The failed publish from the screenshot was not reproduced against a signed-in production session. |
| Feature flags | Some export/check endpoints enforce flags. There is no complete mapping from each admin toggle to the feature's backend and client entry points. | Actual enforcement should be checked route by route in staging. |
| CMS | The admin reader expects maintenance at the top level. The API returns it under `cms.maintenance`. The editor currently focuses on maintenance rather than a page publishing workflow. | The response mismatch is confirmed in source. |
| SEO | The panel displays LLM configuration as raw JSON, while the homepage ships static metadata. The backend can write LLM files locally, separate from the Netlify frontend artifact. | A successful backend write is insufficient evidence of public publication. |

## Delivery order

### 1. Secure the contract and establish a speed baseline

- Make one redacted User Inspector endpoint authoritative. Return account state, masked identity, plan, timestamps and diagnostic counts. Exclude raw Career Profiles, resumes, attachments, saved answers, tokens and full application histories. Use purpose-bound roles and auditable access to any narrowly approved extra metadata. Review fields, retention and export permissions with the owner and appropriate legal/privacy advice before enabling new access.
- Preserve authenticated server-side role checks. Replace the statistics request used as an access check with a lightweight authenticated session endpoint. Scope any administration cache to the authenticated account and keep sensitive responses out of persistent browser storage.
- Capture cold and warm requests for Overview, Users and Content. Time authentication, DB, API response and browser render individually. Cache the maintenance config briefly with explicit invalidation on publish, and load independent panels concurrently. Paginate lists server-side, cancel stale requests, and deduplicate in-flight reads. Keep charts out of the first render path.
- Show skeletons immediately, keep existing data visible during refresh, and distinguish unauthenticated, forbidden, missing record, rate limited, timed out and server failure. Include a request reference for support without exposing payloads.
- Proposed release targets measured on an agreed test connection at 1366×768 are a visible warm shell within 300 ms, first meaningful warm data within 1 second at p95, and a visible online/offline or retry state for unavailable data. Publish cold-start and warm timings separately.

### 2. Rebuild the moderation workspace

- Use a searchable Users table with plan, state and last-seen filters. Open a compact inspector with status, recent access and usage summaries, and a relevant activity timeline. Keep reason-entry next to actions.
- Support reversible suspension, reinstatement and session revocation. Add an owner-only account erasure workflow after checking identity-provider deletion, cascades, recovery, protected accounts, retention requirements and tombstones. Show an impact summary, require reauthentication and typed confirmation, persist an audit record and report each step's outcome. Use disposable test accounts for verification.
- Separate normal quota exhaustion from suspected abuse. Return clear limit/reset feedback for normal users. For repeated abuse, first record evidence and apply bounded, expiring throttles on the relevant endpoint. Give operators a dry-run mode, an expiry, an override and a review queue. Consider temporary suspension only after a verified pattern and an approved policy. Permanent suspension or deletion requires a human decision. Shared IPs, retries and payment callbacks must be included in false-positive tests.
- Audit who performed an action, on which object, when, the reason, and whether it succeeded. Exclude raw tokens, documents and unnecessary personal data. [OWASP logging guidance](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html)

### 3. Build publishing that reaches the intended page

- **Announcements:** add title, message, severity, optional responsive image, alt text, CTA label and destination, audience, placement, schedule and expiry. Provide desktop/mobile preview and real Draft, Published, Expired and Withdrawn states. Validate file types, limit file size, use approved asset storage, allow only safe link destinations and keep publish history with rollback. Start with dashboard and public-site placements chosen expressly in the editor.
- **Feature controls:** maintain a registry describing each flag, its affected routes, user experience when disabled, owner, rollout state and history. Confirm that the website, extension and backend agree. Preserve billing and entitlement rules. Preview, publish and roll back each change independently.
- **CMS:** use typed, page-specific fields for sections the deployed product actually renders. Add versioned drafts, preview, publish confirmation and revision comparison. Keep maintenance as a separate control with schedule, a recovery path and service-status behavior. Confirm persistence and downstream visibility before calling anything published.
- **SEO:** show title, description, canonical, robots, social image and sitemap data by public page. Use a versioned static publishing or server-rendered metadata path compatible with Netlify. Compare staged and public response HTML and headers, then show the observed live revision. Keep `llms.txt` in a separate tool. [Google guidance on canonical URLs](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls) · [Google guidance on robots metadata](https://developers.google.com/search/docs/crawling-indexing/robots-meta-tag)

### 4. Give the admin panel one clear navigation

| Destination | Default view |
| --- | --- |
| Overview | Health, activation, recent incidents, and the three most useful charts: p95 latency, new users, and feature failures |
| Users | Filtered user list, redacted inspector, account actions |
| Content | Announcements, CMS drafts and publication history |
| Features | Flag status, rollout scope and maintenance controls |
| Search & discovery | Public-page SEO health, publish status and validation |
| Operations | Rate-limit trends, abuse review, audit trail and extension reliability |

Use the existing JobXApply visual tokens. Show date range, time zone, source, last refresh and clear empty/error states for charts. Display tables for exact values and status history. Reserve the first viewport for the primary action and most actionable data.

## Release gates

1. **Privacy and speed:** redaction and role tests, cross-account isolation, cached identity transitions, error states and recorded p95 measurements.
2. **Moderation:** protected users remain protected, retries are idempotent, audit entries are complete, temporary controls expire, and synthetic account erasure meets approved retention requirements.
3. **Publishing:** verify banner text, image/alt and CTA on public surfaces, expiry and rollback, each feature's real entry points, CMS read-after-publish, and SEO values in fetched HTML and headers.
4. **Operator walkthrough:** complete the common tasks on desktop, mobile and keyboard. Test against disposable accounts and a staging deployment before a production release.

This audit did not inspect a live user's profile, attempt deletion, change account state, publish content, or deploy code.
