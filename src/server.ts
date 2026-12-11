/**
 * The Worker. Cloudflare serves the prerendered files without calling it; it
 * answers the rest: "/" and unknown addresses.
 */
import handler from "@tanstack/react-start/server-entry";

import { pageCacheControl, securityHeaders } from "./lib/headers.ts";
import { negotiateLocale } from "./lib/i18n.ts";

async function respond(request: Request) {
  const url = new URL(request.url);
  if (url.pathname !== "/") return handler.fetch(request);
  const locale = negotiateLocale(request.headers.get("accept-language"));
  return new Response(null, {
    status: 307,
    headers: {
      Location: `/${locale}${url.search}`,
      Vary: "Accept-Language",
    },
  });
}

export default {
  async fetch(request: Request) {
    const response = await respond(request);
    const headers = new Headers(response.headers);
    for (const [name, value] of Object.entries(securityHeaders))
      headers.set(name, value);
    if (!headers.has("Cache-Control"))
      headers.set("Cache-Control", pageCacheControl);
    return new Response(response.body, {
      status: response.status,
      headers,
    });
  },
};
