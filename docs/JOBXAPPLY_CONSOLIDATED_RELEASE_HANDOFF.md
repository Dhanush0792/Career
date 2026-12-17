# JobXApply consolidated release handoff

Historical verification record. The [release candidate](JOBXAPPLY_RELEASE_CANDIDATE.md) records owner completion of all five production migrations and the current approval gates.

Scope: local acceptance and read-only hosted probes. Branch `codex/jobxapply-workspace-release` at `a31e1e7257761c382683da4a8580c576c394b720` plus existing working-tree changes. Use a reviewed release diff. The worktree contains pre-existing extension, marketing and other changes. No commit, push, deploy, hosted SQL mutation, send, checkout activation or Microsoft submission was performed.

| Gate | Decision | Reason |
| --- | --- | --- |
| Controlled production deployment | NO-GO today | Local candidate passed the core gates below. Production migration inventory, private runtime DB grants and explicit deployment authorization remain open. |
| Public Microsoft Edge distribution | NO-GO | Requires hosted OAuth/device acceptance, employer-authorized live PDF attachment, approved disclosure/permissions, official signed ID and acceptance of the signed candidate. |
| Live marketing delivery | NO-GO | Hosted sender authentication, separate credential, signed webhook, scheduler, lawful disclosures, delivery acceptance and campaign approval remain open. |

## Release artifacts

All three existing ZIPs are version **0.2.16** and have the same SHA-256. Database consolidation did not rebuild them. The browser results below describe the earlier 0.2.15 acceptance pass.

`97c48a03a34a5838eb312192148f5783b668e04689b32df38681e4f5ac757e94`

- `backend/jobxapply-edge-extension.zip` is the certification candidate.
- `backend/jobxapply-extension.zip` and `frontend/jobxapply-extension.zip` are matching manual-distribution candidates.

The allowlisted package script checked script syntax and packaged imports. The archive parity fixture confirmed the intended source and omission of mock code. Keep the exact hash with the release record and restart exact-archive acceptance after any shipped source modification.

## Confirmed defects and corrections

- Two Settings controls updated the same marketing preference. One displayed stale local state instead of server confirmation. Kept the explicit subscribe and withdrawal controls with topic selection. Verified both in Edge against a controlled API.
- The legacy session test timed out on an obsolete JWT-only pairing response and website-tab renewal. Replaced those success assumptions with an exact-ZIP rejection check. Current expiry, renewal and account switching are verified separately.
- The SEO regression still expected an authenticated résumé destination in the public footer. Updated the assertion to require the public information page. The canonical route and product copy were preserved.
- Live-marketing readiness previously allowed missing signing material or reuse of the transactional key. The provider now fails closed for both. Local environment documentation has empty secret placeholders and disabled defaults.
- The extension and marketing branches both use migration prefix 03. Their files and schema objects are distinct. Do not run a number-only migration loader or rename historical identifiers. Use the full-name order below.

## Current verification

| Type | Result |
| --- | --- |
| Exact-ZIP Edge with controlled endpoints | Delayed profile fetch preserved a newer save and an unsaved edit. Out-of-order fetches honored the latest request; persona change rejected a late response. Offline save and reconnect retained both versions. A → B → A across browser restarts preserved encrypted vault, documents and tracker, and rejected cross-account profile and Pro cache responses. Conflict resolution preserved the draft and retried the reviewed revision. |
| Exact-ZIP Edge with real loopback API and PostgreSQL | Device read succeeded, out-of-scope read returned 403, native renewal worked without a website tab, and rotated access read succeeded. PostgreSQL verified expiry, replay, concurrent rotation, installation/origin binding, suspension, revocation and deletion. Device issuance was seeded locally. |
| Extension UI and packages | Edge reproduced 12 verified autofill writes on a controlled Greenhouse form. Packaged sidebar PDF download and résumé preview/attachment passed. Legacy 0.2.5 → 0.2.15 preserved ciphertext, reopened vault, personas, document, tracker and pending state. The 0.2.6 package was unavailable for a new run. Complete interactive coverage and manual Chrome acceptance remain open. |
| Local application regression | Extension checks 104/104, acquisition 24/24, SEO 32/32, marketing closure and publishing passed. Edge checked 28 routes under strict script CSP. Controlled checkout browser tests confirmed the paused flow and fake-payment controls. No production payment was attempted. |
| Local marketing PostgreSQL and mocked provider | Verified opt-in, authorization, approval, scheduling, restart, simultaneous claims, 20-of-21 claim cap, rejection of unauthorized scheduler calls, retry semantics, ambiguous-send quarantine, signed webhook replay/order, unsubscribe, follow-up and reports. Tagged ATS events persisted with duplicate suppression. Provider calls used mocked responses. |
| Local marketing/browser assets | Versioned 1200×630 JPEG resolves and matches OG/Twitter URLs. Valid JPEG exports at 360/390/414 px without page overflow. UTM and consented ATS event were observed. Browser Settings requests used a controlled API. |
| Read-only hosted probes | Render status returned 200. Unauthenticated GET for the marketing unsubscribe route returned 401, not the candidate's invalid-token behavior. Netlify versioned social JPEG returned 404. Reported sender root and DMARC DNS queries returned NXDOMAIN. No hosted scheduler call or signed webhook was attempted. |

