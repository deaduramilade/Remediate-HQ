# HTTP API Reference — RemediateHQ FastAPI Backend

> **Category:** Architecture & Design · **Repository:** `https://github.com/deaduramilade/Remediate-HQ`  
> **Mounted Routers:** [main.py](../../backend/app/main.py) · [routes/auth.py](../../backend/app/api/routes/auth.py) · [routes/grc.py](../../backend/app/api/routes/grc.py)

## 1. Base URL, Health & Error Envelope

* **Default Local Dev Origin:** `http://127.0.0.1:8000` (OpenAPI docs enabled in development at `/docs`; disabled when `ENVIRONMENT != "development"`).
* **Public Endpoints:** `GET /` and `GET /health` report non-sensitive service metadata and health.
* **Protected Endpoints:** All `/api/grc/*` routes require a valid server-side session supplied via the `HttpOnly` cookie `rhq_session` or an `Authorization: Bearer <token>` header; expired, revoked, or missing sessions return `401 Unauthorized`.

---

## 2. Authentication & Session Endpoints (`/api/auth/*` & `/auth/*`)

| Method & Path | Access | Behavior & Guarantees |
| :--- | :--- | :--- |
| `POST /api/auth/otp/request` | Public + Turnstile | Verifies `turnstile_token`, enforces `5` requests / `15m` rate limit (`429`), generates 6-digit OTP (`10m` TTL), dispatches via Resend/SMTP. |
| `POST /api/auth/otp/verify` | Public | Constant-time hash verification, `3`-strike lockout (`403`), single-use consumption (`401` on replay), issues `24h` User or `12h` Admin `HttpOnly; SameSite=Lax` session cookie. |
| `GET /api/auth/oauth/{provider}` | Public + Turnstile | `google` or `microsoft`: generates PKCE `S256` challenge & state cookie (`rhq_oauth_state`), returns provider authorization URL (`503` if provider unset). |
| `GET /api/auth/oauth/{provider}/callback` | Public | Validates `state` vs. cookie (`403` mismatch), exchanges code, provisions first-time user as `CONTROL_OWNER`, sets session cookie, redirects to portal. |
| `GET /api/auth/session` | Authenticated | Returns active `SessionInfoResponse` (`user`, `ttl_policy_hours`, `remaining_seconds`, `is_non_sliding=true`). |
| `POST /api/auth/logout` | Authenticated | Revokes server session immediately (`revoked_at`) and clears `rhq_session` (`Max-Age=0`). |

---

## 3. Compliance Workflow & Governance Endpoints (`/api/grc/*`)

### Dashboard, Controls & Intake
* `GET /api/grc/dashboard` — Query filters `owner_id`, `assessment_period`, `status`. Returns KPI counts, pinned **"Newest Assigned Task & Deadline"**, filtered lists, notifications, and audit log slice.
* `GET /api/grc/users` — Active PayBridge NG directory.
* `GET /api/grc/controls` & `POST /api/grc/controls` — List controls; create control (`ADMIN`/`SUPER_ADMIN`/`EVIDENCE_REVIEWER`) initialized to `effectiveness_status = "Not Assessed"`.
* `PUT /api/grc/controls/{control_id}` — `ADMIN`/`SUPER_ADMIN` metadata edit (never alters `effectiveness_status`).

### Evidence, Reviews & Protected Attachments
* `GET /api/grc/evidence` — Filter by `status`, `assessment_period`, `owner_id`.
* `POST /api/grc/intake` — Multi-modal intake (`entry_notes`, `https://` link, sanitized attachment / optional `attachment_content_base64`); runs auto-assignment, triggers `NEW_CASE_ASSIGNED` + `TASK_DESIGNATED_TO_OWNER`.
* `PATCH /api/grc/intake/{evidence_id}/assign` — `ADMIN`/`SUPER_ADMIN` manual owner override (`ADMIN_OWNER_OVERRIDE` audit).
* `POST /api/grc/evidence/{evidence_id}/submissions` — Appends `v(n+1)` atomically while preserving `v1..vn` history and rejection comments.
* `POST /api/grc/evidence/{evidence_id}/review` — Reviewer decision (`Under Review`, `Accepted`, `Rejected`). Blocks self-approval (`403`), requires `reviewer_comment` on rejection (`400`), never sets `effectiveness_status = "Effective"`.
* `GET /api/grc/evidence/{evidence_id}/versions/{version_number}/download` — RBAC + owner check; returns `AttachmentDownloadResponse` with short-lived signed URL & `sha256_digest`, or `403` + logs `ATTACHMENT_ACCESS_DENIED`.
* `GET /api/grc/evidence/{evidence_id}/versions/{version_number}/artifact` — Streams verified attachment bytes (`X-Content-Type-Options: nosniff`, `Cache-Control: no-store`) or blocks unauthorized users with `403` + `ATTACHMENT_ACCESS_DENIED`.

### Effectiveness Testing, CAPA, Reports & Administration
* `GET /api/grc/testing` & `POST /api/grc/testing` — Independent testing (`403` if `current_user.id == control.owner_id`); failed tests can auto-raise linked `Finding` records.
* `GET /api/grc/findings` & `POST /api/grc/findings` — List/create findings linked to controls/tests.
* `POST /api/grc/findings/{finding_id}/remediate` — Owner remediation notes, `https://` proof link, sanitized private attachment.
* `POST /api/grc/findings/{finding_id}/verify` — Conflict-free reviewer verification (`403` on self-verification) triggering `CASE_COMPLETED_WITH_SOLUTION` email to `raised_by`.
* `POST /api/grc/findings/{finding_id}/reopen` — Reopens finding (`403` on self-reopen) with mandatory `reopen_reason`.
* `GET /api/grc/reports/export?type=evidence_index|assurance_report&format=csv|pdf` — Exports CWE-1236-safe CSV or `%PDF-1.4` report with 100% live filter parity and non-certification disclaimer.
* `GET /api/grc/audit-logs` & `GET /api/grc/notifications` — Append-only audit events and notification dispatch log.
* `POST /api/grc/admin/users` — `ADMIN`/`SUPER_ADMIN` invites/updates standard roles only (`403` if target is `ADMIN`/`SUPER_ADMIN`).
* `PATCH /api/grc/super-admin/users/{user_id}/role`, `GET /api/grc/super-admin/sessions`, `DELETE /api/grc/super-admin/sessions/{session_id}`, `GET /api/grc/super-admin/governance` — `SUPER_ADMIN` only; role promotions revoke existing 24h sessions immediately.
