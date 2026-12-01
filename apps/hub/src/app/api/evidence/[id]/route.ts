import {
  getEvidenceById,
  readStoredBinaryFile,
  sanitizeFilename,
} from "@portfolio/core";
import { NextResponse } from "next/server";
import { getHub } from "@/lib/db";

export const dynamic = "force-dynamic";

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
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        "Content-Type": item.mimeType || "application/octet-stream",
        "Content-Disposition": `inline; filename="${filename}"`,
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
