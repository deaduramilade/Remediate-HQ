/**
 * Resolve FastAPI backend base URL with loopback hostname alignment so
 * HttpOnly SameSite=Lax cookies stick cleanly whether accessed via localhost or 127.0.0.1.
 */
export function getApiBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_API_BASE_URL?.trim().replace(/\/+$/, "");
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
  }
  return configured || "http://localhost:8000";
}

