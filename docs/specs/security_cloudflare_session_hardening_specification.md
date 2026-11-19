# Security, Cloudflare & Session Hardening Specification

## 1. Cloudflare Edge & Bot Defense
1. **Reverse Proxy & WAF:** All production traffic (`app.paybridge-grc.ng` and `api.paybridge-grc.ng`) routes through Cloudflare proxy with OWASP Managed Rules enabled.
2. **Cloudflare Turnstile:**
   * Frontend embeds `@marsidev/react-turnstile` on `/login` (both Email OTP request and OAuth triggers).
   * Backend verifies `cf-turnstile-response` against `https://challenges.cloudflare.com/turnstile/v0/siteverify` before issuing any OTP or OAuth state cookie.
3. **Rate Limiting:**
   * `/api/auth/otp/request`: Max 5 requests per 15 minutes per IP and per target email address.
   * `/api/auth/otp/verify`: Max 5 verification attempts per OTP token; lock token after 3 failed guesses.

---

## 2. Passwordless Email OTP & Google / Microsoft SSO
* **Email OTP Flow:**
  * Generate 6-digit numeric OTP using `crypto.randomInt(100000, 999999)`.
  * Store `SHA-256(otp + server_pepper)` in `otp_tokens` with `expires_at = NOW() + INTERVAL '10 minutes'`.
  * Dispatch transactional email immediately; invalidate token upon first successful verification.
* **Google & Microsoft OAuth 2.0 / OIDC:**
  * Configure Google Cloud OAuth Client and Microsoft Entra ID App Registration using Authorization Code Flow with PKCE.
  * On first sign-in, auto-provision user with default `CONTROL_OWNER` role (elevations to `ADMIN` or `SUPER_ADMIN` require explicit Super-Admin approval).

---

## 3. Strict Role-Based Session Retention Policy
Sessions use server-side persistence (`user_sessions` table) paired with **`HttpOnly`, `Secure`, `SameSite=Lax`** cookies. **Do not** use sliding expiration windows.

* **Consumer / Standard User Roles (`CONTROL_OWNER`, `EVIDENCE_REVIEWER`, `READ_ONLY_AUDITOR`):**
  * `expires_at = created_at + 24 hours`
  * Middleware checks `NOW() > session.expires_at` on every request; returns `401 Session Expired` at hour 24.
* **Admin & Super-Admin Roles (`ADMIN`, `SUPER_ADMIN`):**
  * `expires_at = created_at + 12 hours`
  * Strictly terminates at hour 12. If a standard user is promoted to `ADMIN` or `SUPER_ADMIN`, all existing 24-hour sessions for that `user_id` are immediately revoked so they must re-authenticate under the 12-hour policy.

---

## 4. Application-Level Security Controls (GRC208 Defense Requirements)
* **Server-Side Segregation of Duties (SoD):**
  * Evidence Approval/Rejection: `if (session.user.id === evidence.owner_id) return 403`.
  * Control Testing: `if (session.user.id === control.owner_id) return 403`.
  * Finding Closure/Reopen: `if (session.user.id === finding.owner_id) return 403`.
* **Protected Evidence Attachments:**
  * Files are uploaded to a private bucket under non-guessable UUID paths (`evidence/{evidence_id}/{uuid}.pdf`).
  * Validate allowed MIME types (`application/pdf`, `image/png`, `image/jpeg`, `text/csv`, `.docx`, `.xlsx`) and max file size (`10 MB`).
  * Download endpoint verifies that the user is an `ADMIN`, `SUPER_ADMIN`, `EVIDENCE_REVIEWER`, `READ_ONLY_AUDITOR`, or the assigned `owner_id` of that control—otherwise returns `403 Forbidden` and logs `ATTACHMENT_ACCESS_DENIED` in `audit_logs`.
* **XSS & External Link Sanitization:**
  * User-submitted external evidence URLs must pass strict `https://` protocol validation (blocking `javascript:` or `data:` URIs) and render with `rel="noopener noreferrer"`.