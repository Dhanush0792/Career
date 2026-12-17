# Gmail API compatibility and setup

For this release, the owner reports all five migrations applied. Use the [release candidate](../JOBXAPPLY_RELEASE_CANDIDATE.md) for rollout and keep delivery paused. Provider activation instructions below require separate approval.

Gmail API over HTTPS is feasible for unattended, low-volume consented email from the single owner mailbox. It does not require a custom sending domain or SMTP. Use the no-charge Standard API tier. Render Free can sleep, so the existing authenticated external tick is still needed for a predictable attempt window. Hosted timing and mail delivery remain unverified. This is a small consented-mail option. Gmail prohibits spam and unsolicited commercial mail, and the consumer mailbox is unsuitable as a bulk promotional platform. [Google API tiers and quotas](https://developers.google.com/workspace/gmail/api/guides/quotas) · [Gmail program policies](https://support.google.com/mail/answer/16734397) · [Render Free](https://render.com/docs/free)

## Google Cloud Console

1. Sign in as **missionhousehq@gmail.com**. Use a separate Google Cloud project for the sender, separate from JobXApply sign-in. In **APIs & Services → Library**, enable **Gmail API**. Keep the project on **Standard**, without Scaled enrollment or paid quotas.
2. In **Google Auth Platform → Audience**, use [Google’s Personal mode onboarding](https://support.google.com/cloud/answer/15544987?hl=en) for a new project if available for your one-user use case. Only the creating account can authorize Personal mode. Personal mode avoids the seven-day testing expiry. If using **External → Testing** for setup, add only the sender as a test user and expect a Gmail-scoped refresh token to expire after seven days. For continued unattended use on External, select **In production** only if appropriate for the app and follow any Google verification requirement. Neither the public application nor its subscribers should authorize the sender OAuth client. [OAuth audience](https://support.google.com/cloud/answer/15549945) · [Verification exceptions](https://support.google.com/cloud/answer/13464323)
3. In **Data Access**, request only `https://www.googleapis.com/auth/gmail.send`. It is sensitive and grants no mailbox read access. In **Clients → Create client → Web application**, add the exact authorized redirect URI `https://developers.google.com/oauthplayground` for the one-time authorization below. Use a Google user OAuth grant. A normal service account cannot act as this consumer Gmail mailbox. [Gmail scopes](https://developers.google.com/workspace/gmail/api/auth/scopes) · [Web-server authorization](https://developers.google.com/identity/protocols/oauth2/web-server)
4. Open [Google OAuth Playground](https://developers.google.com/oauthplayground/). In the gear settings select **Server-side**, **Offline**, **Consent Screen**, and **Use your own OAuth credentials**. Enter the new client ID and secret. In Step 1 enter the single Gmail send scope, then authorize using the owner mailbox. In Step 2 exchange the code and store the refresh token directly in Render secret storage. Stop there. Step 3 can submit real API calls. Playground default credentials expire after 24 hours; use your own client. Never share a Playground link containing credentials or tokens.
5. Keep access tokens short-lived. The app refreshes and caches them in memory. If Google revokes the grant, the password changes, the token expires, or the app loses permission, pause the campaign and reauthorize the mailbox. The app never reads the inbox. [Google token expiration and revocation](https://developers.google.com/identity/protocols/oauth2#expiration)

## Render values for a future approved setup

| Variable | Value or purpose |
|---|---|
| `MARKETING_LIVE_ENABLED` | **`0`**. Keep disabled. |
| `MARKETING_EMAIL_PROVIDER` | `gmail`. Default remains `resend` when omitted. |
| `MARKETING_GMAIL_CLIENT_ID`, `MARKETING_GMAIL_CLIENT_SECRET`, `MARKETING_GMAIL_REFRESH_TOKEN` | New dedicated OAuth client and authorized refresh token. Secrets belong in Render only. |
| `MARKETING_PUBLIC_API_ORIGIN` | Exact HTTPS backend origin, without trailing slash. |
| `MARKETING_UNSUBSCRIBE_SECRET` | Existing stable unsubscribe signing secret, at least 32 characters. |
| `MARKETING_SENDER_DISCLOSURE` | Approved, accurate JobXApply/MissionHouse footer and any required sender disclosures. |
| `MARKETING_SCHEDULER_SECRET` | Existing separate scheduler secret, at least 32 characters if relying on the hosted tick. |
| `MARKETING_DRY_RUN_WORKER` | `0` if using the existing hosted tick. |

Gmail pins the From and API mailbox to `missionhousehq@gmail.com`. It does not need a Resend key, Resend webhook, or configurable From. Transactional email still uses its separate existing Resend configuration. A future rollout needs `05_marketing_delivery_provider.sql` after migration 04. Existing rows default to Resend. Approved campaigns and queued rows are bound to a provider; switching the environment never reroutes previously approved mail.

## Delivery limits and safeguards

`messages.send` costs 100 API quota units. Google documents 6,000 units/minute per user per project and 1,200,000 per project per minute, separate from the consumer mailbox limit, which Gmail documents around 500 emails/day or 500 recipients per message and shares with other clients. These are ceilings, not campaign recommendations. JobXApply claims at most five Gmail rows per rolling 24 hours with one recipient per message. Keep any future pilot within that volume and monitor account restrictions. [API quotas](https://developers.google.com/workspace/gmail/api/guides/quotas) · [Consumer sending limits](https://support.google.com/mail/answer/22839)

A Gmail API response ID records **accepted**, not delivered. Gmail push monitors mailbox changes and provides no equivalent to a marketing provider's delivery, bounce and complaint webhook in this send-only integration. Review bounce notices manually and record confirmed bounces through the existing suppression flow. Gmail cannot mark delivery confirmed or schedule delivery-dependent follow-ups. The durable ledger still prevents replay of ambiguous sends, including crashes and uncertain API errors. A transient OAuth failure can retry because no send was submitted. Both the body unsubscribe URL and one-click headers remain present; recipient mailbox UI support is not guaranteed. [Gmail send errors](https://developers.google.com/workspace/gmail/api/guides/handle-errors) · [Gmail mailbox push](https://developers.google.com/workspace/gmail/api/guides/push)

