# Development Guide — RemediateHQ

> **Category:** Operations & Engineering · **Repository:** `https://github.com/deaduramilade/Remediate-HQ`

## 1. Prerequisites

- **Git** (`2.40+`)
- **Node.js `20+`** and **npm** (`frontend/`)
- **Python `3.12+`** (`backend/`)
- **PostgreSQL `15+`** (optional for keyless local dev sandbox, required for persistent live DB & `seed.py --strict`)

---

## 2. Clone & Configure Environment

```bash
git clone https://github.com/deaduramilade/Remediate-HQ.git
cd Remediate-HQ
cp .env.example .env
cp .env.example frontend/.env.local
```

Never commit `.env`, `frontend/.env.local`, private keys, or files under `storage/private/` or `.skills/`.

---

## 3. Running Backend & Seeding PostgreSQL (`backend/`)

```bash
cd backend
python -m venv .venv
# Windows PowerShell: .venv\Scripts\Activate.ps1
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt

# Seed PostgreSQL idempotently once DATABASE_URL is configured:
PYTHONPATH=. python -m app.db.seed --strict

# Start FastAPI server:
uvicorn app.main:app --reload --port 8000
```

* **Dataset Only Validation (no live DB required):** `PYTHONPATH=backend python -m app.db.seed --validate-only`
* **Private Attachments:** Development uploads are stored safely outside web roots under `PRIVATE_STORAGE_DIR` (`storage/private`, Git-ignored).

---

## 4. Running Frontend (`frontend/`)

```bash
cd frontend
npm install
npm run dev
```

Access the portal at `http://localhost:3000`. Evaluate seeded **PayBridge NG** personas on `/login`:
- Control Owners: `adaeze.okafor@paybridge.ng`, `funke.adeyemi@paybridge.ng`, `chinedu.obi@paybridge.ng`, `musa.danjuma@paybridge.ng`, `ngozi.eze@paybridge.ng` (`20m` Turnstile lock · `24h` max)
- Evidence Reviewer: `tunde.bakare@paybridge.ng` (`20m` Turnstile lock · `24h` max)
- Read-Only Auditor: `kemi.folarin@paybridge.ng` (`20m` Turnstile lock · `24h` max)
- Super-Admins: `dolapo.johnson@paybridge.ng`, `samuel.okunribido@paybridge.ng` (`30m` Turnstile lock · `12h` strict)

Public legal pages live at `/privacy`, `/cookies`, and `/terms`; self-service name editing, sound cue previews, preferences, login session tracking, and (for Admins/Super-Admins) the private Work-Time Tracker & Attendance Log live at `/settings`.

---

## 5. Verification & Troubleshooting

* **Automated Checks:**
  * `PYTHONPATH=backend python backend/tests/verify_session_ttl_clamp.py` (`4/4` checks)
  * `PYTHONPATH=backend python backend/tests/verify_session_turnstile_lock.py` (`7/7` checks)
  * `PYTHONPATH=backend python backend/tests/verify_account_presence_worktime.py` (`8/8` checks)
* **`DATABASE_URL` Errors:** Confirm your PostgreSQL DSN starts with `postgresql://`, `postgresql+psycopg://`, or `postgresql+psycopg2://` and contains no `.env.example` placeholder strings.
* **HTTP `403` on Evidence Review / Testing / CAPA Closure:** Expected Segregation of Duties protection when signed in as the assigned Control Owner. Switch to `tunde.bakare@paybridge.ng` (Reviewer).
* **HTTP `403` on Attachment Download:** Expected IDOR guard logging `ATTACHMENT_ACCESS_DENIED` to `/audit-log` when a non-owner `CONTROL_OWNER` requests another owner's attachment.
* **HTTP `423` on Portal / API Requests:** Turnstile checkpoint elapsed (`20m` User / `30m` Admin). Complete the Turnstile challenge on the lock screen (`POST /api/auth/session/resume`) without extending the `24h` / `12h` absolute cap.
* **HTTP `401` on API Routes:** Session expired (`24h` / `12h`), logged out, self-revoked in `/settings`, or revoked by Super-Admin role promotion / kill-switch.
