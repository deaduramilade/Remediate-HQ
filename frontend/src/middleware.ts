import { NextRequest, NextResponse } from "next/server";

const PROTECTED_PREFIXES = [
  "/dashboard",
  "/cases",
  "/controls",
  "/evidence",
  "/testing",
  "/findings",
  "/reports",
  "/audit-log",
  "/messages",
  "/dsar",
  "/admin",
  "/super-admin",
  "/settings",
];

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Force HTTPS redirect in production when accessed over plain HTTP
  const proto = request.headers.get("x-forwarded-proto");
  const host = request.headers.get("host") || "";
  if (
    proto === "http" &&
    host &&
    !host.startsWith("localhost") &&
    !host.startsWith("127.0.0.1")
  ) {
    const httpsUrl = new URL(request.url);
    httpsUrl.protocol = "https:";
    return NextResponse.redirect(httpsUrl, 308);
  }

  const isProtected = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
  if (!isProtected) {
    const res = NextResponse.next();
    if (proto === "https") {
      res.headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    }
    return res;
  }

  const sessionCookie = request.cookies.get("rhq_session")?.value;
  if (!sessionCookie || !sessionCookie.trim()) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    const redirectRes = NextResponse.redirect(loginUrl);
    redirectRes.headers.set("Cache-Control", "no-store, no-cache, must-revalidate");
    return redirectRes;
  }

  const res = NextResponse.next();
  if (proto === "https") {
    res.headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  return res;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|brand/).*)",
  ],
};
