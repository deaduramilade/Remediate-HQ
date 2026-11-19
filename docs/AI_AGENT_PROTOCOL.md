# AI Agent Protocol (Token Efficiency & Multi-Agent Alignment)

## Token Conservation Rules
1. **Read Only What You Need:** Load only the files required for the active task instead of dumping entire docs or unrelated modules into context.
2. **Diff-First Edits:** Apply surgical changes to target files; avoid reprinting unchanged boilerplate or rewriting whole files unless required.
3. **Concise Outputs:** Keep explanations brief and put implementation details directly in the target files.
4. **No Speculative Code:** Do not invent unrequested features, extra abstractions, or placeholder bloat.

## Task Routing
- **UI/UX & Frontend Layout:** Follow `charter.md` + `docs/DESIGN_AND_STRUCTURE.md`.
- **Workflows, Auto-Routing, Testing, CAPA & Notifications:** Follow `charter.md` + `docs/ARCHITECTURE.md` + `docs/DATABASE_AND_API.md`.
- **Auth, Cloudflare, OTP, OAuth & Sessions:** Follow `charter.md` + `docs/SECURITY_AND_AUTH.md`.
- **Git & Handoffs:** Follow `docs/WORKFLOW_AND_GIT.md`.

## Pre-Completion Check
- Does the change stay strictly within scope and preserve existing behavior?
- Are SoD, non-auto-effectiveness, version history, session rules, zero hardcoded secrets, and notification triggers intact?
- Are `.skills/` and `.env*` files completely ignored by Git?
