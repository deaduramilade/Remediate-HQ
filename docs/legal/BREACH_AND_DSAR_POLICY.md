# RemediateHQ 72-Hour Breach Notification & DSAR Policy

**Effective:** 2026-11-23  
**Version:** 1.0  
**Platform:** RemediateHQ (`GRC208 Capstone — Group 2`)  
**Repository:** `deaduramilade/Remediate-HQ`

---

## 1. Personal Data Breach Notification SOP (NDPA 2023 §40)

In any live deployment handling real personal data, the deploying Data Controller and Data Protection Officer (DPO) must execute the following incident timeline upon detecting a confirmed or reasonably suspected personal data breach:

1. **T+0 to T+2 Hours — Containment & Session Revocation:**
   - Isolate affected storage/API credentials and invoke the Super-Admin **Session Kill-Switch** (`/super-admin`) to immediately revoke compromised `rhq_session` tokens.
   - Preserve immutable `audit_logs` (including `ATTACHMENT_ACCESS_DENIED`, `SESSION_REVOKED_KILLSWITCH`, and auth events) for forensic investigation.
2. **T+2 to T+24 Hours — Severity & Scope Assessment:**
   - Determine whether personal data (work emails, names, uploaded evidence attachments) was accessed, exfiltrated, or altered, and evaluate risk to affected individuals' rights and freedoms.
3. **Within 72 Hours — Regulatory Notification (NDPA 2023 §40):**
   - Notify the **Nigeria Data Protection Commission (NDPC)** within **72 hours** of becoming aware of a breach likely to result in a risk to individuals' rights and freedoms (and notify sector regulators such as the **Central Bank of Nigeria (CBN)** where FinTech cybersecurity reporting thresholds apply).
4. **Without Undue Delay — Data Subject Notification:**
   - Where high risk to individuals exists, communicate clear incident facts, mitigation steps, and DPO contact details to affected users.

---

## 2. Data Subject Access, Rectification & Erasure Requests (DSAR)

Authorized users in a live deployment may submit requests to access, rectify, restrict, or erase their personal data:

- **Access & Portability:** Export user profile metadata (`email`, `full_name`, `role`, `domain_specialty`) and active/historical session timestamps.
- **Rectification:** Update inaccurate profile fields (`full_name`, `domain_specialty`) via `/admin` or `/super-admin` without altering historical audit trail attribution.
- **Erasure vs. Immutable Audit & Compliance Integrity:**
  - Because `audit_logs` and prior evidence version stacks (`v1`, `v2`, ...) are **append-only** to satisfy regulatory auditability and prevent tampering, deletion requests for departed or requesting personnel are fulfilled in live production via **account deactivation (`is_active = false`), immediate session revocation, and profile pseudonymization** (`redacted-user-<uuid>@anonymized.local`) rather than executing `DELETE` on historical compliance audit records.
  - Under **NDPA 2023**, retaining minimal immutable audit records where necessary for compliance with a legal obligation or establishment/defense of legal claims is documented by the deploying Controller's retention schedule.