The database consolidation fixture applies the five pending source migrations in order twice and separately runs the SQL Editor bundle twice. It models the owner's stated 26-table baseline with three synthetic users. Expected final count is 35. It checks RLS, effective table/column/sequence privileges for ordinary API roles, postgres runtime access and provider isolation. PostgreSQL fixture evidence does not establish hosted effective grants.

## Exact SQL sequence

1. Confirm the established baseline and effective role grants. Review `backend/migrations/01_enable_rls.sql` only as a separate baseline migration if absent. It covers existing application tables and is broader than this additive release.
2. `backend/migrations/02_extension_pairing_sessions.sql`.
3. `backend/migrations/03_extension_device_sessions.sql`.
4. `backend/migrations/03_marketing_dry_run.sql`.
5. `backend/migrations/04_marketing_delivery.sql`.
6. `backend/migrations/05_marketing_delivery_provider.sql`.

Run [preflight.sql](../backend/migrations/production-release/preflight.sql) as `postgres` first. Confirm 26 public tables, three users and empty drift/privilege arrays. After separate approval and a backup, run the entire [apply.sql](../backend/migrations/production-release/apply.sql) in one SQL Editor submission. It uses one transaction, bounded locks, and before/after guards. If a guard fails, stop and review the results. Do not also run the five individual files. Run [postflight.sql](../backend/migrations/production-release/postflight.sql) afterward and confirm 35 public tables, unchanged user count, no drift and no ordinary API privileges. The policy and runtime audit uses effective privileges, including inherited grants.

The nine additions are `extension_pairing_sessions`, `extension_device_sessions`, `extension_device_renewal_history`, `extension_revoked_google_sessions`, `marketing_workspace`, `marketing_contacts`, `marketing_templates`, `marketing_deliveries`, and `marketing_reports`. Migration 05 adds a column and index to `marketing_deliveries`. No baseline 01 replay is necessary on the stated production schema. Track full filenames to distinguish the two 03 migrations.

## Configuration to provide

**Reply with non-secret identifiers only:** the sender domain or dedicated marketing subdomain you actually control, the intended From address/display name, the approved sender disclosure text, and the repository or organization intended to host the scheduler. Also confirm whether you have dashboard access to the relevant DNS, Resend, Render and GitHub projects. A redacted provider screenshot can attest to domain verification or approved settings. Do not paste any secrets in chat.

The checkout's environment had no populated marketing, Resend or SMTP configuration keys available for verification. Private dashboards and hosted secrets were not inspected. The NXDOMAIN result for the reported domain means it cannot be treated as a verified send identity. The current backend uses Resend HTTPS for email; this release introduces no SMTP requirement. Verify SPF/DKIM in Resend and DMARC and alignment in DNS. Confirm the provider project and no-cost allowance before provisioning. [Resend verified domains](https://resend.com/docs/dashboard/domains/introduction)

