---
name: jobxapply-ux-planning
description: Page-purpose analysis, action hierarchy, information architecture, and viewport-budget planning for JobXApply workspace pages. Use before designing or refactoring any authenticated page layout.
---

# JobXApply UX Planning

Design every authenticated page as a focused productivity application (inspired by Linear's density, Stripe's form clarity, Raycast's compact settings, Huntr's pipeline, and Teal's document studio) using the JobXApply visual system.

## Mandatory Planning Checklist (Per Page)

1. **Page Purpose**: State the single job the user came to do on this screen.
2. **Primary Action**: Identify the #1 user action and place it above the fold, immediately reachable.
3. **Secondary Actions**: Group secondary actions cleanly (compact toolbar, overflow menu, or right rail) without competing with the primary task.
4. **1366×768 Viewport Budget**:
   - Topbar: `48px–56px`
   - Compact page header (title + 1-line subtitle + primary action): `56px–80px` max
   - Total chrome above primary content/first input: `<= 150px` so the first meaningful control, form field, table row, or document editor is immediately visible above the `768px` fold.
5. **Progressive Disclosure**:
   - Use logical tabs or category navigation for multi-section pages (`profile-setup.html`, `settings.html`).
   - Do not stack summary KPIs + charts + hero banners above the primary workspace (`tracker.html`).
   - Never fabricate data, metrics, or job listings; show honest empty/offline/entitlement states.
