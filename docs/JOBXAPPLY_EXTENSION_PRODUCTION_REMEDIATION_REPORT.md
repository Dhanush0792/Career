# JobXApply 0.2.15 synchronization release candidate

Current status is superseded by the [0.2.16 final release handoff](JOBXAPPLY_FINAL_RELEASE_HANDOFF.md), which includes the authentic 0.2.6 acceptance and the disconnect write-fence correction.

## Artifact and release status

The three distribution ZIPs are byte-identical and match current extension source. The Edge submission candidate is backend/jobxapply-edge-extension.zip. SHA-256 is d9478986c9b41abc6317c786b5c873419cae8c3680d61e97b0e4a51bea611d9b.

The 0.2.14 packaged baseline reproduced Antigravity's data-loss defect. Starting Fetch from Cloud, saving a newer local draft and returning the older response replaced both storage and the visible editor. The 0.2.15 fixture passes the same sequence.

## Changes

- The worker separates profile preview from committing the cloud revision. It serializes profile storage writes and checks request order, account workspace generation, persona, and the local snapshot. The editor separately checks unsaved input before allowing apply and before replacing visible fields.
- Pending edits and reviewed conflicts are scoped to the account and survive restart. Selecting the cloud revision keeps a recoverable copy of the outgoing draft. Keep My Changes retries the reviewed server revision and handles a second conflict. Locally edited alternate personas remain pending when the active persona syncs.
- Serialized profile, persona, document and bridge writes protect pending changes. A delayed entitlement response is fenced to the original workspace. The extension tracker posts the revision it read, and the backend compares that revision inside its existing row lock. Legacy website callers are still accepted without this optional revision.
- Removed redundant activeTab permission. Broad host and content scopes remain for detection and autofill on arbitrary employer sites. Exact website origin and extension account checks remain in force.

## Verification

| Status | Evidence |
|---|---|
| PASS - Controlled Edge fixture | Exact release ZIP preserved a newer local save, unsaved form text, and the latest of two reversed responses. A legacy persona selector change rejected the previous persona response. |
| PASS - Controlled Edge fixture | Offline save survived a browser restart. Reconnect retained both the saved local draft and conflicting cloud version. Explicit cloud choice archived the outgoing draft. Repeated Keep My Changes retried the reviewed revision. |
| PASS - Controlled Edge fixture | A to B to A across restarts preserved encrypted profile, document, tracker and offline data. Profile and entitlement reads held in flight during disconnect did not cross into another account. |
| PASS - Actual Edge upgrade | Exact 0.2.5 ZIP recovered from Git and upgraded to exact 0.2.15 with mixed keys, reopened vault, file bytes, personas, tracker and pending state intact. The fixture observed a single worker entry. |
| BLOCKED - Missing fixture | Exact 0.2.6 baseline no longer exists in the temporary test directory. The checked Git objects and available downloads did not supply it. The 0.2.6-to-0.2.14 historical pass does not establish 0.2.15 coverage. |
| PASS - Controlled Edge fixture | Exact package delivered 12 verified autofill writes, denied full-profile access to a content script, and passed résumé preview, attachment and cover-letter PDF download. |
| PASS - Actual Edge and disposable PostgreSQL | Exact 0.2.15 ZIP performed native authenticated profile read, scope rejection, device renewal and renewed read. PostgreSQL lifecycle tests passed. |
| PASS - Local automated test | Extension verifier 104/104, entitlement suite 49/49, conflict and pairing unit tests, and isolated concurrent tracker snapshot rejection. Archive parity passed. |

The interaction matrix documents the controls exercised. Full hosted Google, store-signed behavior, an authorized live attachment and manual Chrome installation remain outside the current pass. Store review also needs a written justification for broad employer-site coverage and the data disclosures.

## Owner deployment and rollback

1. Supply the archived 0.2.6 ZIP for the remaining exact upgrade test. Prior recorded SHA-256 is 9f4e1c7bb09c0ee7a60161191b55bf46f04ce70c0a4b257e1311ab67cd433eef.
2. Back up PostgreSQL and affected browser profiles. If absent, apply existing migrations 02_extension_pairing_sessions.sql and 03_extension_device_sessions.sql. Verify privileges for the backend role and no access for ordinary client roles. There is no new SQL migration for synchronization integrity.
3. Keep a consistent EXTENSION_PAIRING_KEY across backend instances. Keep ALLOWED_EXTENSION_IDS exact. Deploy the backend before the website and ZIP so tracker revision validation is available. Run hosted Google lifecycle and cross-device sync with test accounts before distribution.
4. Add the official signed Edge ID to the backend and website allowlists when verified. Validate the signed build and store-managed updates. Supply an authorized live listing and approved PDF for live attachment verification.
5. For rollback, withdraw the replacement download and retain both additive session migrations, profile data and account vaults. Keep reusable passcode credentials disabled. Do not reinstall a legacy worker over mixed-key browser storage.

All work stayed local. No production migration, deployment, checkout change, repository push or store submission took place.
