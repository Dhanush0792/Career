# JobXApply final release handoff

Historical extension acceptance record. The [release candidate](JOBXAPPLY_RELEASE_CANDIDATE.md) supersedes the database and deployment instructions below.

## Decisions

| Scope | Decision |
| --- | --- |
| Controlled production deployment | GO for an owner-approved, gated smoke rollout after pinning the reviewed working-tree changes in a release commit and checking production runtime grants. Checkout and live marketing stay disabled. |
| Public Edge distribution | NO-GO pending hosted Google and signed-store acceptance, reviewer and privacy approval, and live attachment acceptance on an authorized test listing. |
| Live marketing | NO-GO. Controlled acceptance passed. Verified sender, disclosures, provider webhook delivery, and owner approval are outstanding. |
| Paid checkout | NO-GO. Outside this rollout. Keep public and allowlisted checkout disabled. |

The current checkout is based on commit `a31e1e7257761c382683da4a8580c576c394b720` with uncommitted release changes. That commit by itself is not the release. After reviewing the exact intended files, the owner must authorize a release commit and record its full SHA before deployment. Use the same release SHA for Render and Netlify. Exclude local secrets, test material and unrelated working changes when preparing the release.

## Artifact and evidence

- Edge 0.2.16 candidate `backend/jobxapply-edge-extension.zip`, mirrored at `backend/jobxapply-extension.zip` and `frontend/jobxapply-extension.zip`. SHA-256 for all three copies is `97c48a03a34a5838eb312192148f5783b668e04689b32df38681e4f5ac757e94`.
- Recovered authentic 0.2.6 from Git blob `32828ac18c370cd1864b213f4222e09d231904cb`, SHA-256 `9f4e1c7bb09c0ee7a60161191b55bf46f04ce70c0a4b257e1311ab67cd433eef`. The actual mixed-key Edge restart upgrade from that package to exact 0.2.15 passed. Vault, personas, document bytes, tracker, pending state, and the single worker check passed. The earlier 0.2.5 upgrade also passed.
- A 0.2.15 Edge fixture reproduced a late save response replacing the outgoing encrypted draft during disconnect and account switching. Version 0.2.16 invalidates the workspace generation before network revocation. The exact replacement ZIP passed A → B → A with late profile pull, save and entitlement responses, both 0.2.5 and authentic 0.2.6 mixed-key restarts, and the delayed-sync and repeated-conflict suites. This was the confirmed release-blocking reason to replace the frozen ZIP.
- Marketing. Real Edge clicks sent consent and withdrawal through the shipped settings controller with controlled responses. Ran the disposable PostgreSQL suite and browser, dry-run, closure and attribution suites. Evidence covers lifecycle and audience freezing, scheduling and cancellation, durable claims, retries and crash recovery, follow-up, signed webhooks and unsubscribe, scheduler authorization, pause, reports, and controlled analytics. Controlled provider tests and database fixtures exercised delivery decisions without sending mail. Browser tests confirmed current local social JPEG metadata and mobile conversion routes. An actual local admin deletion against disposable PostgreSQL anonymized the contact and suppressed its queued delivery. Hosted self-deletion from an ordinary Google account and real provider delivery remain unverified.
- Production homepage returned HTTP 200 under a LinkedIn crawler user agent and still referenced the old banner. The new social JPEG returned HTTP 404. This is a rollout check, independent of extension packaging.

## Database preflight and ordered migration

Run from the repository root using an authorized PostgreSQL migration connection and a verified backup. Check the database identity and version first. These are additive, transactional migrations. Two names start with 03, so apply by full filename in the order below. Do not identify migrations by numeric prefix alone.

```sql
SELECT current_database(), current_user, version();
SELECT to_regclass('public.users') AS users,
       to_regprocedure('gen_random_uuid()') AS uuid_generator;
SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated');
SELECT count(*) AS baseline_user_count FROM public.users;
SELECT to_regclass('public.marketing_workspace') AS existing_marketing_workspace;
```

```powershell
$files = @(
  '02_extension_pairing_sessions.sql',
  '03_extension_device_sessions.sql',
  '03_marketing_dry_run.sql',
  '04_marketing_delivery.sql'
)
foreach ($file in $files) {
  psql -X -v ON_ERROR_STOP=1 -f (Join-Path 'backend/migrations' $file)
  if ($LASTEXITCODE -ne 0) { throw "Migration failed at $file" }
}
```

Use the preconfigured migration connection rather than putting a password in arguments or shell history. Record names and checksums. Rehearsal applied all four twice to disposable PostgreSQL. All nine tables had RLS, anonymous and authenticated clients lacked SELECT, an existing user survived, and the new workspace was paused. Reapplying 03 does not reset an existing workspace. The two extension migrations require users to exist. The marketing delivery FK requires its contacts table within 04, and marketing code needs the 03 workspace row.

```sql
SELECT c.relname, c.relrowsecurity,
       has_table_privilege('anon', c.oid, 'SELECT') AS anon_select,
       has_table_privilege('authenticated', c.oid, 'SELECT') AS authenticated_select
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public' AND c.relkind='r'
  AND (c.relname LIKE 'extension_%' OR c.relname LIKE 'marketing_%')
ORDER BY c.relname;
SELECT count(*) AS user_count_after FROM public.users;
SELECT state->>'paused' AS paused FROM public.marketing_workspace WHERE id=1;
SELECT tablename, indexname FROM pg_indexes WHERE schemaname='public'
  AND (tablename LIKE 'extension_%' OR tablename LIKE 'marketing_%');
```

