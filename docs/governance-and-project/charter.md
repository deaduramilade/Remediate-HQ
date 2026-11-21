# Project Charter Reference — RemediateHQ

> **Category:** Governance & Project · **Repository:** `https://github.com/deaduramilade/Remediate-HQ`  
> **Authoritative Control Document:** See root [`charter.md`](../../charter.md) for the complete Group 2 Capstone charter.

## Summary Overview

- **Platform Name:** **RemediateHQ** — Control Evidence and Compliance Assurance Platform
- **Cohort & Team:** GRC208 Capstone Project — Group 2 (Sponsored by **Aminu Idris**, presented to Course Supervisor & Office of the Commandant)
- **Target Timeline:** Kickoff November 17, 2026 · Final E-Campus Submission **December 15, 2026 at 11:59 PM WAT**
- **Domain Dataset:** Fictitious Nigerian FinTech (**PayBridge NG**) mapped across 5 domains (`Access Management`, `Asset Management`, `Backups`, `Incident Handling`, `Governance`) to **NIST CSF 2.0**
- **Non-Negotiable Architecture Pillars:**
  1. Decoupled `evidence_status` vs. `effectiveness_status` (`CTL-02` defense baseline)
  2. Server-side Segregation of Duties (`403 Forbidden` on self-review, self-testing, and self-CAPA closure)
  3. Immutable evidence versions & reviewer comments (`EV-019` baseline) + expired evidence visibility (`EV-014` baseline)
  4. Automated workload routing (`_auto_assign_owner_locked`) + pinned dashboard task + 5 transactional email triggers
  5. Strict 24h Standard User vs. 12h Admin/Super-Admin non-sliding sessions guarded by Cloudflare Turnstile, Passwordless Email OTP, and Google/Microsoft OAuth 2.0 PKCE
  6. Filter-exact CSV/PDF exports with non-certification assurance disclaimers and immutable `audit_logs`
