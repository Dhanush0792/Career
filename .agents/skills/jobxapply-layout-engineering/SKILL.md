---
name: jobxapply-layout-engineering
description: Shared application shell, sidebar/topbar dimensions, responsive breakpoints, grid systems, compact form layouts, and scroll ownership for JobXApply. Use when editing shared-shell.js, workspace-design.css, or page layout CSS.
---

# JobXApply Layout Engineering

## Shared Shell Dimensions

- **Expanded Sidebar**: `220px` (within `208px–232px` target)
- **Collapsed Sidebar**: `60px` (within `56px–64px` target)
- **Top Navigation Bar**: `52px` height (within `48px–56px` target)
- **Main Workspace Padding**: `20px 24px 36px`
- **Mobile Breakpoint (`<= 960px`)**: Sidebar collapses to off-canvas drawer with backdrop; body horizontal padding `16px`.

## Grid, Form & Component Sizing

- **Standard Input / Select Height**: `40px` (`38px–44px`)
- **Standard Button Height**: `36px–40px` (`32px–34px` for compact `.jxa-btn-sm`)
- **Component Spacing**: `12px–16px` gaps inside cards, `16px–20px` between layout sections.
- **Desktop Form Grids**: Use 2-column grids (`grid-template-columns: repeat(2, minmax(0, 1fr))`) for short fields, collapsing to 1 column below `720px`.

## Scroll Ownership & Overflow Prevention

- Single document-level vertical scroll for standard pages; **no horizontal page overflow** (`scrollWidth <= innerWidth`) at `1366×768`, `1440×900`, `1920×1080`, `768×1024`, and `390×844`.
- **Dual-pane Document Workspaces** (`resume-builder.html`, `cover-letter.html`): Use independent scroll containers for editor and live preview on desktop (`>= 1024px`), stacking cleanly on smaller viewports.
- **Semantic Landmarks**: Every workspace page must wrap its content in `<main class="jxa-main">` (fixes `landmark-one-main`).
