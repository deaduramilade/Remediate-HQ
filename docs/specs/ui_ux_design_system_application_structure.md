# UI/UX Design System & Application Structure — AssureFin GRC

## 1. Visual Philosophy: Calm, Uncluttered Enterprise GRC
Modeled after **Linear**, **Stripe Dashboard**, and **Vanta**:
* **Avoid visual clutter:** Maximum 4 KPI cards per row, maximum 5–6 columns per primary data table, and right-hand slide-over drawers (`SlideOverDrawer`) for deep inspection instead of nested accordions or multi-page hops.
* **Color Tokens (High-Contrast WCAG AA):**
  * **Canvas Background:** `#FAFAFA`
  * **Card & Surface Background:** `#FFFFFF`
  * **Hairline Borders:** `1px solid #E5E7EB`
  * **Primary Text:** `#0F172A` (Slate 900)
  * **Secondary Text:** `#64748B` (Slate 500)
  * **Primary Action Button:** `#0F172A` (Slate 900) with `#FFFFFF` text
  * **Semantic Status Pills (Muted Tints):**
    * `Effective` / `Accepted` / `Closed`: `bg-emerald-50 text-emerald-700 border-emerald-200/80`
    * `Under Review` / `Requested` / `Submitted` / `Open`: `bg-amber-50 text-amber-700 border-amber-200/80`
    * `Rejected` / `Ineffective` / `Expired` / `Overdue` / `Reopened`: `bg-rose-50 text-rose-700 border-rose-200/80`
    * `Not Assessed` / `Draft`: `bg-slate-100 text-slate-600 border-slate-200/90`
* **Typography:**
  * UI Sans: `Inter` / `Plus Jakarta Sans`
  * Monospace (`JetBrains Mono`): Control IDs (`CTL-01`), NIST codes (`PR.AA-03`), Evidence IDs (`EV-019`), version tags (`v1`, `v2`), and WAT timestamps.

---

## 2. Frontend Directory Structure (Next.js App Router)

```text
src/
├── app/
│   ├── page.tsx                       # Public Landing Page
│   ├── login/page.tsx                 # Cloudflare Turnstile + Email OTP + Google/Microsoft SSO
│   ├── (portal)/
│   │   ├── layout.tsx                 # Persistent Sidebar (224px) + Top Bar (60px) + Session Timer
│   │   ├── dashboard/page.tsx         # Role-Aware User Dashboard (Pinned Newest Task + 4 KPIs)
│   │   ├── intake/page.tsx            # New Case / Multi-Modal Intake (Entry + File + Link)
│   │   ├── controls/page.tsx          # Control Library (15+ Controls) + Slide-Over Detail Drawer
│   │   ├── evidence/page.tsx          # Evidence Requests, Version Stack & Reviewer Decision Drawer
│   │   ├── testing/page.tsx           # Dedicated Control Effectiveness Testing Page
│   │   ├── findings/page.tsx          # Findings, Recommendations & CAPA Verification/Reopen
│   │   ├── reports/page.tsx           # Filterable Evidence Index & Assurance Report Exports
│   │   ├── audit-log/page.tsx         # Immutable Read-Only Activity Trail
│   │   ├── admin/page.tsx             # Admin Console (Triage, Override Assignment, User Mgmt)
│   │   └── super-admin/page.tsx       # Super-Admin Console (Admin Roles, Auth/Cloudflare Config, Session Kill-Switch)
├── components/
│   ├── ui/                            # StatusPill, SeverityPill, SlideOverDrawer, DataTable, FileDropzone
│   ├── auth/TurnstileWidget.tsx       # Cloudflare Turnstile integration
│   └── compliance/                    # VersionTimeline, SodGuardBanner, AssuranceDisclaimerFooter
├── lib/
│   ├── api-client.ts                  # Typed fetch wrapper with 401/403 interceptors
│   ├── rbac.ts                        # Client-side UI visibility helpers (mirrors backend SoD)
│   └── schemas.ts                     # Zod validation schemas
└── types/
    └── grc.ts                         # Shared TypeScript interfaces
```

---

## 3. Screen-by-Screen UI Blueprint

### A. Public Landing Page (`/`)
* Top bar with **AssureFin GRC** brand mark, `Cloudflare Protected` status indicator, and `Sign In` CTA.
* Clean hero explaining how PayBridge NG centralizes control evidence, independent testing, and corrective actions.
* 3 concise pillar cards: *Evidence & Version Integrity*, *Tested Effectiveness*, and *Segregation of Duties*.
* Footer disclaimer noting the platform supports audit readiness and does not automatically certify organizations.

### B. Login & Sign-Up Page (`/login`)
* **Cloudflare Turnstile** widget required before dispatching OTP or initiating OAuth.
* **Tab 1 — Passwordless Email OTP:** Email input $\rightarrow$ sends 6-digit OTP (10-min TTL) $\rightarrow$ verifies code and issues session (`24h` for Users, `12h` for Admins/Super-Admins).
* **Tab 2 — Social SSO:** `Continue with Google` and `Continue with Microsoft` OAuth buttons.
* **Evaluation Mode Helper:** Quick-fill role selector for demo accounts (`Control Owner`, `Evidence Reviewer`, `Compliance Admin`, `Super-Admin`, `Read-Only Auditor`).

### C. User Dashboard (`/dashboard`)
* **Pinned Top Banner ("Newest Assigned Task & Deadline"):** Immediately shows the latest auto-assigned or reviewer-requested task for the logged-in user, control reference, due date countdown, and one-click `Work on Task` CTA.
* **4 KPI Summary Cards:** `Pending Requests`, `Expired / Rejected Evidence`, `Untested Controls`, and `Overdue CAPAs` (clicking any card filters the relevant module).
* **Two Balanced Summary Panels:**
  1. *Control Effectiveness Breakdown* (segmented horizontal bar: `Effective`, `Ineffective`, `Not Assessed`).
  2. *Needs Attention Priority Queue* (clickable rows opening the exact Evidence, Control, or Finding slide-over drawer).

### D. Dedicated Control Testing Page (`/testing`)
* Separate workspace dedicated strictly to evaluating operating effectiveness.
* Lists controls ready for assessment (highlighting controls where evidence is `Accepted` but effectiveness is still `Not Assessed`).
* Structured test execution form:
  * Control selector + linked accepted evidence preview
  * `Test Procedure` (textarea)
  * `Sample Examined` (text input)
  * `Expected Result` (text input)
  * `Actual Result` (textarea)
  * `Reviewer Conclusion` (`Effective` vs. `Ineffective`)
  * Auto-prompt to raise a linked Finding when `Ineffective` is selected.

### E. Admin (`/admin`) & Super-Admin (`/super-admin`) Consoles
* **Admin Console:**
  * Live queue of newly received cases with auto-assigned owner badges and `Reassign Owner` dropdown.
  * Control Library CRUD (`+ Create Control` with NIST CSF 2.0 mapping).
  * Standard user invitation and role assignment (`Control Owner`, `Evidence Reviewer`, `Read-Only Auditor`).
* **Super-Admin Console:**
  * All Admin capabilities plus **Admin Privilege Management** (promote/demote `ADMIN` and `SUPER_ADMIN` accounts).
  * **Session & Security Controls:** Enforce 24h User / 12h Admin session TTLs, view active sessions, and trigger `Revoke Session` kill-switch.
  * **Auth & Edge Settings:** Manage Google/Microsoft OAuth client status, Email OTP rate limits, and Cloudflare Turnstile site/secret key health.