# GEMINI.md — Master Instructions for RemediateHQ

You are building **RemediateHQ**, the **Control Evidence and Compliance Assurance Platform** for **GRC208 Capstone (Group 2)** using a fictitious Nigerian FinTech dataset (**PayBridge NG**).

Before writing or modifying any code, read the canonical specification files in this repository:
1. `charter.md` — Project charter, scope, governance, and timeline.
2. `docs/architecture/ARCHITECTURE.md` — Core compliance invariants, role hierarchy, auto-assignment logic, and email notification rules.
3. `docs/architecture/DESIGN_AND_STRUCTURE.md` — Dark Command-Center & Light Enterprise UI/UX design system, page map, and directory layout.
4. `docs/architecture/DATABASE_AND_API.md` — PostgreSQL schema, HTTP API reference, and mandatory seed dataset requirements.
5. `docs/security-and-compliance/SECURITY_AND_AUTH.md` — Cloudflare Turnstile, Email OTP, Google/Microsoft SSO, 24h vs. 12h session rules, and SoD enforcement.

---

## Strict Build & Security Rules
1. **Zero Hardcoded Secrets & Strict Repo Hygiene:**
   - Never hardcode secrets, API keys, passwords, database URLs, or tokens in code or docs. Load all configuration via environment variables (`process.env.*` / Pydantic `BaseSettings`).
   - Keep `.skills/` and all `.env*` files (except `.env.example`) strictly untracked in `.gitignore`.
   - No backdoors, debug bypasses, or unauthenticated endpoints.
2. **Never Violate Core Compliance Rules:**
   - Never automatically mark a control `Effective` when evidence is uploaded or accepted.
   - Always enforce Segregation of Duties (`owner_id !== current_user.id`) on evidence review, control testing, and finding closure—both in UI button states and backend API guards (`403 Forbidden`).
   - Never delete or overwrite previous evidence versions (`v1`, `v2`, ...) or reviewer comments when replacements are uploaded.
3. **Keep the UI Calm, Sharp & Command-Center Ready:**
   - Support **Dark Command-Center** (default) and **Light Enterprise** (`#FAFAFA` canvas, `#FFFFFF` cards, `1px solid #E5E7EB` borders) via the **RHQ** header theme toggle.
   - Display muted semantic pills (`emerald`, `amber`, `rose`, `slate`) and monospace typography (`JetBrains Mono`) for IDs, NIST CSF 2.0 codes, and WAT timestamps.
   - Use right-hand slide-over drawers for detail inspection rather than cluttered multi-panel pages.
   - Always pin the **"Newest Assigned Task & Deadline"** card at the top of the User Dashboard.
4. **Authentication & Session Enforcement:**
   - Implement Cloudflare Turnstile verification + Passwordless Email OTP + Google & Microsoft OAuth sign-in/sign-up.
   - Enforce strict non-sliding session lifetimes: **24 hours max** for standard users and **12 hours strict** for `ADMIN` and `SUPER_ADMIN` roles.
5. **Automated Notifications:**
   - Trigger email notifications when: (a) a new case is received and auto-assigned (notify all Admins & Super-Admins), (b) a task is designated to an owner (notify owner + surface on dashboard), and (c) a case/finding is verified complete (automatically email the original submitter with the completed solution).
6. **Seed Data Completeness:**
   - Ensure seed scripts populate at least **15 controls** (mapped to NIST CSF 2.0), **25 evidence entries**, and **8 findings**, including an expired evidence item (`EV-014`), a rejected + replaced evidence item (`EV-019`), an accepted-evidence control still marked `Not Assessed` (`CTL-02`), an overdue CAPA (`FND-04`), and a reopened finding (`FND-04`).
