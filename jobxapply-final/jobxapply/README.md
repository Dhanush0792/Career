# JobXApply: final files

Everything generated in this project, in one place.

```
jobxapply/
  site/
    home/index.html        Home page (Stripe-style hero, bento, accordion, guides, footer)
    pages/index.html       Sub-pages in one file, switched by the URL hash:
                           #pricing  #how-it-works  #ats  #tracker  #portals  #templates  #resizer
    auth/index.html        Sign in / create account with Google (form side + art side)
  extension/               Chrome / Edge extension, Manifest V3, version 0.2.0 (see its README.md)
  extension-tests/         jsdom tests for the extension's matching and filling logic
```

## Open the site

Open `site/home/index.html` in a browser. The three pages link to each other with relative paths, so keep the `site/` folder structure as it is. They also load the Geist font from Google Fonts, so they need an internet connection for the exact typography.

To deploy on Netlify, drag the `site/` folder onto Netlify, or keep each page in its own route. The sub-pages use hash routes (`pages/index.html#pricing`), so they need no server rules.

## Load the extension

1. Open `chrome://extensions` and turn on Developer mode.
2. Click Load unpacked and choose the `extension/` folder.

Run its tests with `cd extension-tests && npm install && npm test`.

## Things that are prototypes

- **Google sign-in is not connected.** The button shows a note. Put your provider call (for example Firebase `signInWithPopup`) in the click handler in `site/auth/index.html`.
- **Sample data.** The profile "Aarav Sharma", the sample tracker cards, the form previews and the template sheets are examples. Template previews are illustrative layouts and the sheets are numbered 01 to 10 because the real names were not available.
- **Links to your live site.** Buttons such as Get started, Resume builder and the guides point to `https://jobxapply.netlify.app/...`. Change them if your routes differ.
- **Home page profile card.** It still uses the card design that does not suit the product. A replacement (a résumé sheet that fills itself, or a single-thread braid) is pending.
- **Extension.** Greenhouse and Workday field ids follow the portals' usual conventions and have not been checked on live pages. Fields inside cross-origin iframes may not be readable. The saved profile and resume are stored unencrypted in the browser.
- **Tracker.** Boards are saved in the browser's local storage on that device only.
