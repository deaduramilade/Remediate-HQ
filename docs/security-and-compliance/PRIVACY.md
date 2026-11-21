# Privacy Notice Engineering Framework — RemediateHQ

> **Category:** Security & Compliance · **Repository:** `https://github.com/deaduramilade/Remediate-HQ`

This document defines privacy-by-design engineering standards implemented in **RemediateHQ** and supplements the user-facing baseline in [PRIVACY_NOTICE.md](../legal/PRIVACY_NOTICE.md).

## 1. Current Engineering Privacy Posture

* **Minimal Data Collection:** Only business email, display name, RBAC role, domain specialty, and compliance workflow artifacts are stored. RemediateHQ collects zero consumer payment cards, biometric templates, or advertising identifiers.
* **No Third-Party Tracking SDKs:** Public landing and portal views (`frontend/`) make zero calls to analytics brokers, behavioral ad networks, or external font CDNs during authenticated sessions.
* **Cryptographic Credential Minimization:** Passwordless Email OTP codes are salted with `OTP_PEPPER_SECRET` via `HMAC-SHA256` and single-use invalidated; session cookies hold opaque SHA-256-indexed identifiers rather than client-readable JWT profiles.
* **Masked User Acknowledgments:** `POST /api/auth/otp/request` returns masked email strings (`ad***r@paybridge.ng`) to minimize accidental shoulder-surfing or response exposure.

---

## 2. Nigerian Data Protection Act (NDPA 2023) Engineering Alignment

1. **Purpose Limitation:** Identity claims are used strictly for RBAC authorization, Segregation of Duties (`owner_id !== actor_id`), task auto-assignment, and compliance notification delivery (`NEW_CASE_ASSIGNED`, `TASK_DESIGNATED_TO_OWNER`, `CASE_COMPLETED_WITH_SOLUTION`).
2. **Evidence & Attachment Isolation:** Private attachment storage prevents unauthenticated enumeration (`403` + `ATTACHMENT_ACCESS_DENIED`).
3. **Production Privacy Gate:** Before transitioning from fictitious **PayBridge NG** data to real employees or audit evidence, operators must register processing activities under NDPA 2023, assign a Data Protection Officer (DPO), finalize retention/erasure jobs respecting legal holds, and publish domain-specific [PRIVACY_NOTICE.md](../legal/PRIVACY_NOTICE.md) and [COOKIE_NOTICE.md](../legal/COOKIE_NOTICE.md) endpoints.
