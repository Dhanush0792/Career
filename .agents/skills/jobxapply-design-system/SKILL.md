---
name: jobxapply-design-system
description: Authoritative design tokens, typography, font loading, component styling, and visual rules extracted from the owner-approved JobXApply Claude designs. Use before modifying any workspace CSS, HTML, or UI component to prevent palette drift or arbitrary styling.
---

# JobXApply Design System

Single source of truth for the JobXApply authenticated workspace visual identity, extracted from `jobxapply-final/jobxapply/site/home/index.html`, `pages/index.html`, and `auth/index.html`.

## Approved Color Tokens

- **Ink / Primary Text**: `#0A2540` (`--ink`)
- **Muted / Secondary Text**: `#33465C` (`--mut`)
- **Subtle / Helper Text**: `#5F7089` (ensure >= 4.5:1 contrast on `#FFFFFF` / `#F6F9FC`; use `#4A5B73` or `#33465C` for small text)
- **Canvas / App Background**: `#F6F9FC` (`--l`)
- **Surface / Card**: `#FFFFFF`
- **Muted Surface**: `#EEF2F7`
- **Hairline Border**: `#E3E8EE` (`--hair`)
- **Primary Indigo**: `#635BFF` (`--ind`), Hover: `#5249F0`, Soft Surface: `#EDEBFF`
- **Success**: `#15BE53` (`--ok`), Accessible Text: `#0E7A38` on `#E3F7EA`
- **Warning / Review**: `#FF8A3D` (`--or`), Accessible Text: `#9A5A0B` on `#FFF0D9` / `#FFF8EF`
- **Destructive**: `#DC2626` on `#FEE2E2`
- **Warm Accent (Auth / Brand Highlight)**: `#F2672A` (`--acc`)

## Typography & Font Loading

- **Sans**: `'Geist', system-ui, -apple-system, 'Segoe UI', sans-serif` (`--f`)
- **Mono**: `'Geist Mono', ui-monospace, monospace` (`--m`) — use ONLY for code, pairing codes, tabular IDs, or LaTeX/ATS raw text; never for ordinary UI labels or prose.
- **Loaded Weights**: `Geist:wght@300;400;500;600` (and `700` only if explicitly loaded; prefer `400`, `500`, `600` to match approved Claude pages — avoid `800`).
- **Workspace Type Scale**:
  - Page heading (`h1`): `22px–26px`, weight `600`, `letter-spacing: -0.025em`, `line-height: 1.2`
  - Section heading (`h2`): `16px–18px`, weight `600`, `letter-spacing: -0.02em`
  - Card / subsection heading (`h3`): `14px–15px`, weight `600`
  - Body text: `14px`, `line-height: 1.55`
  - Labels / metadata: `12px–13px`, weight `500`

## Component & Surface Rules

- **Cards**: `#FFFFFF` background, `1px solid #E3E8EE` border, `12px–16px` radius, subtle hairline shadow `0 0 0 1px #E3E8EE, 0 8px 24px -18px rgba(50, 50, 93, 0.18)`.
- **No Marketing Banners**: Never place gradient hero banners (`.jxa-hero`, `.jxa-dark-banner`, `.jxa-ws-upgrade-card` orange/indigo gradients) or decorative arch illustrations inside the authenticated workspace.
- **No Duplicate Stylesheets**: Load `workspace-design.css?v=2` once; never load `claude-nav.js` on authenticated workspace pages.
- **External Skill Guardrail**: External guidance (e.g., `ui-ux-pro-max`) must never override the approved Claude Geist palette or typography.
