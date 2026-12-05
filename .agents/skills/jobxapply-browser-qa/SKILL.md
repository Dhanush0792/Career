---
name: jobxapply-browser-qa
description: Real-browser verification protocol using Playwright (local Chrome) and @axe-core/playwright for JobXApply workspace pages. Use after any UI change to verify rendering, fonts, dimensions, overflow, console errors, and accessibility.
---

# JobXApply Browser QA

Never mark a UI task complete from source inspection alone. Always verify in a real headless browser.

## Required Verification Matrix

- **Viewports**: `1366×768` (mandatory baseline), `1440×900`, `1920×1080`, `390×844` (mobile).
- **Auth Seeding**: Use Playwright `context.addInitScript` with `jxa_token`, `jxa_user_email`, `jxa_tier`, `jxa_last_active` when testing authenticated pages locally.
- **Checks Per Page**:
  1. Final URL matches expected route (no unexpected redirect loops).
  2. Zero unexpected `console.error` / `pageerror` / failed asset requests (note expected `localhost:8787` offline errors separately if backend is not running).
  3. `document.fonts.ready` confirms `Geist` (and `Geist Mono` where used) loaded; `getComputedStyle(document.body).fontFamily` resolves to `Geist`.
  4. Sidebar width (`208–232px` expanded, `56–64px` collapsed) and topbar height (`48–56px`) match spec.
  5. Primary heading (`22–26px`) and first meaningful input/action are visible within `768px` height at `1366×768`.
  6. `document.documentElement.scrollWidth <= window.innerWidth` (zero horizontal overflow).
  7. `@axe-core/playwright` (`AxeBuilder`) reports 0 critical/serious violations.
  8. Capture PNG screenshots as visual evidence and inspect them.
