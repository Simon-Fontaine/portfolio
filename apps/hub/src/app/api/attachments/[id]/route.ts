import {
  getSentAttachmentById,
  readStoredBinaryFile,
  sanitizeFilename,
} from "@portfolio/core";
import { NextResponse } from "next/server";
import { getHub } from "@/lib/db";

export const dynamic = "force-dynamic";

function guessMime(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".pdf")) return "application/pdf";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".eml")) return "message/rfc822";
  if (lower.endsWith(".txt") || lower.endsWith(".md"))
    return "text/plain; charset=utf-8";
  return "application/octet-stream";
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const attId = Number.parseInt(id, 10);
  if (!Number.isFinite(attId)) {
    return NextResponse.json(
      { error: "Invalid attachment id" },
      { status: 400 },
    );
  }

  const ctx = getHub();
  const att = getSentAttachmentById(ctx, attId);
  if (!att?.fileRelPath) {
    return NextResponse.json(
      { error: "Attachment file not available" },
      { status: 404 },
    );
  }

  try {
    const bytes = readStoredBinaryFile(ctx.dataDir, att.fileRelPath);
    const filename = sanitizeFilename(att.label);
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        "Content-Type": guessMime(filename),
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
