# UI/UX Design System & Application Structure — RemediateHQ

## 1. Visual Philosophy: Command-Center Clarity & Dual-Theme Precision
Modeled after **Linear**, **Stripe Dashboard**, and **Vanta**, **RemediateHQ** defaults to a high-contrast **Dark Command-Center** theme with an accessible **Light Enterprise** toggle:
* **Avoid visual clutter:** Maximum 4 KPI cards per row, maximum 5–6 columns per primary data table, and right-hand slide-over drawers (`SlideOverDrawer`) for deep inspection instead of nested accordions or multi-page hops.
* **Theme Polarity:**
  * **Dark Command-Center (Default):** `#090D16` obsidian canvas, `#0F1623` surface panels, `1px solid #1E293B` hairline borders, `#F8FAFC` primary text, `#94A3B8` secondary text, `#10B981` emerald assurance accents.
  * **Light Enterprise (`light`):** `#FAFAFA` canvas, `#FFFFFF` cards, `1px solid #E5E7EB` hairline borders, `#0F172A` Slate 900 primary text, `#64748B` Slate 500 secondary text.
* **Semantic Status Pills (Muted Tints across Dark & Light):**
  * `Effective` / `Accepted` / `Closed`: Emerald (`emerald-500/15` dark, `emerald-50` light)
  * `Under Review` / `Requested` / `Submitted` / `Open`: Amber (`amber-500/15` dark, `amber-50` light)
  * `Rejected` / `Ineffective` / `Expired` / `Overdue` / `Reopened`: Rose (`rose-500/15` dark, `rose-50` light)
  * `Not Assessed` / `Draft`: Slate (`slate-500/15` dark, `slate-100` light)
* **Brand Mark:** **RHQ** geometric monogram logo paired with `RemediateHQ` wordmark and `PAYBRIDGE NG` tenant context.
* **Typography:**
  * UI Sans: `Inter` / system sans
  * Monospace (`JetBrains Mono`): Control IDs (`CTL-01`), NIST codes (`PR.AA-03`), Evidence IDs (`EV-019`), version tags (`v1`, `v2`), and WAT timestamps.

---

## 2. Frontend Directory Structure (Next.js App Router)

```text
frontend/src/
├── app/
│   ├── page.tsx                       # Public Landing Page (Closed-Loop Assurance)
│   ├── login/page.tsx                 # Cloudflare Turnstile + Email OTP + Google/Microsoft SSO
│   └── (portal)/
│       ├── layout.tsx                 # Persistent Sidebar + Top Bar + Session Timer + Theme Toggle
│       ├── dashboard/page.tsx         # Role-Aware User Dashboard (Pinned Newest Task + 4 KPIs)
│       ├── controls/page.tsx          # Control Library (15+ Controls) + Decoupled Statuses
│       ├── evidence/page.tsx          # Evidence Requests, Version Stack & Reviewer Decision
│       ├── testing/page.tsx           # Dedicated Control Effectiveness Testing Page
│       ├── findings/page.tsx          # Findings, Recommendations & CAPA Verification/Reopen
│       ├── reports/page.tsx           # Filterable Evidence Index & Assurance Report Exports
│       ├── audit-log/page.tsx         # Immutable Read-Only Activity Trail
│       ├── admin/page.tsx             # Admin Console (Triage, Override Assignment, User Mgmt)
│       └── super-admin/page.tsx       # Super-Admin Console (Admin Roles, Auth/Cloudflare Config, Session Kill-Switch)
├── components/
│   ├── brand/RhqLogo.tsx              # Geometric RHQ monogram + wordmark
│   ├── theme/                         # ThemeProvider (default dark) + ThemeToggle
│   └── compliance/                    # AssuranceDisclaimerFooter
└── types/
    └── grc.ts                         # Shared TypeScript interfaces
```
