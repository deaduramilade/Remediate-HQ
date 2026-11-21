# AI Agent Protocol — RemediateHQ Engineering Standards

> **Category:** Operations & Engineering · **Repository:** `https://github.com/deaduramilade/Remediate-HQ`

## 1. Context & Edit Discipline
1. **Read Economically:** Inspect only the specifications and target code slices required for the active task rather than loading unrelated modules.
2. **Surgical Edits:** Modify only scoped files needed by the active step; avoid rewrites of unrelated finished modules.
3. **Verify Before Claiming:** Only report test results, file paths, symbol names, and command exit codes observed directly after final edits.

## 2. Specification Routing
- **Charter & Scope:** [../../charter.md](../../charter.md)
- **Architecture, Schema, Seeding & API:** [../architecture/ARCHITECTURE.md](../architecture/ARCHITECTURE.md), [../architecture/DATABASE_AND_API.md](../architecture/DATABASE_AND_API.md), [../architecture/PERSISTENCE.md](../architecture/PERSISTENCE.md)
- **UI/UX Command-Center:** [../architecture/DESIGN_AND_STRUCTURE.md](../architecture/DESIGN_AND_STRUCTURE.md)
- **Auth, Turnstile, OTP, OAuth, Sessions & SoD:** [../security-and-compliance/SECURITY_AND_AUTH.md](../security-and-compliance/SECURITY_AND_AUTH.md)
- **Legal & Compliance Disclaimers:** [../legal/PRIVACY_NOTICE.md](../legal/PRIVACY_NOTICE.md), [../legal/TERMS_AND_CONDITIONS.md](../legal/TERMS_AND_CONDITIONS.md)

## 3. Pre-Completion Gate
- Confirm zero hardcoded secrets, backdoors, or unauthenticated protected endpoints.
- Confirm `.skills/`, `.env*` (except `.env.example`), and `storage/private/` remain ignored by Git.
- Confirm SoD `403`, decoupled effectiveness, version preservation, 24h/12h non-sliding session TTLs, and non-certification disclaimers remain intact.
