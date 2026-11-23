# RemediateHQ Terms and Conditions of Use

**Effective:** 2026-11-20  
**Version:** 1.0  
**Platform:** RemediateHQ (`GRC208 Capstone — Group 2`)  
**Repository:** `https://github.com/deaduramilade/Remediate-HQ`  
**Status:** Academic Capstone & Pre-Production Compliance Assurance Platform

---

## 1. Scope & Acceptance

These Terms govern access to and evaluation of **RemediateHQ**, the centralized Control Evidence and Compliance Assurance Platform developed by **GRC208 Capstone Group 2** for the fictitious Nigerian FinTech domain (**PayBridge NG**). By accessing the interface, API endpoints, or repository documentation, you agree to use the platform strictly for authorized GRC evaluation, academic defense, or approved internal testing.

---

## 2. Non-Certification & Compliance Assurance Disclaimer

> **CRITICAL BOUNDARY:** RemediateHQ supports structured control evidence collection, independent operating effectiveness testing, corrective action (CAPA) tracking, and audit readiness mapped to **NIST CSF 2.0**. **Use of RemediateHQ, dashboard KPIs, Evidence Indexes, or exported PDF/CSV Assurance Reports does NOT constitute formal legal advice, regulatory certification, CBN approval, NDPC compliance attestation, or ISO/PCI certification.**

Uploading or accepting supporting evidence never certifies or proves that a security control is operating effectively; independent testing by a conflict-free reviewer is always required.

---

## 3. Acceptable & Prohibited Use

Authorized evaluators, students, and operators must **not**:
- Attempt to bypass **Cloudflare Turnstile**, Email OTP rate limits/lockouts, OAuth PKCE verification, or `24h` / `12h` non-sliding session timeouts;
- Attempt to evade **Segregation of Duties (SoD)** (`owner_id !== current_user.id`) or download protected evidence attachments without explicit RBAC/ownership authorization;
- Upload malware, executable binaries, active scripts (`.exe`, `.sh`, `.html`, `.svg`), or unsafe external URIs (`javascript:`, `data:`) into intake or remediation workflows;
- Commit `.env` secrets, live database DSNs, API tokens, private keys, or untracked `.skills/` configuration files into Git history; or
- Submit real personal identifiable information (PII), live BVN/NIN numbers, live bank/payment credentials, or proprietary employer data into the **PayBridge NG** demonstration workspace.

---

## 4. Role Responsibilities & Session Governance

Users are personally accountable for actions audited under their session (`CONTROL_OWNER`, `EVIDENCE_REVIEWER`, `READ_ONLY_AUDITOR`, `ADMIN`, or `SUPER_ADMIN`):
- Standard user sessions expire strictly **24 hours** after authentication.
- Privileged `ADMIN` and `SUPER_ADMIN` sessions expire strictly **12 hours** after authentication.
- Super-Admins retain emergency authority to change user roles (revoking prior 24h sessions immediately) and invoke the session kill-switch in `/super-admin`.

---

## 5. Intellectual Property, Synthetic Dataset & Trademark Notice

Copyright (c) 2026 **GRC208 Capstone Group 2 Contributors (RemediateHQ)**. Source code in `deaduramilade/Remediate-HQ` is licensed under the root [LICENSE](../../LICENSE) (`MIT`).

- **Fictitious Dataset Non-Affiliation:** **PayBridge NG** is a purely fictitious Nigerian FinTech entity created exclusively for GRC208 academic evaluation. Any resemblance to real financial institutions, payment processors, or commercial brands is coincidental and implies no endorsement or affiliation.
- **Third-Party Trademarks:** **NIST Cybersecurity Framework (CSF) 2.0**, **Cloudflare**, **Google**, and **Microsoft** remain the trademarks of their respective owners and are referenced solely to describe technical integrations and framework mappings.

---

## 6. Warranties, Indemnification & Limitation of Liability

RemediateHQ is delivered `"AS IS"` and `"AS AVAILABLE"` under the root [LICENSE](../../LICENSE) as an academic and pre-production compliance assurance engineering platform without express or implied warranties of merchantability, uninterrupted uptime, or regulatory sufficiency. Project contributors and sponsors shall not be liable for direct, indirect, incidental, or consequential damages resulting from unauthorized production deployment, misconfigured environment secrets, or reliance on synthetic **PayBridge NG** demonstration outputs. Any third-party operator deploying RemediateHQ in production agrees to indemnify and hold harmless the Group 2 contributors and Course Sponsor from claims arising out of that operator's live data processing or regulatory non-compliance.

---

## 7. Governing Law & Jurisdiction

These Terms are governed by the laws of the **Federal Republic of Nigeria** (including applicable provisions of the **Nigeria Data Protection Act 2023**), without regard to conflict-of-law principles. Any live commercial or institutional deployment must specify its binding dispute-resolution venue before onboarding real users.
