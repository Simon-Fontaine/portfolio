/**
 * Sent with every response: static files get them from `_headers`
 * (scripts/static-rules.ts), the Worker's own responses from src/server.ts.
 */
export const securityHeaders = {
  // Inline scripts: the theme bootstrap and TanStack Start's hydration data.
  // Nothing is loaded from another origin.
  "Content-Security-Policy": [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; "),
  "Permissions-Policy":
    "camera=(), microphone=(), geolocation=(), payment=(), browsing-topics=()",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
};

/** `no-transform` keeps Cloudflare from rewriting the e-mail links in pages. */
export const pageCacheControl =
  "public, max-age=0, must-revalidate, no-transform";
