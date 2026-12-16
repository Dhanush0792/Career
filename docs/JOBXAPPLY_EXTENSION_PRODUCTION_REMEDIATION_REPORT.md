# JobXApply extension production remediation

## Release decision

Version 0.2.6 resolves EDGE-01 and EDGE-02 at the package level. Edge submission, public Edge distribution, manual Chromium distribution, Free onboarding, production authentication and pairing, and paid functionality are each **NO-GO** for release. The candidate passed controlled installation and autofill. Account and security acceptance remain open.

## Changes and artifacts

Base revision 69446919d003869bd8ebe1bde3832911e86ea41b, with pending cover-letter changes included from the working tree. The previous ZIP was 0.2.5 with SHA-256 4b6c46216937772697c0ba77266f5d48554a343a2867e943da1a24f3a8183a51. The release pipeline now checks explicit manifest references, staged JavaScript syntax and relative imports, generated module consistency, and selected forbidden files and source markers. It prints a per-file inventory with hashes and copies a single archive to all destinations. Archive timestamps may vary between builds.

The mock profile module moved to tests/fixtures/extension. The worker no longer imports it, accepts its obsolete message, or automatically deletes profiles with fixture-like names or school values on installation. No user profile migration was added.

All three ZIPs have SHA-256 9f4e1c7bb09c0ee7a60161191b55bf46f04ce70c0a4b257e1311ab67cd433eef.

- Edge candidate: backend/jobxapply-edge-extension.zip
- Manual: frontend/jobxapply-extension.zip and backend/jobxapply-extension.zip

The candidates retain the same public manifest key. The derived unpacked ID is knilojmcoopohbcnkclbikgfcnbblhnl. The official store ID and its production callback and allowlisting remain unverified. Continue exact-origin validation and server authentication for either channel.

## Results

- PASS. Archive integrity, version, per-file byte equality with extension source, and absence of the mock module and handler across all copies with python tests/extension-release-artifacts.py.
- PASS. Exact manual ZIP extracted and installed in a fresh Edge 159 profile. Controlled Greenhouse fixture verified 12 writes in about 2.1 seconds and preserved existing email. The Edge candidate has identical bytes.
- PASS. Direct node extension/test-verifier.js reported 104/104. The npm wrapper returned an error in this environment and needs separate investigation.
- PASS. Profile match and default résumé suites passed 2/2.
- NOT TESTED. Runtime rejection of obsolete mock messages, update preservation with existing browser data, Chrome/Brave/Vivaldi/Opera, real portal interactions, PDF preview and attachment, complete control inventory, conflict and cross-account sync, and entitlement lifecycle.
- NOT TESTED. Production secrets and dependency audits beyond build checks. No production mutation, portal submission, checkout, or payment.

## Authentication and remaining engineering

The setup page generates a pairing code with Math.random, stores it and its expiry in browser storage, and includes it in its diagnostic log. The popup checks it in the website browser context. This does not implement server-side single-use redemption. The background also uses a reusable passcode hash as a cloud bearer fallback, while local vault decryption separately needs the passcode. These paths were inspected and remain unchanged. Synchronization changes were outside this completed remediation slice.

First implement server-issued short-lived, single-use pairing and migrate cloud authorization to Google-backed sessions while preserving local vault access. Independently verify account binding, expiry, revocation, rate limiting, atomic redemption, session refresh, and isolation in controlled tests. Next run the interactive matrix, sync and entitlement tests, real portal checks without submission, and document export checks against the final ZIP. Once the owner can provide the official ID and reviewer-access conditions, verify CORS, OAuth and store updates. Antigravity should rerun all gates against the exact release hashes before the owner approves submission.

## 0.2.7 authentication update
- PASS pairing store tests covering concurrent consumption, regeneration, expiry and restart. Google session validation and exact origin rules added at the route boundary. A deployed end-to-end OAuth and pairing run remains pending.
- PASS archive version, source parity and matching SHA-256 for all three 0.2.7 ZIPs. Hash b2a46378ac0a3f28857eae75f83086aa99bee3a5ade3ccca42da0dc858ff86d1.
- Open release gates include ordinary Google signup, refresh and reauthentication behavior, login/logout isolation, encrypted vault round trip, and reviewer access with the official Edge ID. For multiple backend instances, replace the in-memory pairing store with a shared store supporting atomic consumption.

## 0.2.8 PostgreSQL pairing and Edge upgrade evidence

