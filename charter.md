# Project Charter: RemediateHQ — Control Evidence and Compliance Assurance Platform

## 1. Project Metadata & Document Control

| Field | Details |
| :--- | :--- |
| **Platform Name** | **RemediateHQ** |
| **Project Title** | Control Evidence and Compliance Assurance Platform |
| **Course / Cohort** | GRC208 — Capstone Project (Group 2) |
| **Target Domain** | Nigerian FinTech Sector (Fictitious Organization & Dataset: **PayBridge NG**) |
| **Project Sponsor / Supervisor** | Aminu Idris (`aminu.idris.149@icdfa.edu.ng` \| `+2348148954596`) |
| **Presentation Audience** | Course Supervisor & Office of the Commandant (Microsoft Teams) |
| **Kickoff Date** | November 17, 2026 |
| **Final Submission Deadline** | December 15, 2026 at 11:59 PM WAT |
| **Governance Model** | Collective Leadership (Shared Ownership Across Sub-Teams) |
| **Document Status** | Version 1.0 — Single Source of Truth for Antigravity IDE & Team Alignment |

---

## 2. Executive Summary & Business Problem

Organizations managing regulatory and security compliance through email threads, spreadsheets, and shared folders routinely suffer from missed evidence deadlines, expired documentation, version loss, and weak audit traceability. Critically, leadership cannot reliably distinguish between controls that merely have uploaded documents and controls that have been independently tested for operating effectiveness.

Group 2 will design, build, and deploy **RemediateHQ**, a centralized web application tailored to a fictitious Nigerian FinTech organization (**PayBridge NG**). The platform connects security controls, responsible owners, evidence requests, reviewer decisions, control effectiveness testing, corrective actions (CAPA), reporting, and immutable audit logs within a strict role-based security model.

---

## 3. Project Objectives & Success Criteria

* **Centralized GRC Workflow:** Deliver a working web application backed by persistent database storage covering all required compliance modules.
* **Decoupled Assurance Logic:** Never treat uploading or accepting evidence as proof that a control is effective. Distinguish clearly between *Evidence Status* and *Control Effectiveness* (`Not Assessed`, `Effective`, `Ineffective`).
* **Segregation of Duties (SoD) & RBAC:** Enforce permissions across roles, ensuring Control Owners cannot approve their own evidence or verify closure of their own corrective actions, and preventing unauthorized access to protected attachments.
* **Version Retention & Audit Trail:** Retain prior versions and reviewer rejection reasons when replacement evidence is submitted, track reopened findings, and record responsible users and timestamps for important actions.
* **Accurate Reporting & Disclaimer:** Export Evidence Index and Assurance Reports whose totals match underlying records, accompanied by a clear notice that the platform supports compliance assurance and does not automatically certify an organization.
* **Safe Demonstration Data:** Use exclusively fictitious Nigerian FinTech data mapped to NIST Cybersecurity Framework (CSF) 2.0 outcomes.

---

## 4. Functional Scope & Workflow Requirements

### Core GRC Modules
1. **Control Library:** At least **15** security controls across access management, asset management, backups, incident handling, and governance, recording objective, owner, review frequency, reference, and NIST CSF 2.0 outcome mappings with explanations.
2. **Multi-Modal Intake & Evidence Requests:** Support collecting data/evidence as structured entries, file attachments, and reference links. Reviewers can request evidence with a description, assessment period, and deadline; owners can submit entries, attachments, links, and notes.
3. **Intelligent Task Auto-Assignment:** Automatically route/designate tasks to matching responsible owners based on control/domain mapping and workload, with immediate notification and a prominent view of the newest assigned task and its deadline.
4. **Evidence Review Workflow:** Support statuses (`Requested`, `Submitted`, `Under Review`, `Accepted`, `Rejected`). Require a reason when rejecting evidence, and allow owners to submit replacements while retaining previous versions and comments.
5. **Evidence Validity & History:** Record submission dates, versions, assessment periods, and review/expiry dates; flag outdated/expired evidence; preserve actor attribution.
6. **Dedicated Control Effectiveness Testing:** Provide a dedicated testing workflow/page recording test procedure, sample examined, expected result, actual result, and reviewer conclusion (`Effective`, `Ineffective`, `Not Assessed`).
7. **Findings & Corrective Actions (CAPA):** Create findings linked to controls and failed tests with severity, responsible owner, corrective action/recommendations, deadline, and supporting evidence; require authorized verification before closing, with ability to reopen when remediation is inadequate; notify the original submitter/uploader with the solution when a case is completed.
8. **Dashboard, Reporting & Audit History:** Display outstanding requests, expired/rejected evidence, test results, open findings, and overdue corrective actions; support filtering by owner, assessment period, and status; export Evidence Index and Assurance Reports; maintain a read-only audit trail.

### Access Tiers, Edge Security & Session Rules
* **Roles & Consoles:** Standard Users (Control Owner, Evidence Reviewer, Read-Only Auditor), **Admin** position/privilege, and **Super-Admin** dashboard and platform controls.
* **Cloudflare & Authentication:** Protected by Cloudflare; passwordless login sending a one-time passcode (OTP) to email, plus **Google** and **Microsoft** sign-in and sign-up.
* **Session Retention Limits:**
  * **Consumers / Standard Users:** Maximum **24-hour** login session retention.
  * **Admins & Super-Admins:** Strict **12-hour** login session retention.
* **Automated Notifications:**
  * Notify **all Admins and Super-Admins** via email when a new case is assigned and received.
  * Immediately notify each **designated task owner** and surface their newest task and deadline clearly.
  * Automatically notify the **original user who brought/uploaded a case** via email upon completion, including the solution.

### Minimum Demonstration Dataset
* At least **15** security controls
* At least **25** evidence entries
* At least **8** audit findings
* At least **1** expired evidence item (`EV-014`)
* At least **1** rejected submission and its replacement (`EV-019`, both versions and comments retained)
* At least **1** control with accepted evidence that has not been tested (`CTL-02`, `Not Assessed`)
* At least **1** overdue corrective action (`FND-04`)
* At least **1** finding reopened due to inadequate remediation (`FND-04`)

---

## 5. Team & Deliverables Reference

* **Contributors:** Samuel Adeoluwa Okunribido (UI/UX, Frontend/Full-Stack, Cloud Hosting), Dolapo Olayimika Johnson (Backend/DB/Full-Stack), Ibrahim Abdullahi (GRC/AML, Effectiveness Testing, Walkthrough Video), Oluwatimilehin Esther Adeleke (Slides & Documentation), Muhammad Ishaq (Slides & Cybersecurity/GRC Support), plus remaining Group 2 members.
* **Cadence:** Midweek checkpoints (Wednesdays) and Weekly Syncs (Sundays at 8:00 PM WAT).
* **Final E-Campus Package (Due Dec 15, 2026, 11:59 PM WAT):** Working app with persistent DB, source code + setup & demo accounts, 200–300 word abstract, PDF project documentation, 8–12 min walkthrough video link, 10–12 presentation slides, and contribution record.
