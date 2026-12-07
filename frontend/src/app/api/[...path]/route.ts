import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function resolveBackendOrigin(): string | null {
  const raw = (
    process.env.API_PROXY_TARGET ||
    process.env.NEXT_PUBLIC_API_BASE_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    ""
  )
    .trim()
    .replace(/\/+$/, "");

  if (!raw) {
    return null;
  }

  // If a Railway hostname was pasted without https://, normalize it cleanly
  if (!/^https?:\/\//i.test(raw)) {
    return `https://${raw}`;
  }
  return raw;
}

const ALLOWED_API_PREFIXES = new Set(["auth", "grc", "health"]);

function validateProxySegments(rawSegments: string[] | undefined): string[] | null {
  const segments = rawSegments ?? [];
  if (segments.length === 0 || !ALLOWED_API_PREFIXES.has(segments[0])) {
    return null;
  }
  for (const seg of segments) {
    let decoded = seg;
    try {
      decoded = decodeURIComponent(seg);
    } catch {
      return null;
    }
    if (
      !seg ||
      seg === "." ||
      seg === ".." ||
      decoded.includes("..") ||
      decoded.includes("/") ||
      decoded.includes("\\") ||
      decoded.includes("@") ||
      /[\x00-\x1f\x7f]/.test(decoded)
    ) {
      return null;
    }
  }
  return segments;
}

async function proxyToBackend(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
): Promise<NextResponse> {
  try {
  const backendOrigin = resolveBackendOrigin();
  if (!backendOrigin) {
    return NextResponse.json(
      {
        detail:
          "Backend API proxy target is not configured. Set NEXT_PUBLIC_API_BASE_URL on the frontend service.",
      },
      { status: 503 }
    );
  }

  const { path } = await context.params;
  const safeSegments = validateProxySegments(path);
  if (!safeSegments) {
    return NextResponse.json(
      { detail: "Blocked: invalid or disallowed API proxy path." },
      { status: 400 }
    );
  }
  const joinedPath = safeSegments.map((s) => encodeURIComponent(s)).join("/");
  const search = request.nextUrl.search || "";
  const targetUrl = `${backendOrigin}/api/${joinedPath}${search}`;

  const forwardHeaders = new Headers();
  const headersToForward = [
    "accept",
    "authorization",
    "content-type",
    "cookie",
    "user-agent",
    "cf-connecting-ip",
    "x-forwarded-for",
    "x-real-ip",
    "origin",
    "referer",
  ];
  for (const name of headersToForward) {
    const val = request.headers.get(name);
    if (val) {
      forwardHeaders.set(name, val);
    }
  }

  const method = request.method.toUpperCase();
  const hasBody = method !== "GET" && method !== "HEAD";
  const body = hasBody ? await request.arrayBuffer() : undefined;

  let upstream: Response;
  try {
    upstream = await fetch(targetUrl, {
      method,
      headers: forwardHeaders,
      body: body && body.byteLength > 0 ? body : undefined,
      redirect: "manual",
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Upstream connection error";
    return NextResponse.json(
      { detail: `Unable to reach backend authentication service: ${msg}` },
      { status: 502 }
    );
  }

  const responseHeaders = new Headers();
  const passthroughHeaders = [
    "content-type",
    "content-disposition",
    "cache-control",
    "x-content-type-options",
    "x-rhq-session-state",
  ];
  for (const name of passthroughHeaders) {
    const val = upstream.headers.get(name);
    if (val) {
      responseHeaders.set(name, val);
    }
  }
  if (!responseHeaders.has("x-content-type-options")) {
    responseHeaders.set("x-content-type-options", "nosniff");
  }

  // Forward all Set-Cookie headers cleanly so HttpOnly SameSite=Lax cookies stick on the frontend domain
  const setCookies =
    typeof upstream.headers.getSetCookie === "function"
      ? upstream.headers.getSetCookie()
      : [];
  if (setCookies.length > 0) {
    for (const cookie of setCookies) {
      responseHeaders.append("set-cookie", cookie);
    }
  } else {
    const singleCookie = upstream.headers.get("set-cookie");
    if (singleCookie) {
      responseHeaders.append("set-cookie", singleCookie);
    }
  }

  const responseBody = await upstream.arrayBuffer();
  return new NextResponse(responseBody, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: responseHeaders,
  });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Proxy transport error";
    return NextResponse.json(
      { detail: `API proxy error: ${msg}` },
      { status: 502 }
    );
  }
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return proxyToBackend(request, context);
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return proxyToBackend(request, context);
}

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return proxyToBackend(request, context);
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return proxyToBackend(request, context);
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return proxyToBackend(request, context);
}

export async function OPTIONS(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return proxyToBackend(request, context);
}
