import { type NextRequest, NextResponse } from "next/server";

const ALLOWED_HOST = /^(localhost|127\.0\.0\.1)(:\d+)?$/;

/**
 * The hub listens on 127.0.0.1 only. This also stops other sites in the same
 * browser from reaching it: DNS rebinding (wrong Host) and cross-site writes
 * (Origin / Sec-Fetch-Site).
 */
export function isLocalRequestAllowed(req: {
  method: string;
  host: string | null;
  origin: string | null;
  secFetchSite: string | null;
}): boolean {
  if (!req.host || !ALLOWED_HOST.test(req.host)) return false;
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return true;
  if (req.origin) {
    try {
      const origin = new URL(req.origin);
      if (origin.protocol !== "http:" || !ALLOWED_HOST.test(origin.host))
        return false;
    } catch {
      return false;
    }
  }
  return (
    req.secFetchSite === null ||
    req.secFetchSite === "same-origin" ||
    req.secFetchSite === "none"
  );
}

export function proxy(request: NextRequest) {
  const allowed = isLocalRequestAllowed({
    method: request.method,
    host: request.headers.get("host"),
    origin: request.headers.get("origin"),
    secFetchSite: request.headers.get("sec-fetch-site"),
  });
  if (!allowed) return new NextResponse("Forbidden", { status: 403 });
  const response = NextResponse.next();
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

export const config = { matcher: "/:path*" };
