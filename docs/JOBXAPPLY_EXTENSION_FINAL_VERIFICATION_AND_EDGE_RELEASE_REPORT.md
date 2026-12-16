# JobXApply extension verification and Edge release report

## Release decision

| Scope | Decision | Evidence still needed |
|---|---|---|
| Edge package submission | NO-GO | Remove the packaged mock workflow and rebuild the intended release |
| Public Edge distribution | NO-GO | Certify the store-signed ID, reviewer OAuth and production services |
| Manual Chromium distribution | NO-GO | Retest the cleaned ZIP and prove pairing and sync from supported installations |
| Free onboarding | NO-GO | Complete ordinary Google account signup and pairing in fresh profiles |
| Paid functionality | NO-GO | Verify authorization and plan lifecycle with a controlled entitlement fixture |
| Production authentication and pairing security | NO-GO | Verify OAuth publishing, exact origins, lifecycle, and pairing properties end to end |

These decisions reflect missing release evidence as well as the package findings below.

## Tested revision and files

Repository HEAD was `69446919d003869bd8ebe1bde3832911e86ea41b` with pre-existing working changes. The installed artifact was extracted from `frontend/jobxapply-extension.zip`. This ZIP, `backend/jobxapply-extension.zip`, and the candidate `backend/jobxapply-edge-extension.zip` have SHA-256 `4b6c46216937772697c0ba77266f5d48554a343a2867e943da1a24f3a8183a51`. Each contains 33 archive entries, a root MV3 manifest for version 0.2.5, and passes ZIP integrity checks. The packaged manifest contains a public extension identity key. Filename review identified a mock data module and found no .env, private-key extension, or node_modules entry. A full embedded-secret and dependency audit remains open.

## Verification evidence

| Type | Result |
|---|---|
| Installed browser | PASS. Fresh Windows Edge 159 profile loaded the extracted ZIP and started its service worker. |
| Controlled browser workflow | PASS. Greenhouse fixture recorded 12 verified writes in about 2.1 seconds. It preserved an existing email and reported missing and manual-review fields. The fixture checks city choice, school fallback, education fields and no form submission. This is fixture coverage. |
| Automated source regression | PASS. Extension verifier 104/104. Profile match and default résumé suites 2/2 verify education, experience, sponsorship scope, sparse evidence, a nontechnical role and a no-JD résumé path. |
| Other browsers | NOT TESTED. Chrome, Brave, Vivaldi and Opera require installed-browser checks. Mobile installation remains out of scope for this desktop package. |
| Production lifecycle | NOT TESTED. Fresh OAuth onboarding, legal consent, revoked and expired sessions, suspension, deletion, logout, multi-device sync, account switching and cloud conflict recovery. |
| Portal acceptance | NOT TESTED. Live Greenhouse, Lever, Workday, Ashby, application repeats, portal-specific attachment confirmation, preview fidelity and application tracking. |
| Security and reliability | NOT TESTED end to end. Review exact sender authorization, token handling, network payloads, runtime injection, entitlement enforcement, offline recovery, timeout and service worker restart on the final ZIP. |
| Partner Center | BLOCKED for verification of assigned identity and store updates pending a store-signed candidate and owner approval. |

## Component inventory and test boundary

Manifest registers popup, module worker, side panel, icon set and three content scripts. Content scripts handle page detection, floating controls, field mapping and attachment actions. The background coordinates runtime messages and synchronization, local storage and context menu. Profile and document views use the bundled workspace and résumé/cover-letter modules. Website entry points include Extension, Extension Setup, policy and support, with API and website origins separate.

Interactive element inventory follows. Static entries are NOT TESTED unless the browser evidence above directly covers them. For each screen, rerun using keyboard navigation, zoom, narrow width and error states. Authentication and entitlement must be verified at the server for saved data and restricted tools. No app surface was manually certified during this run.

## Confirmed findings

