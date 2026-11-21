# Contributing to RemediateHQ

> **Category:** Governance & Project · **Repository:** `https://github.com/deaduramilade/Remediate-HQ`

Thank you for contributing to **RemediateHQ** (**GRC208 Capstone Group 2 — PayBridge NG**).

## 1. Branching & Development Workflow

1. Sync your local repository cleanly:
   ```bash
   git switch main
   git pull --ff-only origin main
   git switch -c feat/short-scope-name
   ```
2. Keep UI layouts uncluttered and aligned with [charter.md](../../charter.md) and [DESIGN_AND_STRUCTURE.md](../architecture/DESIGN_AND_STRUCTURE.md).
3. Keep frontend & backend API/schema contracts synchronized across [backend/app/schemas/grc.py](../../backend/app/schemas/grc.py) and [frontend/src/types/grc.ts](../../frontend/src/types/grc.ts).
4. Run all required checks before opening a PR against `main`:
   - Backend compile & invariant verification (`python -m py_compile`, `verify_auth.py`, `verify_step3_grc.py`, `verify_step4.py`, `verify_item2.py`, `verify_item3.py`)
   - Frontend typecheck & production build (`npx tsc --noEmit` & `npm run build` inside `frontend/`)
   - Git hygiene verification (`git status` confirming `.skills/`, `.env*`, and `storage/private/` are untracked)
   - Pre-submission gate: walk through all 10 GRC208 PayBridge NG scenarios, verify report parity, and complete E-Campus deliverables before **December 15, 2026, at 11:59 PM WAT**.

## 2. Non-Negotiable Code & Security Rules

- **Zero Secrets in Git:** Never commit `.env`, `.env.local`, database passwords, OAuth secrets, Turnstile secret keys, or private uploads (`storage/private/`). Use `.env.example` with non-secret placeholders only.
- **Keep `.skills/` Local:** Leave `.skills/` strictly untracked via `.gitignore`.
- **Never Break Core GRC Invariants:**
  1. Evidence acceptance must never set `controls.effectiveness_status = "Effective"`.
  2. Owners (`owner_id == current_user.id`) must always receive `403 Forbidden` on self-review, self-testing, and CAPA closure.
  3. Replacement evidence must preserve all prior `v1..vn` rows and rejection reasons.
  4. Sessions remain non-sliding (`24h` User / `12h` Admin) and `audit_logs` remain append-only.
  5. Use strictly synthetic **PayBridge NG** evaluation data—never real PII.

See [DEVELOPMENT.md](../operations-and-engineering/DEVELOPMENT.md) and [TESTING.md](../operations-and-engineering/TESTING.md) for detailed local instructions.
