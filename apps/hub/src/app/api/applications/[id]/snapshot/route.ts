import {
  getApplicationDetail,
  readStoredBinaryFile,
  sanitizeUntrustedHtml,
  saveOfferHtmlSnapshot,
} from "@portfolio/core";
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { getHub } from "@/lib/db";

export const dynamic = "force-dynamic";

const SNAPSHOT_CSP =
  "default-src 'none'; img-src data:; style-src 'unsafe-inline'; frame-ancestors 'self'";
const MAX_SNAPSHOT_BYTES = 2 * 1024 * 1024;

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const appId = Number.parseInt(id, 10);
  if (!Number.isFinite(appId)) {
    return NextResponse.json(
      { error: "Invalid application id" },
      { status: 400 },
    );
  }
  const ctx = getHub();
  if (!getApplicationDetail(ctx, appId)) {
    return NextResponse.json(
      { error: "Application not found" },
      { status: 404 },
    );
  }

  try {
    const raw = Buffer.from(await request.arrayBuffer());
    if (raw.length > MAX_SNAPSHOT_BYTES) {
      return NextResponse.json(
        { error: "HTML snapshot exceeds maximum size (2 MB)." },
        { status: 413 },
      );
    }
    const contentType = request.headers.get("content-type") ?? "";
    let html: string;
    if (contentType.includes("application/json")) {
      const parsed = JSON.parse(raw.toString("utf8")) as { html?: unknown };
      if (typeof parsed.html !== "string") {
        return NextResponse.json(
          { error: "Missing html field" },
          { status: 400 },
        );
      }
      html = parsed.html;
    } else {
      html = raw.toString("utf8");
    }

    const res = saveOfferHtmlSnapshot(ctx, appId, html);
    revalidatePath(`/applications/${appId}`);
    return NextResponse.json({ ok: true, stored: res.stored });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 400 },
    );
  }
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const appId = Number.parseInt(id, 10);
  if (!Number.isFinite(appId)) {
    return NextResponse.json(
      { error: "Invalid application id" },
      { status: 400 },
    );
  }

  const ctx = getHub();
  const detail = getApplicationDetail(ctx, appId);
  if (!detail?.offerSnapshotHtmlPath) {
    return NextResponse.json(
      { error: "Offer HTML snapshot not found" },
      { status: 404 },
    );
  }

  try {
    const raw = readStoredBinaryFile(
      ctx.dataDir,
      detail.offerSnapshotHtmlPath,
    ).toString("utf8");
    // Re-sanitize on read as defense in depth.
    const safeHtml = sanitizeUntrustedHtml(raw);
    return new NextResponse(safeHtml, {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Disposition": "inline",
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "SAMEORIGIN",
        "Content-Security-Policy": SNAPSHOT_CSP,
        "Referrer-Policy": "no-referrer",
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
