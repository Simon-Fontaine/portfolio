import {
  getSentAttachmentById,
  readStoredBinaryFile,
  sanitizeFilename,
} from "@portfolio/core";
import { NextResponse } from "next/server";
import { getHub } from "@/lib/db";

export const dynamic = "force-dynamic";

function resolveSafeAttachmentHeaders(filename: string): {
  mime: string;
  disposition: "inline" | "attachment";
} {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".pdf")) {
    return { mime: "application/pdf", disposition: "inline" };
  }
  if (lower.endsWith(".png")) {
    return { mime: "image/png", disposition: "inline" };
  }
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) {
    return { mime: "image/jpeg", disposition: "inline" };
  }
  if (lower.endsWith(".txt") || lower.endsWith(".md")) {
    return { mime: "text/plain; charset=utf-8", disposition: "inline" };
  }
  return { mime: "application/octet-stream", disposition: "attachment" };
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
    const { mime, disposition } = resolveSafeAttachmentHeaders(filename);
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        "Content-Type": mime,
        "Content-Disposition": `${disposition}; filename="${filename}"`,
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
