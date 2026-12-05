# JobXApply — UX Speed, Smoothness & Zero-Friction Plan

## Identified Friction Points & Fixes
1. **Artificial Loading Delays (`~2s`):**
   - `cover-letter.html`: `triggerCoverLetterGeneration()` ran a 4-stage `1,940ms` fake radar modal (`cl-gen-loading-modal`) before opening the editor. **Fix:** Open the live editor and render immediately (`< 30ms`).
   - `extension-setup.html`: `setTimeout(pingExtension, 1500)` delayed extension detection by 1.5s. **Fix:** Ping at `200ms`.
2. **Sluggish Entrance & Chart Animations:**
   - `workspace-design.css` & `dashboard.html`: `0.45s` sidebar slide, `0.7s` card reveal + `45ms * index` stagger (`> 1.1s` total), `900ms` count-up, `1.6s` chart draw. **Fix:** Tighten to `0.26s` sidebar, `0.28s` card reveal (`18ms` stagger), `450ms` count-up, `650ms` chart draw while preserving `cubic-bezier(.2,1,.2,1)`.
3. **Scrolling & Finding Controls:**
   - `profile-setup.html`: Section tabs scrolled out of view on long forms. **Fix:** Make `.profile-v2-tabs` sticky under the topbar (`top: calc(var(--jxa-topbar-h) + 8px)`).
   - `shared-shell.js`: Expand `Ctrl+K` Command Palette with direct shortcuts to Career Profile sections (`Personal`, `Education`, `Experience`, `Skills`, `Documents`, `Preferences`), Tracker views (`Table`, `Kanban`, `Analytics`), and Settings.
4. **Blocking Native Popups:**
   - `profile-setup.html`: Replace `alert("At least one persona profile must remain.")` with non-blocking `showToast()`.
