import { NextRequest, NextResponse } from "next/server";

const PROTECTED_PREFIXES = [
  "/dashboard",
  "/controls",
  "/evidence",
  "/testing",
  "/findings",
  "/reports",
  "/audit-log",
  "/admin",
  "/super-admin",
  "/settings",
];

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const isProtected = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
  if (!isProtected) {
    return NextResponse.next();
  }

  const sessionCookie = request.cookies.get("rhq_session")?.value;
  if (!sessionCookie || !sessionCookie.trim()) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/controls/:path*",
    "/evidence/:path*",
    "/testing/:path*",
    "/findings/:path*",
    "/reports/:path*",
    "/audit-log/:path*",
    "/admin/:path*",
    "/super-admin/:path*",
    "/settings/:path*",
  ],
};