- **EDGE-01 · High · Release blocker.** The candidate includes `mock-profile-data.js`, and the packaged worker imports it and defines `jobxapply:loadMockProfile`, which writes the fixture to active profile storage. Reproduce with a read-only ZIP listing and inspection of the bundled worker. Expected behavior is a production package free of mock profile writers. The release includes a path that writes fixture data when reached. External reachability was not established. Remove the fixture writer and data from production builds while preserving legitimate profile state.
- **EDGE-02 · Medium · Release gate.** Unpack any of the three ZIPs and compare `cover-letter-content.js` to the working source. The bytes differ while the version remains 0.2.5. The tested package cannot provide evidence for pending cover-letter changes. Decide which source revision ships, rebuild all intended artifacts, record hashes and rerun browser acceptance.

## Authentication, pairing and synchronization gates

Verify production OAuth is published and works for a consenting ordinary test account, then exercise cancellation, restart, expiry, account isolation and reviewer access. Record production origin and callback acceptance without collecting credentials. Pairing protocol generation, storage, entropy, TTL, atomic redemption, revocation and attempt limiting remain unverified. Use isolated instances for negative and concurrency tests and keep credentials out of the report.

The source backend references `ALLOWED_EXTENSION_IDS`. The unpacked manifest key may stabilize the unpacked ID, but its behavior across directories and browsers and the store-assigned ID have not been measured here. Keep exact origin validation for both channels, add the official store ID only after verifying it, and require authenticated, server-bound sessions independent of any Origin header. If an unpacked variant cannot preserve the expected ID, use an authenticated pairing flow with strict origin controls or withhold that distribution path pending a verified design.

## Microsoft certification and submission draft