- Pairing persistence now requires PostgreSQL, a dedicated 32-byte hex EXTENSION_PAIRING_KEY and the durable database rate limiter. The database stores a hash of each 96-bit code and an AES-GCM-encrypted access token bound to the account and code hash. Issuing a replacement invalidates the old code. An atomic DELETE RETURNING consumes a valid code. The pairing endpoint revalidates the original Google access token and account before returning it.
- The website OAuth callback no longer sends tokens directly to an extension detected on the page. Existing extension users land on Extension Setup after Google sign-in. The extension accepts pairing only through the server path. The backend refuses obsolete passcode bearer credentials. A local vault passcode still decrypts saved data.
- Disconnect and same-account authentication retain local vault and pending state. A different account is refused where an existing owner email is known. Use separate Edge browser profiles while account-scoped migration and arbitrary account switching remain unfinished. Back up the existing browser profile before a manual upgrade. If it fails, keep the installation and data directory intact and recover from the backup. Uninstalling can remove extension storage.
- PASS PostgreSQL 16 disposable migration and atomic SQL redemption, one winner from 16 concurrent attempts. PASS adapter encryption and failure tests. PASS local HTTP, legacy bearer returned 401, unavailable persistence returned 503, unrelated origin returned 403. These HTTP checks did not exercise a real Google exchange.
- PASS fresh Edge 159 loaded the exact 0.2.8 ZIP and verified 12 writes in a controlled Greenhouse form. PASS Edge upgrade from checked-in 0.2.5 in the same browser profile, preserving fixture encrypted profile, two personas, tracker state and pending revision. The preserved ciphertext decrypted in 0.2.8. Documents and 0.2.6 upgrade remain unverified.
- PASS npm.cmd run test:extension 104/104 in the same environment where PowerShell resolved npm to npm.ps1 and returned status 1. Using the CMD shim avoids the observed wrapper failure. Root cause inside the PowerShell shim or its environment has not been established.
- Package filename and known private-key or live-secret marker scans found no matches in runtime JS. The broader dependency, remote-code, messaging and permission audits and the full interactive matrix remain open.
- All three local ZIPs have SHA-256 d446071d23de030b969c8f3984922a687d3a90a55a9e1d7bb2549b31290170bb.

### Deployment order and rollback

1. With approval, back up PostgreSQL and run backend/migrations/02_extension_pairing_sessions.sql with the database migration role. Verify ordinary client roles have no direct table access and the backend database role can read and write.
2. Configure the same independently generated EXTENSION_PAIRING_KEY on all backend replicas using the host secret manager. Configure ALLOWED_EXTENSION_IDS with the verified manual ID and the official Edge ID once obtained. Never record the key in the repo or diagnostic output.
3. Deploy backend before website setup and ZIP. Test Google sign-in, code issue and redeem, replay, logout, expiry and reopening an encrypted account before public distribution. Confirm refresh and account lifecycle with ordinary test accounts.
4. If rollback is necessary, withdraw the new download and use a backend revision that preserves rejection of passcode bearer credentials. Keep the additive database table and existing user records intact. Rotate the pairing key if needed to invalidate pending codes. Rollback is not verified against a live environment.

The Microsoft-assigned ID is required to verify the signed install, add its exact chrome-extension origin to the backend allowlist, test actual pairing and profile calls with that origin, and validate updates from Edge Add-ons. The existing Google callback is a website URL. Confirm its live redirect and do not add an extension OAuth callback unless the flow actually requires one.

Release decision remains NO-GO. Google session refresh inside the extension, cross-account switching, signed Edge acceptance, 0.2.6 upgrade, and the outstanding interaction and security checks are not complete.

## 0.2.8 upgrade and 0.2.9 session recovery follow-up

- PASS Edge upgrade from the retained 0.2.6 extraction to the exact 0.2.8 ZIP. In the same browser profile, reopened the encrypted fixture and confirmed intact persona, tracker, saved document metadata and pending state. This check did not exercise cloud document bytes.
- PASS Google sign-in and Extension Setup button routing in the 0.2.8 popup. Destinations were intercepted for deterministic verification. Real Google sign-in was not exercised.
- Fixed expiry messaging and cloud profile 401 recovery without removing saved local data. Updated disconnect messaging and account-switch guidance. The exact 0.2.9 ZIP passed expired-session, mocked pairing and disconnect-retention checks in Edge. All copies match SHA-256 46155ed4a51a7f611e98c1b78b63f6e288324fa7ad74754b389d71039b77b553.
- PASS 104/104 extension verifier, four targeted match, resume and pairing tests, and the residual JWT, revocation and inert-extraction suite. A production-only backend npm audit identified one moderate transitive semver advisory. Updated the lockfile and reran the audit, which reported zero known advisories.
- Live Google signup, refresh, cancellation, logout propagation, suspension, deletion and cross-account migration remain unverified or incomplete. The extension reconnects after access-token expiry. It does not silently renew the session. Most sidebar controls, full preview/export parity, portal attachments and paid lifecycle remain open in the verification matrix.
- The official Edge ID is needed for exact allowlisting and to test pairing and authenticated API access from the store-signed build. Store-managed install and updates require that signed build. The OAuth redirect is on the website. Unpacked upgrade tests, local vault checks, and website Google sign-in do not require the store ID.

Release decision remains NO-GO. No deployment, migration, checkout change, push, or submission.

## 0.2.10 sidebar and security follow-up

