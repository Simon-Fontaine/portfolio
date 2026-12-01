import { existsSync } from "node:fs";
import {
  getDocumentById,
  readStoredBinaryFile,
  resolveSafeDataPath,
  sanitizeFilename,
} from "@portfolio/core";
import { NextResponse } from "next/server";
import { getHub } from "@/lib/db";
import { renderHubDocumentPdf } from "@/lib/document-render";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const docId = Number.parseInt(id, 10);
  if (!Number.isFinite(docId)) {
    return NextResponse.json({ error: "Invalid document id" }, { status: 400 });
  }

  const ctx = getHub();
  const doc = getDocumentById(ctx, docId);
  if (!doc) {
    return NextResponse.json({ error: "Document not found" }, { status: 404 });
  }

  // If a locked document already has an immutable stored PDF on disk, stream it verbatim.
  if (doc.pdfRelPath) {
    const abs = resolveSafeDataPath(ctx.dataDir, doc.pdfRelPath);
    if (existsSync(abs)) {
      const bytes = readStoredBinaryFile(ctx.dataDir, doc.pdfRelPath);
      const rawName = doc.title.endsWith(".pdf")
        ? doc.title
        : `${doc.title}.pdf`;
      const filename = sanitizeFilename(rawName);
      return new NextResponse(new Uint8Array(bytes), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `inline; filename="${filename}"`,
          "Cache-Control": "no-store",
        },
      });
    }
  }

  try {
    const rendered = await renderHubDocumentPdf({
      kind: doc.kind,
      lang: doc.lang,
      title: doc.title,
      contentJson: doc.contentJson,
      frozenProfileJson: doc.frozenProfileJson,
      sentAt: doc.sentAt,
    });
    const filename = sanitizeFilename(rendered.filename);
    return new NextResponse(new Uint8Array(rendered.pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 500 },
    );
  }
}