References are the [Microsoft publish guide](https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/publish-extension) and [Edge developer policies](https://learn.microsoft.com/en-us/legal/microsoft-edge/extensions/developer-policies).

| Requirement | Status |
|---|---|
| MV3, ZIP root and displayed version | Verified locally on the candidate |
| Single purpose and truthful listing | Draft below. Confirm against final product claims |
| Permission and broad host scope | Source review only. Document necessity and reduce scope wherever feasible |
| Remote executable code and CSP | Final dependency and outbound-request audit pending |
| Data use, consent, privacy, support and deletion | Owner disclosure and functional verification pending |
| Reviewer access, identity, updates and assets | Pending final package, owner details and actual screenshots |

**Listing draft.** JobXApply Autofill. Productivity. Prepare job applications with your saved profile, review what was filled, and submit manually. The extension helps prepare application forms and documents from a JobXApply profile. Portal layouts differ and some answers or attachments require manual review. Basic autofill is Free. Tailored tools depend on account entitlement. Search terms: job applications, autofill, résumé, application tracker.

**Permission rationale draft.** Storage keeps session and workspace settings. Active tab, tabs and scripting support current-page detection and form interaction. Side panel shows preparation and review. Context menus provide a browser entry point. Broad host access supports discovery on recruitment sites, including employer domains. Confirm that the final package needs each grant and document what runs on other sites.

**Disclosures to validate.** Account and career profile data support sign-in and form filling. Job information supports matching and tracking. Résumé and cover-letter data support document generation and attachment. Validate actual recipients, retention, diagnostics and removal paths before signing the data-use attestation.

Privacy and terms are at [JobXApply Privacy and Terms](https://jobxapply.netlify.app/privacy-terms.html). Support is at [JobXApply Contact](https://jobxapply.netlify.app/contact.html), listed as missionhousehq@gmail.com. Capture the actual connected popup and sidebar with fictional data and the current navy/orange logo. Record verified asset dimensions and description limits against Partner Center before upload. The version and hash above identify the tested candidate. Final release notes and assets remain pending.

**Reviewer steps after gates pass.** Open the extension in Edge, sign in through Google using a permitted reviewer account, open the controlled application example, fill it and review the result. Provide a legitimate controlled entitlement for restricted tools if certification requires access. Keep manual submission and checkout outside reviewer instructions.

## Priority retest and owner actions

1. Remove the production mock workflow and approve the exact source revision for release.
2. Rebuild and compare local and public ZIP hashes, then repeat fresh-profile and browser checks.
3. Verify ordinary Google signup, reviewer access, secure pairing, sync and entitlement lifecycle. Confirm live portal workflows without submission.
4. Prepare real screenshots and owner-approved disclosures. Once available, verify and allowlist the store ID, check store updates, and replace the Edge installation CTA with the approved listing URL. Preserve a clearly labeled manual update path for verified desktop Chromium browsers.

### Static interactive element inventory

Inventory uses the packaged markup. The Greenhouse fixture exercised page actions through runtime messages, so it does not establish individual screen-control behavior.

| File and line | Control | Declared destination or type | Manual result |
|---|---|---|---|
| popup.html:22 | loginGoogleBtn | UI or runtime | NOT TESTED |
| popup.html:23 | syncActiveWebBtn | UI or runtime | NOT TESTED |
| popup.html:25 | summary | UI or runtime | NOT TESTED |
| popup.html:28 | loginPasscodeInput | password | NOT TESTED |
| popup.html:29 | loginPasscodeBtn | UI or runtime | NOT TESTED |
| popup.html:41 | apply | UI or runtime | NOT TESTED |
| popup.html:49 | summary | UI or runtime | NOT TESTED |
| popup.html:56 | personaSelect | UI or runtime | NOT TESTED |
| popup.html:59 | openWorkspaceBtn | UI or runtime | NOT TESTED |
| popup.html:60 | a | https://jobxapply.netlify.app/profile-setup.html | NOT TESTED |
| popup.html:61 | syncCloud | UI or runtime | NOT TESTED |
| popup.html:62 | syncWebTabBtn | UI or runtime | NOT TESTED |
| popup.html:63 | disconnectBtn | UI or runtime | NOT TESTED |
| popup.html:69 | a | https://jobxapply.netlify.app/dashboard.html | NOT TESTED |
| popup.html:70 | a | https://jobxapply.netlify.app/contact.html | NOT TESTED |
| profile.html:115 | syncPasscode | password | NOT TESTED |
| profile.html:116 | pullCloud | UI or runtime | NOT TESTED |
| profile.html:124 | fullName | UI or runtime | NOT TESTED |
| profile.html:125 | email | email | NOT TESTED |
| profile.html:128 | firstName | UI or runtime | NOT TESTED |
| profile.html:129 | lastName | UI or runtime | NOT TESTED |
| profile.html:132 | phone | UI or runtime | NOT TESTED |
| profile.html:133 | dob | date | NOT TESTED |
| profile.html:138 | address | UI or runtime | NOT TESTED |
| profile.html:140 | city | UI or runtime | NOT TESTED |
| profile.html:141 | state | UI or runtime | NOT TESTED |
| profile.html:144 | country | UI or runtime | NOT TESTED |
| profile.html:145 | zip | UI or runtime | NOT TESTED |
| profile.html:150 | headline | UI or runtime | NOT TESTED |
| profile.html:151 | targetRole | UI or runtime | NOT TESTED |
| profile.html:152 | summary | UI or runtime | NOT TESTED |
| profile.html:153 | skills | UI or runtime | NOT TESTED |
| profile.html:158 | linkedin | UI or runtime | NOT TESTED |
| profile.html:159 | github | UI or runtime | NOT TESTED |
| profile.html:161 | portfolio | UI or runtime | NOT TESTED |
| profile.html:165 | experience | UI or runtime | NOT TESTED |
| profile.html:166 | education | UI or runtime | NOT TESTED |
| profile.html:170 | save | UI or runtime | NOT TESTED |
| profile.html:171 | pushCloud | UI or runtime | NOT TESTED |
| profile.html:172 | close | UI or runtime | NOT TESTED |
| profile.html:182 | conflictUseServer | UI or runtime | NOT TESTED |
| profile.html:183 | conflictKeepLocal | UI or runtime | NOT TESTED |
| profile.html:184 | conflictReload | UI or runtime | NOT TESTED |
| sidepanel.html:14 | spOpenFullTabBtn | button | NOT TESTED |
| sidepanel.html:19 | tab-dashboardView | button | NOT TESTED |
| sidepanel.html:20 | tab-trackerView | button | NOT TESTED |
| sidepanel.html:21 | tab-profileView | button | NOT TESTED |
| sidepanel.html:22 | tab-settingsView | button | NOT TESTED |
| sidepanel.html:27 | spRefreshJobBtn | UI or runtime | NOT TESTED |
| sidepanel.html:34 | spJobLink | UI or runtime | NOT TESTED |
| sidepanel.html:40 | dashFillBtn | button | NOT TESTED |
| sidepanel.html:41 | spConnectLink | https://jobxapply.netlify.app/extension-setup.html | NOT TESTED |
| sidepanel.html:43 | spStopAutofillBtn | button | NOT TESTED |
| sidepanel.html:50 | spReviewCorrectionsBtn | button | NOT TESTED |
| sidepanel.html:52 | a | #spDocumentsStep | NOT TESTED |
| sidepanel.html:56 | spPreviewBeforeAttach | checkbox | NOT TESTED |
| sidepanel.html:58 | spBuildTailoredBtn | button | NOT TESTED |
| sidepanel.html:59 | spQuickCoverBtn | button | NOT TESTED |
| sidepanel.html:64 | spOpenJobDetailsBtn | button | NOT TESTED |
| sidepanel.html:66 | spUseExistingResumeBtn | button | NOT TESTED |
| sidepanel.html:68 | summary | UI or runtime | NOT TESTED |
| sidepanel.html:71 | spResumeRole | UI or runtime | NOT TESTED |
| sidepanel.html:75 | spGenerateRoleResumeBtn | button | NOT TESTED |
| sidepanel.html:79 | summary | UI or runtime | NOT TESTED |
| sidepanel.html:81 | a | https://jobxapply.netlify.app/resume-builder.html | NOT TESTED |
| sidepanel.html:86 | spCopilotTemplate | UI or runtime | NOT TESTED |
| sidepanel.html:110 | spResTabDownloadBtn | button | NOT TESTED |
| sidepanel.html:112 | spPreviewPdfBtn | button | NOT TESTED |
| sidepanel.html:116 | summary | UI or runtime | NOT TESTED |
| sidepanel.html:119 | spExistingPdf | file | NOT TESTED |
| sidepanel.html:120 | spAttachExistingBtn | button | NOT TESTED |
| sidepanel.html:127 | spResTabGenCoverBtn | button | NOT TESTED |
| sidepanel.html:128 | spResTabCopyCoverBtn | button | NOT TESTED |
| sidepanel.html:129 | spPreviewCoverBtn | button | NOT TESTED |
| sidepanel.html:130 | spDownloadCoverBtn | button | NOT TESTED |
| sidepanel.html:132 | spInsertCoverBtn | button | NOT TESTED |
| sidepanel.html:134 | spCoverLetterOutput | UI or runtime | NOT TESTED |
| sidepanel.html:135 | a | https://jobxapply.netlify.app/cover-letter.html | NOT TESTED |
| sidepanel.html:143 | dashLogAppBtn | button | NOT TESTED |
| sidepanel.html:144 | spMarkSubmittedBtn | button | NOT TESTED |
| sidepanel.html:148 | summary | UI or runtime | NOT TESTED |
| sidepanel.html:153 | spMatchResumeBtn | button | NOT TESTED |
| sidepanel.html:160 | summary | UI or runtime | NOT TESTED |
| sidepanel.html:165 | summary | UI or runtime | NOT TESTED |
| sidepanel.html:168 | spManualRole | UI or runtime | NOT TESTED |
| sidepanel.html:170 | spManualCompany | UI or runtime | NOT TESTED |
| sidepanel.html:172 | spManualJdInput | UI or runtime | NOT TESTED |
| sidepanel.html:173 | spApplyManualJdBtn | button | NOT TESTED |
| sidepanel.html:178 | summary | UI or runtime | NOT TESTED |
| sidepanel.html:180 | a | https://jobxapply.netlify.app/profile-setup.html#answers | NOT TESTED |
| sidepanel.html:183 | spTrackJobBannerBtn | button | NOT TESTED |
| sidepanel.html:187 | a | https://jobxapply.netlify.app/tracker.html | NOT TESTED |
| sidepanel.html:189 | spTrackerSearch | search | NOT TESTED |
| sidepanel.html:192 | summary | UI or runtime | NOT TESTED |
| sidepanel.html:196 | trCompany | text | NOT TESTED |
| sidepanel.html:200 | trRole | text | NOT TESTED |
| sidepanel.html:206 | trStatus | UI or runtime | NOT TESTED |
| sidepanel.html:222 | trUrl | url | NOT TESTED |
| sidepanel.html:225 | trSaveBtn | UI or runtime | NOT TESTED |
| sidepanel.html:230 | a | https://jobxapply.netlify.app/profile-setup.html | NOT TESTED |
| sidepanel.html:232 | spSyncBtn | button | NOT TESTED |
| sidepanel.html:233 | spPersonaSelect | UI or runtime | NOT TESTED |
| sidepanel.html:237 | summary | UI or runtime | NOT TESTED |
| sidepanel.html:243 | profFullName | text | NOT TESTED |
| sidepanel.html:247 | profEmail | email | NOT TESTED |
| sidepanel.html:253 | profPhone | text | NOT TESTED |
| sidepanel.html:257 | profCity | text | NOT TESTED |
| sidepanel.html:262 | profLinkedIn | url | NOT TESTED |
| sidepanel.html:266 | profGitHub | url | NOT TESTED |
| sidepanel.html:275 | profTitle | text | NOT TESTED |
| sidepanel.html:279 | profExperienceYears | number | NOT TESTED |
| sidepanel.html:285 | profCurrentCompany | text | NOT TESTED |
| sidepanel.html:289 | profNoticePeriod | text | NOT TESTED |
| sidepanel.html:294 | profSummary | UI or runtime | NOT TESTED |
| sidepanel.html:302 | profSkills | UI or runtime | NOT TESTED |
| sidepanel.html:311 | profAuthWork | UI or runtime | NOT TESTED |
| sidepanel.html:318 | profRequireVisa | UI or runtime | NOT TESTED |
| sidepanel.html:327 | profVisaType | UI or runtime | NOT TESTED |
| sidepanel.html:337 | profWillingRelocate | UI or runtime | NOT TESTED |
| sidepanel.html:347 | profExpectedSalary | text | NOT TESTED |
| sidepanel.html:351 | profSalaryCurrency | UI or runtime | NOT TESTED |
| sidepanel.html:362 | profGender | UI or runtime | NOT TESTED |
| sidepanel.html:371 | profDisability | UI or runtime | NOT TESTED |
| sidepanel.html:380 | saveProfileBottomBtn | UI or runtime | NOT TESTED |
| sidepanel.html:392 | a | https://jobxapply.netlify.app/settings.html | NOT TESTED |
| sidepanel.html:393 | a | https://jobxapply.netlify.app/pricing.html | NOT TESTED |
| sidepanel.html:395 | a | https://jobxapply.netlify.app/extension-setup.html | NOT TESTED |
| sidepanel.html:397 | setNewPersonaBtn | button | NOT TESTED |
| sidepanel.html:399 | summary | UI or runtime | NOT TESTED |
| sidepanel.html:401 | setPasscode | password | NOT TESTED |
| sidepanel.html:403 | setSavePasscodeBtn | button | NOT TESTED |
| sidepanel.html:404 | setSyncNowBtn | button | NOT TESTED |
| sidepanel.html:409 | a | https://jobxapply.netlify.app/contact.html | NOT TESTED |
| sidepanel.html:410 | a | https://jobxapply.netlify.app/privacy-terms.html | NOT TESTED |
| sidepanel.html:424 | button | UI or runtime | NOT TESTED |
| sidepanel.html:428 | spPreviewLetter | UI or runtime | NOT TESTED |
| sidepanel.html:430 | spPreviewAttach | button | NOT TESTED |