Expect nine tables, RLS true and both client privileges false. Compare user counts under a write freeze or account for known concurrent user changes. Confirm pause on the actual workspace. Verify real CRUD access as the backend runtime role in a rolled-back transaction. Table grants alone do not bypass RLS. If the runtime role is distinct from the owner, have the database owner approve private grants and role-scoped policies where required. Never grant those rights to public API roles.

## Configuration and rollout

| Value | Requirement |
| --- | --- |
| Existing Render secrets | Preserve DATABASE_URL, JWT_SECRET, SUPABASE_JWT_SECRET and existing Google/Supabase configuration. Keep SUPABASE_SERVICE_ROLE_KEY private where required for provider deletion. Preserve existing Razorpay credentials and webhook configuration without initiating checkout. |
| Existing identity and origin settings | Keep SUPABASE_URL and ADMIN_EMAILS correct. Set ALLOWED_EXTENSION_IDS to the exact approved IDs, including manual ID knilojmcoopohbcnkclbikgfcnbblhnl if distributed. Add the store-signed ID to this allowlist and the website pin in frontend/shared-shell.js after verification. |
| Pairing secret | Keep EXTENSION_PAIRING_KEY as one shared, independent 32-byte hex secret across backend replicas. |
| Marketing controls | Set MARKETING_LIVE_ENABLED=0 and MARKETING_DRY_RUN_WORKER=0. Keep workspace paused and the external schedule disabled initially. Keep ENABLE_PUBLIC_CHECKOUT=false and remove LIVE_CHECKOUT_EMAILS for this rollout. |
| Marketing scheduler and links | Supply separate backend secrets MARKETING_SCHEDULER_SECRET and MARKETING_UNSUBSCRIBE_SECRET, each at least 32 characters. Set MARKETING_PUBLIC_API_ORIGIN to the public HTTPS API origin. Preserve the unsubscribe secret for existing links. |
| Later live marketing only | MARKETING_RESEND_API_KEY, MARKETING_RESEND_WEBHOOK_SECRET, MARKETING_EMAIL_FROM and MARKETING_SENDER_DISCLOSURE require owner and provider approval. Keep the marketing sender key independent of transactional RESEND_API_KEY. |

1. Deploy the reviewed backend SHA to Render first. Check readiness and confirm checkout and live send are disabled. Publish Netlify from the same SHA with the frontend directory and existing edge functions. Keep Google Auth callback and exact API origins configured. Publish the candidate ZIP only to the controlled test group.
2. With a normal Google test account, verify website sign-in and consent, one-time pairing, closed-site renewal, logout, persona and account switching, encrypted vault reopening, and two-device conflict recovery. Verify the authorized listing and approved PDF without submitting an application.
3. With workspace paused and live delivery disabled, set local scheduler variables from the approved secret store and run `node scripts/run-marketing-tick.mjs`. Expect HTTP 200 and zero live deliveries. Check a wrong credential returns 403 in a test environment. Then, with explicit schedule approval, enable only the chosen scheduler and keep the internal worker disabled. Verify cancel, pause and dry-run reporting before any live approval.
4. On Netlify, verify homepage OG and X URLs are the versioned 1200 × 630 image. HEAD the JPEG and check HTTP 200 and image/jpeg. Refresh the LinkedIn inspector and Facebook debugger and check fresh sharing previews. Keep old URLs serving for existing shares.
5. For rollback, disable live and scheduler flags, pause the workspace, withdraw the new ZIP, and retain both migration families, suppression history and user data. Restore known compatible Render and Netlify builds that keep passcode bearer authorization disabled. Revoke affected device sessions if withdrawing the build. Do not reinstall an old worker over mixed-key storage. Recover browser data only from a verified backup.

## Edge submission materials

**Name** JobXApply Autofill
**Description** Prepare job applications using your JobXApply Career Profile. Review detected fields, attach approved documents on supported forms and track your applications. You decide what to fill and submit. Some tailoring features require an eligible plan.

Storage keeps device credentials and separate account vaults. Tabs identifies the current job and opens the selected workspace. Scripting injects or reconnects packaged portal logic and verifies same-account profile handoff. Side panel presents progress, review and documents. Context menus provide a user-initiated shortcut. Broad host and content access supports employer-branded application forms. Explain the scope explicitly in Partner Center and have it reviewed before listing. The package uses bundled executable code and calls the service for data.

Disclose Google account identity, Career Profile fields, documents, saved answers, job/tracker records and usage information. Confirm retention, consent, account deletion and diagnostics with the legal operator before attestation. Link [privacy and terms](https://jobxapply.netlify.app/privacy-terms.html) and [support](https://jobxapply.netlify.app/contact.html).

The 0.2.15 screenshots show UI unchanged in 0.2.16 and are at docs/marketing/edge-store/connect-profile.png and docs/marketing/edge-store/profile-workspace.png. For reviewer notes, provide a permitted ordinary Google test account path, explain pairing, and provide the controlled test listing and approved PDF. Instruct reviewers to check preparation, review and attachment without submission. Signed-origin pairing and store-managed updates require the official Edge ID and signed build. [Microsoft Edge publishing guide](https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/publish-extension)