- Restricted full-profile runtime reads to extension pages. Removed the implicit network sync on cached reads so opening a local profile does not replace pending data. A packaged Edge content-script fixture received the expected denial.
- PASS actual sidebar tab clicks and selected-panel state, edited cover-letter preview and dismissal, browser download and PDF signature. PASS obsolete mock runtime message produced no successful response and left profile storage intact. The Greenhouse fixture checks cover-letter file routing, existing attachment preservation and no submission.
- PASS isolated monetization suite 49/49. It exercised Free quotas, cross-account usage operation denial, admin Pro grant and revocation, and tracker retention after downgrade. This did not activate checkout.
- Chrome launched but its extension service worker did not start using the automation loader. Manual loading is unverified. Brave, Vivaldi and Opera were not available in the checked installation paths. No new live portal acceptance is claimed.
- Prior 0.2.5 and 0.2.6 upgrade tests verified encrypted vault reopening on 0.2.8. Direct upgrade to the final 0.2.10 package, full conflict/switching flow, resume preview and real portal attachments remain open. Silent Google session renewal and account-scoped storage migration are incomplete. The extension still requires reconnecting after expiry.
- No bundled private-key or known live-secret marker was found in the earlier scoped source scan. Production environment secrets were not inspected. Runtime permission minimization, broader scanner coverage and the remaining interactive matrix still require verification.
- 0.2.10 package copies match SHA-256 b9e58144ff0ea6ca47b77461f5db07447e86441c4dde596ed0d2f56a00560e90. Release remains NO-GO. The official ID gates signed-origin allowlisting, signed build pairing/profile access, and store updates. The other open items do not depend on it.

## Edge upgrade and résumé preview follow-up

- PASS exact 0.2.10 ZIP upgraded from retained 0.2.5 and 0.2.6 packages in the same Edge profile. Fixture ciphertext reopened and personas, résumé bytes, tracker records and pending state matched.
- PASS exact 0.2.10 sidebar showed the saved résumé PDF in its preview dialog. The Attach button placed the expected filename and identical PDF bytes into an isolated Greenhouse form fixture. The fixture uses the production extension UI and content script with a controlled destination. Public Greenhouse attachment controls were inspected read-only. No real recruiter received a file.
- Fixed the legacy migration reading only careerhub keys and therefore treating populated jobxapply keys as missing. The 0.2.11 migration now reads both key sets and copies only missing values, including preserving explicitly empty values. All 0.2.11 distribution copies match SHA-256 8c9e950dd04d62c957ae1b703ee2ffb2d8cdc91a25f086556df37e56f0d9bb1d.
- Silent Google session renewal is still unimplemented. Pairing transfers a short-lived Google access session, not a renewable device credential. A release implementation needs a revocable device session with rotation and a server-side account/session check, without sharing the website refresh token. Account switching still needs scoped data and an account fence on in-flight storage writes before enabling switching in one browser profile.
- Production approval remains blocked on renewals, account isolation and a real portal attachment test against an authorized test listing. The official Edge ID is a separate requirement for exact allowlisting, signed-package pairing/profile requests and store-managed update acceptance.

The mixed legacy/current fixture exposed a separate upgrade-path concern. When the old unpacked build was replaced externally and Edge restarted, legacy data replaced fixture storage. The exact timing and worker version responsible for that write remain unverified. The current guard passed a focused test for existing keys and idempotence. Do not use that test to certify live upgrade preservation for users with pre-existing careerhub keys. This scenario remains a release blocker and requires an explicit backed-up upgrade path.

## 0.2.12 same-session renewal

- Added silent renewal through an open authenticated JobXApply tab. The extension invokes the website's existing renewal path on the exact app origin and receives only an access token. It checks Google subject and session ID against the paired session, then requires backend verification before saving the refreshed access token. It checks the current stored token before updating. This path requires the same website session to be open and does not provide independent device renewal.
- The account ID is returned by the server after successful pairing and checked during renewal. Cross-account switching remains disabled until persistent owner-scoped storage and in-flight write fencing are implemented.
- Package hash 1781acaad844fe10bc22d7ec7904732f817ec474a9a7f16ab552361bb681fe18 across the three copies. The backend session verifier must ship before the new ZIP is distributed. No production change was made.
- The legacy mixed-key case remains open. Keep the original profile directory and a backup before external replacement. A controlled fixture attachment is not evidence of live upload. Live acceptance needs an authorized sandbox listing and approved test document.

Final 0.2.12 builds use SHA-256 1bac3a2ad7f1e621434af9b1c68173d6ac1d209e5e8a26a4681c74e48804272d across all copies. The first Edge renewal test exposed rejection of trusted extension pages opened as ordinary tabs. The sender check now uses the browser-supplied extension ID and extension URL, so ordinary trusted extension tabs can renew. The exact rebuilt ZIP passed matching-session silent renewal with mocked website and API responses, and disconnect retained local profile data. Standard 0.2.5 and 0.2.6 upgrades passed against the initial 0.2.12 rebuild. These are local tests and do not establish production Google renewal, independent refresh, cross-account switching, or live upload.
