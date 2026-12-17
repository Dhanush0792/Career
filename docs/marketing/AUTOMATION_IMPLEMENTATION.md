# Marketing implementation and release handoff

For this release, the owner reports all five migrations applied. Use the [release candidate](../JOBXAPPLY_RELEASE_CANDIDATE.md) for rollout and keep delivery paused. Provider activation instructions below require separate approval.

The optional Gmail transport is documented in [Gmail API compatibility and setup](GMAIL_API_SETUP.md). That handoff adds migration 05 and provider-specific rules. The Resend guidance below applies when Resend is selected.

## What runs

The Owner Console's Communications page reuses the existing authenticated admin gate, server-side role check and admin rate limits. Campaign drafts, approval, scheduling, cancellation, pause, platform queues, reusable email templates and verified outcomes share the existing workspace. Live approval freezes the selected templates and up to 100 consented contacts. Settings collects separate, explicit consent from the verified Google account, with topic selection and withdrawal. Unsubscribe requires a signed URL and uses POST for changes, including mailbox one-click requests. GET displays confirmation without changing consent. Previous suppressions remain effective.

The delivery adapter is separate from the transactional email service. The Resend adapter adds a durable delivery key and list-unsubscribe headers. The PostgreSQL ledger uniquely identifies each campaign/contact/step and stores attempt status. Network calls happen outside transactions. A committed claim that times out, receives an ambiguous response or is stranded by a crash goes to unknown and is never resent automatically. Explicit HTTP 429 defers for one hour with up to three attempts using the same delivery ID. A retry is suppressed if the contact has withdrawn consent. The worker starts at most 20 distinct delivery rows per rolling 24 hours. This is a local ceiling; verify the provider allocation separately.

Signed Resend delivered, bounced and complaint notifications update the ledger. Bounces and complaints suppress the address and queued mail. The owner can reconcile delivered/bounced outcomes from the provider console. An optional approved follow-up becomes due seven days after the primary schedule and waits for confirmed delivery of that primary message. A queued message expires seven days after its due time. Pause and cancellation stop new claims. A previously claimed message can already be in flight.

Daily and seven-day UTC delivery summaries are checkpointed in PostgreSQL and shown in admin. They count rows by latest delivery state and update timestamp, not an immutable event history. They are generated when the worker first runs for the current UTC day. Days skipped by the scheduler do not get individual snapshots. ATS page and successful-use events carry a validated campaign UUID when available, gated by the existing client analytics consent. The admin aggregates matching events for 30 days. Counts reflect coarse existing event deduplication and are neither unique users nor signup/retention attribution.

## Database and retention

Apply migrations `03_marketing_dry_run.sql` followed by `04_marketing_delivery.sql`. The 03 singleton JSONB row is retained for the bounded workspace, with up to 100 campaigns, 100 synthetic recipients and 100 opportunities, plus small approval snapshots. The row lock serializes admin mutations and short claim/quota checks. Recipient email, templates, deliveries and reports are separate relational tables with RLS and revoked API-role privileges. Durable claims survive server restarts, and credentials do not enter those tables. Account deletion nulls contact email and suppresses queued marketing inside the existing deletion transaction. Delivery rows and aggregate summaries remain available. Review a retention and audit export policy before raising caps. Existing drafts and suppression state are preserved on rollback.

## Provider configuration and activation

| Backend configuration | Required setting |
|---|---|
| `DATABASE_URL` | Existing backend-only PostgreSQL connection. Run migrations with the owner, and ensure the backend role has private table access. |
| `MARKETING_LIVE_ENABLED` | Absent or `0` during rollout. Set to `1` only after sender verification and explicit owner approval. |
| `MARKETING_RESEND_API_KEY` | Separate marketing sender credential with send permission, restricted to the verified sending domain where supported. |
| `MARKETING_EMAIL_FROM` | Verified sender in display-name and address format, e.g. JobXApply (MissionHouse) <marketing@your-verified-domain>. |
| `MARKETING_SENDER_DISCLOSURE` | Accurate MissionHouse identity and any required sender disclosures. Confirm applicable requirements before sending. |
| `MARKETING_UNSUBSCRIBE_SECRET` | Stable random backend secret, 32 or more characters. Rotation invalidates existing links. Retain it across releases. |
| `MARKETING_RESEND_WEBHOOK_SECRET` | Marketing webhook's Resend signing secret. Store as a backend secret. |
| `MARKETING_PUBLIC_API_ORIGIN` | Public HTTPS backend origin, without path or trailing slash. |
| `MARKETING_SCHEDULER_SECRET` | Separate random credential of 32 or more characters. Only grants permission to request a queue tick. |
| `MARKETING_DRY_RUN_WORKER` | Legacy switch for the internal 30-second loop. Leave off when using an external scheduler. Live sends still require the separate live flag and explicit live campaign approval. |

