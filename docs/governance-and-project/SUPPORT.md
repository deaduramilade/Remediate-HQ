# Support & Troubleshooting Guide — RemediateHQ

> **Category:** Governance & Project · **Repository:** `https://github.com/deaduramilade/Remediate-HQ`

## 1. Support Scope & Boundaries

**RemediateHQ** is maintained by **GRC208 Capstone Group 2** for academic demonstration, evaluation with the synthetic **PayBridge NG** dataset, and pre-production compliance assurance engineering. Public support covers bug reports, local setup assistance, and capstone rubric alignment. It does **not** include commercial SLAs, legal advice, regulatory certification, or recovery of lost external credentials.

---

## 2. How to Report a Bug or Setup Issue

When opening a non-sensitive GitHub Issue on `deaduramilade/Remediate-HQ` (or messaging Group 2 channels):
- Include your OS, Python version (`3.12+`), Node.js version (`20+`), commit hash (`git rev-parse --short HEAD`), affected route (`/api/grc/...` or frontend page), and reproducible steps using synthetic PayBridge NG roles (`adaeze.okafor@paybridge.ng`, `tunde.bakare@paybridge.ng`, `dolapo.johnson@paybridge.ng`, `samuel.okunribido@paybridge.ng`).
- **Never attach** `.env` files, real API keys, PostgreSQL passwords, raw `rhq_session` cookies, or private evidence files in issues.

For suspected security vulnerabilities (authentication bypass, SoD failure, XSS, or secret exposure), follow [SECURITY.md](../security-and-compliance/SECURITY.md) privately.
