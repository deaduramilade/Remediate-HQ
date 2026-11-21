# UI/UX Design System & Application Structure — RemediateHQ

> **Category:** Architecture & Design · **Repository:** `https://github.com/deaduramilade/Remediate-HQ`

## 1. Visual Philosophy: Calm Command-Center Clarity

Modeled after **Linear**, **Stripe Dashboard**, and **Vanta**, **RemediateHQ** prioritizes dense compliance clarity without visual clutter:
* **Layout Discipline:** Maximum 4 KPI cards per grid row, focused tables with 5–6 primary columns, and right-hand slide-over inspection drawers (`SlideOverDrawer`) rather than cluttered inline accordions.
* **Dual-Theme Support (RHQ Header Toggle):**
  * **Dark Command-Center (Default):** `#090D16` obsidian canvas, `#0F1623` surface panels, `1px solid #1E293B` borders, `#F8FAFC` primary text, `#94A3B8` secondary text, `#10B981` emerald accents.
  * **Light Enterprise (`light`):** `#FAFAFA` canvas, `#FFFFFF` cards, `1px solid #E5E7EB` hairline borders, `#0F172A` primary text, `#64748B` secondary text.
* **Semantic Status Pills (`StatusPill`):**
  * `Effective` / `Accepted` / `Closed`: Emerald
  * `Under Review` / `Requested` / `Submitted` / `Open`: Amber
  * `Rejected` / `Ineffective` / `Expired` / `Overdue` / `Reopened`: Rose
  * `Not Assessed` / `Draft`: Slate
* **Brand Mark & Typography:** Geometric **RHQ** monogram badge + `RemediateHQ` wordmark (`PayBridge NG` tenant context); monospace identifiers (`CTL-01`, `PR.AA-05`, `EV-019`, `FND-04`, `v1`, `v2`, and WAT timestamps).

---

## 2. Implemented Frontend Application Map (`frontend/src/`)

```text
frontend/src/
├── app/
│   ├── layout.tsx                       # Root theme context, fonts, metadata
│   ├── page.tsx                         # Public landing page (Closed-Loop Assurance & PayBridge NG intro)
│   ├── login/page.tsx                   # Cloudflare Turnstile + Passwordless Email OTP + Google/Microsoft SSO
│   └── (portal)/
│       ├── layout.tsx                   # Authenticated sidebar, top header, session countdown, RHQ theme toggle
│       ├── dashboard/page.tsx           # Role-aware dashboard: pinned "Newest Assigned Task & Deadline", KPIs, filters
│       ├── controls/page.tsx            # Control Library (15+ controls, NIST CSF 2.0 mappings, decoupled statuses)
│       ├── evidence/page.tsx            # Multi-modal intake, version stack drawer, review & protected downloads
│       ├── testing/page.tsx             # Dedicated control effectiveness testing & linked failed-test CAPA creation
│       ├── findings/page.tsx            # Findings & CAPA remediation proof, independent verification & reopen reasons
│       ├── reports/page.tsx             # Live-parity Assurance Report & Evidence Index previews + CSV/PDF export
│       ├── audit-log/page.tsx           # Read-only append-only activity log & ATTACHMENT_ACCESS_DENIED visibility
│       ├── admin/page.tsx               # Admin Console: case triage, owner override, control editor, standard users
│       └── super-admin/page.tsx         # Super-Admin Console: role promotion, session kill-switch, auth governance
├── components/
│   ├── auth/
│   │   ├── PortalSessionProvider.tsx    # Validates /api/auth/session & exposes signOut / session timers
│   │   └── TurnstileGate.tsx            # Cloudflare Turnstile integration + dev sandbox warning when unconfigured
│   └── ui/
│       ├── SlideOverDrawer.tsx          # Accessible right-hand detail & action drawer
│       └── StatusPill.tsx               # Muted semantic status pills for Dark & Light themes
├── lib/
│   ├── auth-client.ts                   # Auth API wrapper (OTP request/verify, OAuth init, session, logout)
│   └── grc-client.ts                    # Typed GRC API wrapper (controls, evidence, downloads, testing, reports, admin)
└── types/
    └── grc.ts                           # Shared TypeScript contracts synchronized with backend/app/schemas/grc.py
```

---

## 3. Role-Gated Surface Matrix

| Route | Standard Owners / Reviewers | Read-Only Auditor | Admin | Super-Admin |
| :--- | :--- | :--- | :--- | :--- |
| `/dashboard`, `/controls`, `/evidence`, `/testing`, `/findings`, `/reports`, `/audit-log` | Allowed per SoD & ownership rules | Read-only view + report exports | Full oversight (still SoD-blocked on own controls) | Full oversight (still SoD-blocked on own controls) |
| `/admin` | Blocked (`403` view / API enforcement) | Blocked | Case triage, owner override, control edit, standard user invite | Same + elevated |
| `/super-admin` | Blocked | Blocked | Blocked (`403` view / API enforcement) | Role elevation, session kill-switch, Turnstile/OTP/OAuth posture |
