# RemediateHQ Backend API (`FastAPI + Pydantic v2 + SQLAlchemy 2.0`)

This service provides the typed backend foundation for **RemediateHQ** (GRC208 Capstone — **PayBridge NG**).

## Structure

```text
backend/
├── app/
│   ├── core/
│   │   ├── config.py      # Environment-only configuration (no hardcoded secrets)
│   │   └── security.py    # SoD guards (403), 12h/24h session TTLs, HTTPS URL sanitizer
│   ├── db/
│   │   ├── schema.sql     # PostgreSQL 9-table DDL + immutable audit_logs grants
│   │   └── session.py     # SQLAlchemy 2.0 engine & request DB dependency
│   ├── models/
│   │   └── grc.py         # SQLAlchemy ORM models matching schema.sql
│   ├── schemas/
│   │   └── grc.py         # Pydantic v2 request/response schemas & invariants
│   └── main.py            # FastAPI application entrypoint + /api/health
└── requirements.txt
```

## Integration Notes for Backend Development

1. **Zero Hardcoded Secrets:** Copy root `.env.example` to `.env` before running locally. All credentials (`DATABASE_URL`, `SESSION_SECRET_KEY`, `OTP_PEPPER_SECRET`, Cloudflare Turnstile, Resend/SMTP, Google/Microsoft OAuth) load exclusively via environment variables.
2. **Non-Negotiable Compliance Guards:**
   - Call `enforce_segregation_of_duties(current_user.id, owner_id, action_name)` on every evidence review, effectiveness test, and finding verification/reopen endpoint.
   - Never mutate `controls.effectiveness_status` from evidence upload or evidence acceptance routes.
   - Never overwrite or delete rows in `evidence_versions` or `audit_logs`.
   - Enforce strict non-sliding session expiry via `compute_session_expiry(user.role, now)`.
3. **Mandatory GRC208 Seed Dataset:** Ensure seed scripts populate at least 15 controls (NIST CSF 2.0), 25 evidence items, and 8 findings, covering `EV-014` (Expired), `EV-019` (`v1` Rejected + `v2` replacement), `CTL-02` (Accepted evidence, `Not Assessed` effectiveness), and `FND-04` (Overdue & Reopened).