Public sender-domain DNS was previously NXDOMAIN. Verify the real domain in Resend and wait for provider-confirmed SPF and DKIM. Publish and verify DMARC for the chosen From domain and confirm alignment, current limits and provider policies. This adapter uses HTTPS rather than SMTP. Resend accepted indicates API acceptance. Confirm delivered and unsubscribe behavior with an explicitly authorized seed mailbox before scheduling real subscribers. Use a marketing-only provider account or isolation that lets the webhook receive marketing events separately. Point it at `/api/marketing/resend-webhook` for delivered, bounced and complaint events. Unmatched provider IDs receive a retryable response because events can arrive before the acceptance row commits. The transactional Resend credential and its webhook handling stay separate.

## Scheduling without an owner computer

The backend exposes dedicated-secret POST `/api/marketing/tick`. Run `node scripts/run-marketing-tick.mjs` from an authorized hosted scheduler with the backend origin and matching scheduler secret. Use a 90-second or longer request budget for a cold start. The endpoint drains at most one delivery and records report checkpoints. A proposed hourly cadence at minute 17 supports the 20-recipient daily pilot without constant keepalive. No external schedule has been created or exercised.

GitHub Actions is a zero-cost candidate on a standard public runner or within a private repository's included minutes. Confirm budget limits, default-branch eligibility and scheduling policy. Add a workflow without repository write permissions and store the scheduler credential as a repository secret. GitHub documents possible delays, dropped runs and inactivity stops. Render free web services sleep on idle and cold starts take time. Supabase Cron is another candidate if enabled, but its documented pg_net queue can expose decrypted authorization headers to roles with database login. Review access before using it. No tested zero-cost punctuality guarantee. [GitHub billing](https://docs.github.com/en/actions/concepts/billing-and-usage) · [GitHub schedule](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule) · [Render free](https://render.com/docs/free) · [Supabase scheduling](https://supabase.com/docs/guides/functions/schedule-functions)

LinkedIn, X, Facebook, Instagram, Threads, Pinterest and Telegram remain manual queues. No platform credentials were provisioned. LinkedIn requires approved Community Management access, Meta requires account tokens and publishing permissions, Pinterest requires app authorization, and Telegram needs a bot with publication rights for the channel. X has usage-based API billing. [LinkedIn](https://learn.microsoft.com/en-us/linkedin/marketing/community-management/community-management-overview) · [Facebook Posts](https://developers.facebook.com/documentation/pages-api/posts) · [X pricing](https://github.com/xdevplatform/docs/blob/main/x-api/getting-started/pricing.mdx) · [Telegram](https://core.telegram.org/bots/api#sendmessage)

## Ordered release and rollback

1. Review the isolated marketing diff and the consent/disclosure policy. Take a database backup. After separate approval, apply 03 and 04 to the intended environment in order.
2. Release backend and Netlify assets with live disabled, workspace paused and no scheduler. Verify authenticated Settings, admin controls and public unsubscribe in a test account. Confirm production HTML and versioned JPEG before refreshing LinkedIn's preview. The previous public check found the old banner and a 404 for the new version. Local asset delivery now passes.
3. Configure and verify the provider and webhook. Exercise a hosted scheduler tick while live is disabled. Observe cold-start status, duration and report timestamp. Confirm that logs omit secrets and recipient data.
4. Only after explicit campaign approval, enable the live flag, confirm the bounded consented audience, approve a specific template and any follow-up, schedule, and resume. Use approved seed recipients first. Inspect delivery and suppression status before enlarging the pilot.
5. To roll back, pause the workspace, disable the scheduler and live flag, and cancel queued campaigns. Roll back application code after confirming no live calls remain in flight. Preserve the tables and signing secret. Keep a working unsubscribe endpoint available for any messages already issued. Review unknown rows against the provider before any manual recovery. Do not drop the tables as routine rollback.

## Local verification

- `node tests/marketing-postgres.cjs` started disposable PostgreSQL 16 on loopback, applied 03/04 twice, checked RLS and grant restrictions, tested HTTP admin/consent authorization, restarted the backend twice, and verified concurrent claims, stranded claims, safe retry, signed webhook replay/bounce ordering, follow-up, reports, withdrawal and tagged analytics deduplication.
- `node tests/marketing-dry-run.cjs` covered lifecycle and mocked provider responses. `node tests/marketing-attribution.cjs` checked local privacy and repeated-event behavior.
- `node tests/marketing-browser.cjs` checked local OG/Twitter image agreement and a 1200×630 JPEG, real mobile downloads at 360, 390 and 414 px, no document overflow, landing UTM and ATS request tagging. Local SEO and public publishing checks also passed.

No production migrations, live promotional email, social publication or external schedule were executed. Hosted end-to-end SMTP/provider reputation, personal mailbox results, actual scheduler reliability, production branding and account-level acquisition remain external checks.

