# Production Assurance & Go-Live Readiness Gate — RemediateHQ

> **Category:** Governance & Project · **Repository:** `https://github.com/deaduramilade/Remediate-HQ`  
> **Current Status:** **GRC208 Capstone Complete / Pre-Production Evaluation Only**

## 1. Purpose & Non-Certification Rule

This document defines the minimum technical and governance gates required before promoting **RemediateHQ** from the fictitious **PayBridge NG** capstone workspace to a live financial institution environment. Passing unit/integration checks proves engineering control integrity—not legal compliance or CBN/NDPC certification.

---

## 2. Production Readiness Checklist

| Gate | Required Evidence | Target Owner |
| :--- | :--- | :--- |
| **Live PostgreSQL & Immutable Audit** | Provisioned PostgreSQL 15+, migrations run, `seed.py --strict` verified (or production org seeded), `REVOKE UPDATE, DELETE ON audit_logs` executed. | Backend / DB Lead |
| **Private Volume Storage & AV** | Mounted Railway Persistent Volume (`/app/storage/private`) verified writable, outside web roots, short-lived signed URLs (`SIGNED_URL_TTL_SECONDS`), optional malware scan pipeline. | Cloud / Security Lead |
| **Cloudflare Edge, Turnstile & Auth** | Cloudflare proxy + OWASP WAF active, live Turnstile site/secret keys enabled (gates `/login` and `20m`/`30m` session resume), `OTP_PEPPER_SECRET` & `SESSION_SECRET_KEY` injected cleanly, `ENVIRONMENT=production`. | Security / Full-Stack Lead |
| **Transactional Email & Alerts** | Live `RESEND_API_KEY` or authenticated TLS SMTP verified for OTPs, sign-in/sign-up security emails, and Triggers 1–5 (`NEW_CASE_ASSIGNED` through `CASE_COMPLETED_WITH_SOLUTION`). | Backend Lead |
| **Independent Security & Privacy Review** | Pen-test / SoD validation confirmed (`403` across owner self-actions, cross-user session revokes, and unauthorized attachment downloads), NDPA 2023 DPIA & updated [legal/ notices](../legal/PRIVACY_NOTICE.md) (`/privacy`, `/cookies`, `/terms`) approved. | GRC / Legal / Privacy Lead |
| **Backup & Restore Verification** | Encrypted DB backups tested with timed restoration into staging proving zero audit trail corruption ([DISASTER_RECOVERY.md](../operations-and-engineering/DISASTER_RECOVERY.md)). | Operations Lead |

Until every gate above carries live staging/production evidence, RemediateHQ operates strictly as an assurance prototype using synthetic **PayBridge NG** data.
