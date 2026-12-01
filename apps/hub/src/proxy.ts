import { type NextRequest, NextResponse } from "next/server";

const ALLOWED_HOST = /^(localhost|127\.0\.0\.1)(:\d+)?$/;

/**
 * Local-only guard: refuses DNS rebinding (Host header) and cross-site
 * mutations (Origin and Sec-Fetch-Site headers).
 */
export function isLocalRequestAllowed(req: {
  method: string;
  host: string | null;
  origin: string | null;
  secFetchSite: string | null;
}): boolean {
  if (!req.host || !ALLOWED_HOST.test(req.host)) return false;
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS")
    return true;
  if (req.origin) {
    try {
      const originUrl = new URL(req.origin);
      if (originUrl.protocol !== "http:" || !ALLOWED_HOST.test(originUrl.host))
        return false;
    } catch {
      return false;
    }
  }
  const site = req.secFetchSite;
  return site === null || site === "same-origin" || site === "none";
}

export function proxy(request: NextRequest) {
  if (process.env.VERCEL || process.env.VERCEL_ENV) {
    return new NextResponse("Forbidden", { status: 403 });
  }
  const allowed = isLocalRequestAllowed({
    method: request.method,
    host: request.headers.get("host"),
    origin: request.headers.get("origin"),
    secFetchSite: request.headers.get("sec-fetch-site"),
  });
  if (!allowed) {
    return new NextResponse("Forbidden", { status: 403 });
  }
  const response = NextResponse.next();
  const isSandboxedSnapshot = /^\/api\/applications\/\d+\/snapshot$/.test(
    request.nextUrl.pathname,
  );
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set(
    "X-Frame-Options",
    isSandboxedSnapshot ? "SAMEORIGIN" : "DENY",
  );
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

export const config = {
  matcher: "/:path*",
};
