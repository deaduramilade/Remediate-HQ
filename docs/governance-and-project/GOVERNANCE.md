# Project Governance — RemediateHQ (GRC208 Group 2)

> **Category:** Governance & Project · **Repository:** `https://github.com/deaduramilade/Remediate-HQ`

## 1. Capstone & Engineering Role Accountability

| Accountability Area | Owner / Lead Role | Core Responsibilities |
| :--- | :--- | :--- |
| **Course Sponsorship & Defense** | Aminu Idris (Project Sponsor) · Group 2 Contributors | Academic guidance, GRC208 rubric alignment, final Microsoft Teams defense before Office of the Commandant |
| **Frontend, UI/UX & Edge Integration** | Samuel Adeoluwa Okunribido | Next.js portal, Dual-Theme RHQ UI, Turnstile UI, Dashboard/Reports/Super-Admin consoles, Git & deployment setup |
| **Backend API & PostgreSQL Persistence** | Dolapo Olayimika Johnson | FastAPI services, SQLAlchemy 2.0 ORM, PostgreSQL schema/migrations, `seed.py`, private storage integration |
| **GRC Methodology, Testing & Defense** | Ibrahim Abdullahi | NIST CSF 2.0 taxonomy, PayBridge NG test scripts, SoD verification, capstone walkthrough recording |
| **Documentation & Slide Deck** | Oluwatimilehin Esther Adeleke & Muhammad Ishaq | Capstone PDF documentation, executive abstract (200–300 words), slide deck, cybersecurity research support |

---

## 2. Separation of Duties (Application & Repository)

1. **Application SoD (`403 Forbidden`):** Control Owners (`owner_id`) cannot approve/reject their own evidence, execute effectiveness tests on their own controls, or verify closure of their own CAPA findings—enforced identically for Standard Users, Admins, and Super-Admins.
2. **Governance Hierarchy:**
   - Standard user provisioning (`CONTROL_OWNER`, `EVIDENCE_REVIEWER`, `READ_ONLY_AUDITOR`) lives in `/admin` (`ADMIN`/`SUPER_ADMIN`).
   - Privilege promotion/revocation (`ADMIN`/`SUPER_ADMIN`), active session kill-switch, and Cloudflare/OAuth/OTP policy auditing live strictly in `/super-admin` (`SUPER_ADMIN` only).
3. **Repository Hygiene:** `.skills/` and `.env*` (except `.env.example`) must never be pushed to `deaduramilade/Remediate-HQ`; `main` stays deployable and verified before merges or releases.
