/**
 * Resolve FastAPI backend base URL from NEXT_PUBLIC_API_BASE_URL or NEXT_PUBLIC_API_URL.
 * - In production browsers (e.g. *.up.railway.app or custom domains), returns "" so all
 *   /api/* requests stay same-origin via Next.js rewrites and HttpOnly SameSite=Lax cookies
 *   stick reliably without cross-site cookie blocking.
 * - In local development, aligns localhost/127.0.0.1 so cookies stick cleanly.
 */
export function getApiBaseUrl(): string {
  const configured = (
    process.env.NEXT_PUBLIC_API_BASE_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    ""
  )
    .trim()
    .replace(/\/+$/, "");

  if (typeof window !== "undefined") {
    const activeHost = window.location.hostname;
    if (activeHost === "localhost" || activeHost === "127.0.0.1") {
      if (!configured) {
        return `http://${activeHost}:8000`;
      }
      try {
        const parsed = new URL(configured);
        if (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") {
          parsed.hostname = activeHost;
          return parsed.toString().replace(/\/+$/, "");
        }
      } catch {
        return `http://${activeHost}:8000`;
      }
    }

    // Production browser: route /api/* through Next.js same-origin rewrite proxy
    if (process.env.NODE_ENV === "production") {
      return "";
    }
  }

  if (configured) {
    return configured;
  }
  return process.env.NODE_ENV === "production" ? "" : "http://localhost:8000";
}
