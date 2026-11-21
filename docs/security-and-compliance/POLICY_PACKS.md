# NIST CSF 2.0 & Nigerian FinTech Policy Mappings — RemediateHQ

> **Category:** Security & Compliance · **Repository:** `https://github.com/deaduramilade/Remediate-HQ`

## 1. Framework & Control Policy Baseline (`PayBridge NG`)

Unlike static compliance checklists, **RemediateHQ** enforces policy governance through database-backed security controls, explicit regulatory references, rationales explaining *how* each control satisfies its **NIST CSF 2.0** outcome, and independent operating effectiveness tests.

Every control entry in `controls` (`CTL-01`..`CTL-15+`) binds:
* **`domain`:** One of `Access Management`, `Asset Management`, `Backups`, `Incident Handling`, `Governance`;
* **`nist_csf_code` & `nist_mapping_explanation`:** Exact NIST CSF 2.0 subcategory mapping and justification;
* **`regulatory_reference`:** Applicable Nigerian FinTech & international standard citation (CBN Risk-Based Cybersecurity Guidelines, NDPA 2023, PCI-DSS v4.0, ISO 27001);
* **`review_frequency`:** `Monthly`, `Quarterly`, `Semi-Annual`, or `Annual` cadence driving evidence expiry flagging (`EV-014`); and
* **`evidence_status` vs. `effectiveness_status`:** Independently tracked states.

---

## 2. Seeded Control-to-Policy Matrix (`CTL-01` – `CTL-15`)

| Control ID | Domain | NIST CSF 2.0 | Regulatory Reference | Default Owner |
| :--- | :--- | :--- | :--- | :--- |
| `CTL-01` | Access Management | `PR.AA-01` | CBN Cybersecurity Guidelines §4.2 | Adaeze Okafor |
| `CTL-02` | Access Management | `PR.AA-05` | CBN Risk-Based Cybersecurity §4.4 | Adaeze Okafor |
| `CTL-03` | Access Management | `PR.AA-03` | ISO 27001 A.5.18 / NDPA | Adaeze Okafor |
| `CTL-04` | Asset Management | `ID.AM-01` | CBN Cybersecurity §3.1 | Funke Adeyemi |
| `CTL-05` | Asset Management | `PR.DS-01` | PCI-DSS v4.0 Req 3.6 | Funke Adeyemi |
| `CTL-06` | Backups | `PR.DS-11` | CBN Business Continuity §5.3 | Chinedu Obi |
| `CTL-07` | Backups | `PR.IR-04` | NDPA 2023 Art. 39 | Chinedu Obi |
| `CTL-08` | Incident Handling | `DE.CM-01` | CBN Cybersecurity §6.1 | Musa Danjuma |
| `CTL-09` | Incident Handling | `RS.CO-02` | CBN Incident Directive §6.4 | Musa Danjuma |
| `CTL-10` | Incident Handling | `RS.MI-01` | NIST CSF 2.0 / CBN §6.2 | Musa Danjuma |
| `CTL-11` | Governance | `GV.SC-06` | NDPA 2023 / CBN §7.1 | Ngozi Eze |
| `CTL-12` | Governance | `GV.RM-02` | NDPA 2023 §28 | Ngozi Eze |
| `CTL-13` | Governance | `PR.PS-02` | CBN IT Governance §4.8 | Ngozi Eze |
| `CTL-14` | Access Management | `PR.IR-01` | CBN Open Banking API Standard | Adaeze Okafor |
| `CTL-15` | Asset Management | `ID.RA-01` | CBN Cybersecurity §5.1 | Funke Adeyemi |

---

## 3. Policy Lifecycle Governance Rules

1. **Authoring & Editing (`/admin`, `/controls`):** Only `ADMIN`, `SUPER_ADMIN`, or `EVIDENCE_REVIEWER` may create new controls (`POST /api/grc/controls`), and only `ADMIN`/`SUPER_ADMIN` may modify control metadata (`PUT /api/grc/controls/{id}`).
2. **Protection Against Effectiveness Tampering:** Editing control policy metadata **never** mutates `effectiveness_status`.
3. **Custom Institution Adaptation:** When adapting RemediateHQ outside **PayBridge NG**, compliance leads define domain owners (`users.domain_specialty`) and register organization-specific controls without modifying backend core invariants.
