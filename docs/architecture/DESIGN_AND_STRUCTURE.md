# UI/UX Design System & Application Structure — RemediateHQ

> **Category:** Architecture & Design · **Repository:** `https://github.com/deaduramilade/Remediate-HQ`

## 1. Visual Philosophy: Calm Command-Center Clarity & Full-Width Layout

Modeled after **Linear**, **Stripe Dashboard**, and **Vanta**, **RemediateHQ** prioritizes dense compliance clarity, concise copy, and full-width usability across all screen sizes:
* **Strict `0.2cm` Full-Width Page Margins:** All public, legal, authentication, and portal pages use `.rhq-container` (`width: 100%; max-width: none; padding-inline: 0.2cm;`), preventing narrow centered cages on desktop displays while remaining crisp on `320px+` mobile viewports.
* **Layout Discipline:** Maximum 4 KPI cards per grid row, focused responsive tables (`hidden md:table-cell` with compact mobile summaries), right-hand slide-over inspection drawers (`SlideOverDrawer`), pinned **"Newest Assigned Task & Deadline"** PinUI `TaskCard` on `/dashboard`, segmented PinUI `OtpInput`, and native PinUI `PresenceCards` across Admin/Super-Admin consoles.
* **Dual-Theme Support (RHQ Header Toggle):**
  * **Dark Command-Center (Default):** `#070B14` / `#090D16` obsidian canvas, `#0F172A` surface panels, `1px solid #1E293B` borders, `#F8FAFC` primary text, `#94A3B8` secondary text, `#10B981` emerald accents.
  * **Light Enterprise (`light`):** `#FAFAFA` canvas, `#FFFFFF` cards, `1px solid #E5E7EB` hairline borders, `#0F172A` primary text, `#64748B` secondary text.
* **Semantic Status Pills (`StatusPill`) & Presence Badges (`AdminPresenceBadge`):**
  * `Effective` / `Accepted` / `Closed` / `Online`: Emerald
  * `Under Review` / `Requested` / `Submitted` / `Open` / `Locked`: Amber
  * `Rejected` / `Ineffective` / `Expired` / `Overdue` / `Reopened`: Rose
  * `Not Assessed` / `Draft` / `Offline`: Slate
* **Brand Mark, Audio & Typography:** 3D Project Emblem + **RHQ** monogram badge & `RemediateHQ` wordmark (`PayBridge NG` tenant context); monospace identifiers (`CTL-01`, `PR.AA-05`, `EV-019`, `FND-04`, `v1`, `v2`, WAT timestamps); subtle offline Web Audio cues (`sound-cues.ts`) with ascending sign-in/up chimes and a soft descending marimba sign-out cadence (never a harsh buzzer beep).

---

## 2. Implemented Frontend Application Map (`frontend/src/`)

```text
frontend/src/
├── app/
│   ├── layout.tsx                       # Root ThemeProvider, viewport fit, metadata
│   ├── globals.css                      # Strict 0.2cm .rhq-container, grid backdrop, Tailwind base
│   ├── page.tsx                         # Concise public landing page, 3D Hero, bottom FAQ & footer
│   ├── login/page.tsx                   # Cloudflare Turnstile, Email OTP, Google/MS SSO & Session Lock resume
│   ├── privacy/page.tsx                 # Public NDPA 2023 Privacy Notice page
│   ├── cookies/page.tsx                 # Public Strictly Necessary Cookie & Storage Notice page
│   ├── terms/page.tsx                   # Public Evaluation Terms & Non-Certification Notice page
│   └── (portal)/
│       ├── layout.tsx                   # Sticky sidebar, clickable header profile/presence pills, corner banner, Turnstile gate
│       ├── dashboard/page.tsx           # Role-aware dashboard: pinned PinUI TaskCard, KPIs, Priority Queue
│       ├── controls/page.tsx            # Control Library (15+ controls, NIST CSF 2.0 mappings, decoupled statuses)
│       ├── evidence/page.tsx            # Multi-modal intake, version stack drawer, review & protected downloads
│       ├── testing/page.tsx             # Dedicated control effectiveness testing & linked failed-test CAPA creation
│       ├── findings/page.tsx            # Findings & CAPA remediation proof, independent verification & reopen reasons
│       ├── reports/page.tsx             # Live-parity Assurance Report & Evidence Index previews + CSV/PDF export
│       ├── audit-log/page.tsx           # Read-only append-only activity log & ATTACHMENT_ACCESS_DENIED visibility
│       ├── admin/page.tsx               # Admin Console: PinUI PresenceCards, triage, control edit, users, calendar, attendance
│       ├── super-admin/page.tsx         # Super-Admin Console: PinUI PresenceCards, badges, role promotion, kill-switch, calendar
│       └── settings/page.tsx            # Account name edit, Profile-Only Admin Work-Time Tracker, user preferences & sessions
├── components/
│   ├── auth/                            # PortalSessionProvider, TurnstileGate, SessionLockedGate, EmailOtpForm, OAuthProviderButtons
│   ├── calendar/AdminWorkCalendar.tsx   # Monthly Admin Work & Compliance Deadline Calendar
│   ├── compliance/                      # AssuranceDisclaimerFooter, LegalPageShell, RemediateHqFaqSection
│   ├── pinui/                           # TaskCard, OtpInput, PresenceCards + scoped CSS sheets
│   ├── presence/                        # AdminPresenceBadge, AdminPresenceCornerBanner, AdminAttendanceLogCard
│   ├── theme/                           # ThemeProvider & RHQ ThemeToggle
│   └── ui/                              # SlideOverDrawer, StatusPill, PinUI re-exports (task-card, otp-input, presence-cards)
├── lib/
│   ├── auth-client.ts                   # Auth, account settings, personal sessions, activity-responsive heartbeat & work-time API wrapper
│   ├── sla-timer.ts                     # WAT (+01:00) CAPA SLA countdown & due-day helpers (exact integer-floor hours)
│   ├── grc-client.ts                    # Typed GRC, presence, attendance & calendar API wrapper
│   └── sound-cues.ts                    # Zero-dependency Web Audio API sign-in/up/out & banner sound synthesizer
└── types/
    └── grc.ts                           # Shared TypeScript contracts synchronized with backend/app/schemas/grc.py
```

---

## 3. Role-Gated Surface Matrix

| Route | Standard Owners / Reviewers | Read-Only Auditor | Admin | Super-Admin |
| :--- | :--- | :--- | :--- | :--- |
| `/`, `/login`, `/privacy`, `/cookies`, `/terms` | Public | Public | Public | Public |
| `/dashboard`, `/controls`, `/evidence`, `/testing`, `/findings`, `/reports`, `/audit-log` | Allowed per SoD & ownership rules (`20m` Turnstile lock) | Read-only view + report exports (`20m` lock) | Full oversight (still SoD-blocked on own controls; `30m` lock) | Full oversight (still SoD-blocked on own controls; `30m` lock) |
| `/settings` | Display name edit, theme/sound/email preferences, personal session tracker | Same (own account & sessions only) | Same + corner banner toggle + **private Work-Time Tracker & Attendance Log** | Same + corner banner toggle + **private Work-Time Tracker & Attendance Log** |
| `/admin` | Blocked (`403` view / API enforcement) | Blocked | Live PinUI `PresenceCards`, triage, owner override, control edit, standard user invite, calendar, attendance | Same + elevated |
| `/super-admin` | Blocked | Blocked | Blocked (`403` view / API enforcement) | PinUI `PresenceCards` + online badges, role promotion, session kill-switch, calendar, attendance, posture |
