import {
  getEvidenceById,
  readStoredBinaryFile,
  sanitizeFilename,
} from "@portfolio/core";
import { NextResponse } from "next/server";
import { getHub } from "@/lib/db";

export const dynamic = "force-dynamic";

const SAFE_INLINE_MIMES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "text/plain",
]);

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const evId = Number.parseInt(id, 10);
  if (!Number.isFinite(evId)) {
    return NextResponse.json({ error: "Invalid evidence id" }, { status: 400 });
  }

  const ctx = getHub();
  const item = getEvidenceById(ctx, evId);
  if (!item) {
    return NextResponse.json({ error: "Evidence not found" }, { status: 404 });
  }

  try {
    const bytes = readStoredBinaryFile(ctx.dataDir, item.fileRelPath);
    const filename = sanitizeFilename(item.originalFilename);
    const baseMime = (item.mimeType || "application/octet-stream")
      .split(";")[0]
      .trim()
      .toLowerCase();
    const canInline = SAFE_INLINE_MIMES.has(baseMime);
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        "Content-Type": canInline ? baseMime : "application/octet-stream",
        "Content-Disposition": `${canInline ? "inline" : "attachment"}; filename="${filename}"`,
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 404 },
    );
  }
}
