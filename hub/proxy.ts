import { type NextRequest, NextResponse } from "next/server";

/**
 * The hub listens on 127.0.0.1 only. Refusing any other Host header also
 * stops a web page from reaching it through DNS rebinding.
 */
export function proxy(request: NextRequest) {
  const host = (request.headers.get("host") ?? "").replace(/:\d+$/, "");
  if (host !== "127.0.0.1" && host !== "localhost")
    return new NextResponse("Forbidden", { status: 403 });
  return NextResponse.next();
}
