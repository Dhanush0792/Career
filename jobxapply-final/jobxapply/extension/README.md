# JobXApply extension (basic version)

A small Manifest V3 foundation that reads a job application form, matches each field to a saved profile and fills it. Plain JavaScript, no build step.

## Run it

1. Open `chrome://extensions` (or `edge://extensions`).
2. Turn on **Developer mode**.
3. Click **Load unpacked** and choose this folder.
4. Pin the JobXApply icon, open the popup, fill in the **Profile** tab, then open any job form and press **Autofill this form**. Shortcut: `Alt+Shift+F`.

After editing a file, press the reload icon on the extension card. Content scripts are injected on demand, so re-open the popup to pick up changes.

## What it does today

- Stores one profile in `chrome.storage.local` (this device only).
- Scans a page: finds visible `input`, `select` and `textarea` elements and works out each field's label (label tag, wrapping label, aria attributes, nearby text, name, placeholder).
- Matches labels to profile keys with ordered regex rules (`content/matcher.js`).
- Fills text fields with the native value setter plus `input` and `change` events, so React forms register the change. Picks `select` options by text.
- Leaves a field for you to answer when it asks something the profile should not guess (salary, notice period, cover letter, work authorisation, consent boxes). These are outlined orange. Filled fields are outlined indigo.
- Never overwrites a field that already has a value. Never submits a form.
- Uploads the saved resume into file inputs by rebuilding a `File` and assigning it with `DataTransfer`. Only one resume per form, and cover letters, transcripts, photos and signatures are left for you.
- Has adapters for Greenhouse and Workday that map known field ids before the generic rules run. The ids follow the portals' usual conventions and have not been verified against live pages yet.

## Files

```
manifest.json          MV3 manifest. Permissions: storage, activeTab, scripting
background.js          Service worker: install defaults and the Alt+Shift+F shortcut
lib/runner.js          Injects content scripts and calls window.JX in every frame (used by popup and worker)
content/matcher.js     Rules, label extraction, classify(el), valueFor(profile, key)
content/portals.js     Per-portal override registry (empty, add adapters here)
content/content.js     scan() and fill(profile)
popup/                 Popup UI: Autofill tab and Profile tab
icons/                 16, 32, 48, 128 px
```

Flow: popup (or shortcut) -> `JXRun.fill(tabId)` -> injects the three content files -> `window.JX.fill(profile)` runs in each frame -> rows come back -> popup renders them.

Only `activeTab` is used, so nothing runs on a page until the user clicks the icon or presses the shortcut. If you later want to autofill automatically, add `content_scripts` and `host_permissions` for specific portals.

## Profile keys

`fullName, email, phone, location, education, college, role, experience, skills, linkedin, github`. `first` and `last` are derived from `fullName`. To add a key, add it to `PROFILE_FIELDS` in `popup/popup.js` and add a rule in `content/matcher.js`.

## Where to build next

| Area | Suggestion |
|---|---|
| Resume upload | Done in 0.2.0 for file inputs (including hidden ones). Still to do: drop zones that have no file input, and encrypting the stored file. |
| Portal maps | Greenhouse and Workday text fields are mapped in 0.2.0 (`content/portals.js`). Verify the ids on live pages. Next: Lever, iCIMS, SmartRecruiters, and Workday custom dropdowns. |
| Multi-step wizards | Watch for new fields with a `MutationObserver` and re-run `scan()` when a step changes. |
| Shadow DOM and iframes | `fields()` only sees the light DOM of each reachable frame. Walk open shadow roots and request host permissions for known portals. |
| Rich widgets | Custom dropdowns and date pickers need click-and-type handlers per portal. |
| Sync with the website | Use `externally_connectable` or an auth token to sync the profile with your account. Keep local-first as the default. |
| Plan limits | Count fills in `chrome.storage.local` and gate by the Free and Pro limits. |
| Review UI | Replace outlines with an overlay that lists fields and lets the user fix values before leaving the page. |
| Tests | `matcher.js` is pure, so unit test it with jsdom (see the file's `classify`). |
| Firefox | Change `background.service_worker` to `background.scripts` and test `chrome.scripting` (use `browser.*` or the polyfill). |
| Publishing | Add a privacy policy, declare data handling, and keep permissions minimal. |

## Notes

- The profile is stored unencrypted in `chrome.storage.local`. Encrypt it (Web Crypto) before storing anything sensitive such as a resume file.
- The resume is stored as base64 in `chrome.storage.local` (4 MB limit in the popup), also unencrypted.
- `canvas`-style custom forms and pages inside cross-origin iframes may not be readable with `activeTab` alone.
