/** Responses for downloads. A file is never interpreted as a page of the hub. */
export function fileResponse(
  bytes: Buffer | Uint8Array,
  {
    filename,
    mime,
    inline = false,
  }: { filename: string; mime: string; inline?: boolean },
) {
  const ascii = filename.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "");
  const headers: Record<string, string> = {
    "Content-Type": mime,
    "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store",
  };
  // Chrome does not show PDFs in a sandboxed document; everything else is sandboxed.
  if (mime !== "application/pdf")
    headers["Content-Security-Policy"] =
      "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox";
  return new Response(new Uint8Array(bytes), { headers });
}

export function errorResponse(error: unknown, status = 500) {
  return new Response(error instanceof Error ? error.message : String(error), {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
