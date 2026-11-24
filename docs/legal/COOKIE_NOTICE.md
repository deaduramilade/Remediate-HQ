# RemediateHQ Cookie & Browser Storage Notice

**Effective:** 2026-11-24  
**Version:** 1.1  
**Repository:** `deaduramilade/Remediate-HQ`  
**Status:** GRC208 Capstone (Group 2) Assurance Baseline — Synthetic Evaluation (`PayBridge NG`)

---

## 1. Purpose & Scope

This Cookie Notice (available in-app at `/cookies`) explains how **RemediateHQ** — the Control Evidence and Compliance Assurance Platform built for **GRC208 Capstone (Group 2)** using the fictitious Nigerian FinTech dataset (**PayBridge NG**) — uses strictly necessary HTTP cookies, security tokens, and lightweight interface state.

RemediateHQ does **not** deploy advertising trackers, behavioral profiling pixels, third-party analytics SDKs, or cross-site marketing cookies.

---

## 2. Strictly Necessary Authentication & Edge-Security Cookies

| Cookie / Mechanism | Purpose | Security Attributes | Lifetime & Expiration Rule |
| :--- | :--- | :--- | :--- |
| **`rhq_session`** *(configurable via `SESSION_COOKIE_NAME`)* | Identifies an authenticated RemediateHQ session (`CONTROL_OWNER`, `EVIDENCE_REVIEWER`, `READ_ONLY_AUDITOR`, `ADMIN`, or `SUPER_ADMIN`) on `/api/*` requests and enforces role-based access control and Segregation of Duties (SoD). | `HttpOnly`, `SameSite=Lax`, Path `/`, `Secure` in staging/production (`ENVIRONMENT != "development"`). Never readable by client-side JavaScript. | **Turnstile Lock + Strict Non-Sliding Cap:**<br>• **Standard Users:** **20m** Turnstile lock (`423` until resumed), max **24 hours** (`created_at + 24h`)<br>• **Admins & Super-Admins:** **30m** Turnstile lock (`423` until resumed), strict **12 hours** (`created_at + 12h`) |
| **`rhq_oauth_state`** | Stores cryptographic anti-CSRF state during Google Cloud OAuth 2.0 or Microsoft Entra ID OAuth 2.0 (PKCE `S256`) sign-in/sign-up handshakes. | `HttpOnly`, `SameSite=Lax`, `Secure` in non-dev. Cleared immediately upon `/api/auth/oauth/{provider}/callback` completion. | Short-lived handshake TTL (**10 minutes** max). |

---

## 3. Edge & Identity Provider Cookies

- **Cloudflare Bot Defense & Turnstile:** When Cloudflare Proxy, WAF, and Turnstile (`NEXT_PUBLIC_CLOUDFLARE_TURNSTILE_SITE_KEY`) are enabled in staging or production, Cloudflare may set strictly necessary anti-bot challenge cookies (e.g., `__cf_bm` / `cf_clearance`) on `/login` and on locked session resume checks (`POST /api/auth/session/resume`) before allowing Email OTP, OAuth redirects, or resumed portal access.
- **External Identity Providers (Google / Microsoft Entra ID):** Selecting **Continue with Google** or **Continue with Microsoft** redirects users to those providers' consent screens, which are governed by Google's and Microsoft's respective cookie and privacy policies.

---

## 4. UI Theme, Audio Preferences & Admin Banner Browser Storage

RemediateHQ defaults to the **Dark Command-Center** workspace theme and provides optional strictly local interface preferences:
- **`rhq-theme-mode` (`localStorage`):** Saves Dark Command-Center vs. Light Enterprise display mode.
- **`rhq-sound-enabled` (`localStorage`):** Mirrors the user's Web Audio cue setting (mute or play local sign-in/up/out chimes). All audio is synthesized locally via browser Web Audio with zero external audio fetches.
- **`rhq-seen-admin-banner-events` (`sessionStorage`):** Used strictly for signed-in `ADMIN` and `SUPER_ADMIN` users in-tab to avoid repeating already-seen corner login/logout presence banners.

None of these entries contain user credentials, OTP codes, evidence artifacts, or sensitive audit logs.

---

## 5. Session Revocation, Clearing Cookies & Non-Certification Notice

- Clicking **Sign Out** triggers `POST /api/auth/logout`, immediately marking the server-side `user_sessions` record revoked (`revoked_at`) and clearing `rhq_session` (`Max-Age=0`).
- Every authenticated user can inspect and terminate their own login sessions anytime under `/settings` (`DELETE /api/auth/sessions/{session_id}`).
- Super-Admins may also execute a **Session Kill-Switch** (`DELETE /api/grc/super-admin/sessions/{session_id}`), or promote a user role (`PATCH /api/grc/super-admin/users/{user_id}/role`), which immediately invalidates prior 24-hour sessions and forces re-authentication under the 12-hour privileged retention rule.
- **Capstone Assurance Notice:** RemediateHQ uses fictitious PayBridge NG evaluation records for compliance assurance education and NIST CSF 2.0 control testing. If adapted for live enterprise use under the Nigeria Data Protection Act (NDPA 2023) or other jurisdictions, operators must publish production domain cookie tables and obtain valid consent for any optional non-essential cookies added later.
