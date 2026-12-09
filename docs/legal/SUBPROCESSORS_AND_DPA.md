# RemediateHQ Subprocessor Register & Data Processing Baseline (DPA)

**Effective:** 2026-11-23  
**Version:** 1.0  
**Platform:** RemediateHQ (`GRC208 Capstone — Group 2`)  
**Repository:** `deaduramilade/Remediate-HQ`

---

## 1. Purpose & Regulatory Context

This document identifies infrastructure subprocessors and sets out the baseline Data Processing Addendum (DPA) safeguards required under the **Nigeria Data Protection Act (NDPA 2023)** (including **§41–43** on cross-border data transfers) and applicable sector rules before **RemediateHQ** is used outside the synthetic **PayBridge NG** demonstration environment.

> **Evaluation Scope:** In academic demonstration mode, RemediateHQ processes only synthetic **PayBridge NG** control and persona records. Operators deploying live organizational data must execute formal written DPAs with each active subprocessor below and update hosting region disclosures.

---

## 2. Authorized Infrastructure Subprocessors

| Subprocessor / Service | Processing Role | Categories of Data Processed | Transfer / Security Safeguards |
| :--- | :--- | :--- | :--- |
| **Cloudflare, Inc.** (WAF, Proxy & Turnstile) | Edge bot defense, TLS termination, and Turnstile challenge verification on `/login` | Client IP (transient challenge evaluation), Turnstile token, strictly necessary bot cookies (`__cf_bm`, `cf_clearance`) | TLS 1.2+/1.3 encryption in transit; zero marketing/analytics tracking SDKs |
| **Managed PostgreSQL Provider** | Primary relational database (`9` GRC & auth tables) | User work email, full name, RBAC role, hashed OTP/session digests, controls, evidence metadata, findings, immutable `audit_logs` | Encrypted connections (`sslmode=require`), encrypted backups, least-privilege `app_user` (`UPDATE`/`DELETE` revoked on `audit_logs`) |
| **Railway Corp.** *(Hosting & Persistent Volume)* | Application hosting (Next.js frontend, FastAPI backend), managed PostgreSQL, and isolated private evidence attachment volume (`/app/storage/private`) | Sanitized evidence attachments (`.pdf`, `.png`, `.jpg`, `.csv`, `.txt`, `.log`, `.json`, `.docx`, `.xlsx`) + SHA-256 digests | Non-public mounted volume outside web root, RBAC-gated download endpoint, short-lived HMAC signed URLs (`SIGNED_URL_TTL_SECONDS`) |
| **Resend / Institutional SMTP** | Transactional email delivery (`OTP` + lifecycle alerts) | Recipient work email, 6-digit OTP (short-lived 10m TTL), case assignment & verified CAPA solution alerts | TLS transport; no third-party marketing mailing lists |
| **Google LLC** *(Optional SSO)* | Federated authentication via OAuth 2.0 (`PKCE S256`) | Institutional email & display name upon explicit user SSO sign-in | OAuth 2.0 `PKCE S256`, short-lived `HttpOnly` `rhq_oauth_state` anti-CSRF cookie |
| **Microsoft Corporation** *(Optional SSO)* | Federated authentication via Microsoft Entra ID (`PKCE S256`) | Institutional email & display name upon explicit user SSO sign-in | OAuth 2.0 `PKCE S256`, short-lived `HttpOnly` `rhq_oauth_state` anti-CSRF cookie |

---

## 3. Cross-Border Transfer & Processor Obligations (Live Production)

Before processing real Nigerian financial or employee personal data in live production, the deploying Data Controller must verify:
1. **Executed DPAs & Transfer Mechanisms:** Standard Contractual Clauses (SCCs) or NDPC-recognized adequacy/binding safeguards are signed with every subprocessor located outside Nigeria (**NDPA 2023 §41–43**).
2. **Data Minimization:** Evidence uploads exclude unrelated customer PII (BVN, NIN, raw card PANs) unless strictly required and encrypted at rest.
3. **Subprocessor Change Notice:** Maintainers and deploying operators review subprocessor additions prior to enabling new external integrations.
