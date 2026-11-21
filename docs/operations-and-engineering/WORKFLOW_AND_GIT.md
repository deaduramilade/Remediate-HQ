# Workflow & Git Collaboration Guide — RemediateHQ

> **Category:** Operations & Engineering · **Repository:** `https://github.com/deaduramilade/Remediate-HQ`

1. **Design & Layout Alignment:** Keep UI surfaces uncluttered and aligned with [charter.md](../../charter.md) and [DESIGN_AND_STRUCTURE.md](../architecture/DESIGN_AND_STRUCTURE.md).
2. **Incremental Engineering:** Build in scoped steps guided by [GEMINI.md](../../GEMINI.md) and [AI_AGENT_PROTOCOL.md](./AI_AGENT_PROTOCOL.md).
3. **Strict Repository Hygiene:**
   - Keep `.skills/`, `.env*` (except `.env.example`), private storage (`storage/private/`), SQLite test databases, and local virtualenvs strictly untracked via [`.gitignore`](../../.gitignore).
   - Never commit live API keys, passwords, database URLs, or real PII.
   - Keep API/schema contracts synchronized across [backend/app/schemas/grc.py](../../backend/app/schemas/grc.py) and [frontend/src/types/grc.ts](../../frontend/src/types/grc.ts).
4. **Branching & Sync:** Push verified increments cleanly to `origin/main` (`https://github.com/deaduramilade/Remediate-HQ.git`) or reviewed feature branches (`feat/...`, `fix/...`, `docs/...`) targeting `main`.
5. **Pre-Submission Gate:** Complete all 10 GRC208 PayBridge NG walkthrough scenarios, validate live report export parity, and submit all E-Campus deliverables before **December 15, 2026 at 11:59 PM WAT**.
