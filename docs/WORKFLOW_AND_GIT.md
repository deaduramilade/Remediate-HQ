# Workflow & Git Collaboration Guide — RemediateHQ

1. **Design & Layout Alignment:** Keep screens uncluttered and aligned with `charter.md` and `docs/DESIGN_AND_STRUCTURE.md`.
2. **Incremental Engineering:** Build in focused increments guided by `GEMINI.md`, `docs/AI_AGENT_PROTOCOL.md`, and local instructions.
3. **Branch & Commit Discipline:**
   - Keep `.skills/` and all `.env*` files (except `.env.example`) strictly untracked.
   - Work on clear feature branches (e.g., `feat/landing-login-dashboard`, `feat/evidence-testing-capa`, `feat/auth-sessions-notifications`).
   - Keep commits scoped and free of secrets, `.env` files, keys, or real PII.
   - Keep API/schema contracts in `backend/app/schemas/grc.py` and `frontend/src/types/grc.ts` synchronized across frontend and backend sub-teams.
4. **Pre-Submission Verification:** Walk through all required GRC208 demo scenarios, verify exported report totals match underlying records, and complete E-Campus submission before **December 15, 2026, at 11:59 PM WAT**.