| Location | Owner-set variables and controls |
| --- | --- |
| Render existing runtime | Preserve `NODE_ENV=production`, validated `DATABASE_URL`, TLS verification settings, `SUPABASE_URL`, `SUPABASE_JWT_SECRET`, `JWT_SECRET`, `ADMIN_EMAILS`, configured CORS origins and existing payment/legal secrets. Verify `SUPABASE_SERVICE_ROLE_KEY` where account deletion requires it. Keep `ENABLE_PUBLIC_CHECKOUT=false`. |
| Render extension | Retain stable shared `EXTENSION_PAIRING_KEY` (32 random bytes hex). Set exact `ALLOWED_EXTENSION_IDS` for approved test installs. Manual unpacked identity is `knilojmcoopohbcnkclbikgfcnbblhnl`. Signed Edge ID also needs a reviewed website allowlist update when available. |
| Render marketing staging | Set `MARKETING_LIVE_ENABLED=0` and `MARKETING_DRY_RUN_WORKER=0`. Store `MARKETING_EMAIL_FROM`, `MARKETING_SENDER_DISCLOSURE`, separate `MARKETING_RESEND_API_KEY`, signing `MARKETING_RESEND_WEBHOOK_SECRET` and stable `MARKETING_UNSUBSCRIBE_SECRET` (32+ characters). Keep separate from transactional `RESEND_API_KEY`. Add the real HTTPS `MARKETING_PUBLIC_API_ORIGIN` without a path. |
| Optional Gmail compatibility | Both providers can stay unconfigured for database rollout. For a later authorized pilot, `MARKETING_EMAIL_PROVIDER=gmail` selects the send-only Gmail adapter. Provision `MARKETING_GMAIL_CLIENT_ID`, `MARKETING_GMAIL_CLIENT_SECRET` and `MARKETING_GMAIL_REFRESH_TOKEN` only in secret storage. Keep `MARKETING_LIVE_ENABLED=0` until separately approved. Gmail does not confirm delivery and blocks delivery-dependent follow-ups. Transactional Resend remains separate. [Gmail setup guide](marketing/GMAIL_API_SETUP.md) |
| Scheduler | Store the same separate 32+ character `MARKETING_SCHEDULER_SECRET` in Render and the scheduler secret store. Set `MARKETING_PUBLIC_API_ORIGIN` to the released backend. Run `node scripts/run-marketing-tick.mjs` on Node 22+ with minimal permissions. Make the first dispatch manual while paused and live-disabled. Verify response, report timestamp and Render cold-start behavior before authorizing an hourly schedule. |

When the actual released endpoint is available, configure the marketing Resend webhook for `email.delivered`, `email.bounced` and `email.complained` at `https://<backend-host>/api/marketing/resend-webhook`. Restrict event scope to the marketing sender/project. Use provider-signed synthetic test events if available. Keep live disabled until seed and campaign sending are separately approved. There is no hosted job configured in this worktree. GitHub scheduled actions can be delayed or dropped and require the default branch. Render free hosting sleeps. Do not infer a timing guarantee from the successful loopback ticks. [GitHub scheduling](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule) · [Render free hosting](https://render.com/docs/free)

## Controlled rollout and rollback

1. Authorize a narrow release diff, confirm linked branch and hosts, take a database and affected test-vault backup, then follow the SQL order above.
2. Deploy the backend first with checkout and live marketing off and queue paused. Verify expected revision, API health, legal config, DB grants, no unauthenticated admin access and staging Google login, extension issue/redeem/revoke and renewal.
3. Deploy the matching frontend. Verify raw production OG/Twitter metadata, favicon and versioned JPEG HTTP 200 and SHA-256 parity. Confirm authenticated settings and admin controls. Test one hosted scheduler tick with no send enabled. Only then run an owner-approved signed webhook fixture on the hosted endpoint.
4. Give the candidate ZIP only to approved test accounts. Verify authorized live portal attachment without submitting, review interactions and permission scope, then complete Partner Center gates. Validate the official ID and signed package before public use.
5. Roll back by pausing marketing and cancelling queued campaigns, disabling the scheduler and live flag, then restoring a compatible backend/frontend pair and withdrawing the new ZIP. Revoke affected device sessions if necessary. Preserve the additive migrations, encrypted data and unsubscribe signing secret. Keep unsubscribe working for any issued mail. Avoid loading older workers over current mixed-key vaults.

## Edge submission draft

- Name: JobXApply Autofill. Description: “Reuse a saved JobXApply profile to fill supported fields on an application form. Review suggested answers and attachments before submitting yourself.”
- Reviewer flow: use an approved test Google account to pair via the setup page; open a controlled supported form, try autofill, review the PDF attachment, disconnect and verify the saved vault remains. Provide test access through Partner Center's approved route after owner authorization.
- Provide the actual listing icons and screenshots with fictional data, privacy-policy link, scope and handling of profile/document data, and justification for storage, tab interaction, scripting, side panel, context menu and broad host permissions. Review broad host permissions and automatic content-script injection before filing. [Microsoft Edge publishing requirements](https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/publish-extension)

Maintenance: prefer the exact ZIP fixtures over direct source-only tests. Use `JXA_COMBINED_DEVICE_HTTP=1` with `node tests/marketing-postgres.cjs` for disposable PostgreSQL plus native Edge verification, and use `JXA_UPGRADE_BASES` to limit to actually retained, provenance-checked old builds. Keep `node tests/extension-session-edge.cjs` for obsolete credentials and `node tests/extension-device-edge.cjs` for supported device flow. Preserve release hashes, fixture boundaries and the distinction between provider acceptance and recipient delivery.

