import { previewBackupImport } from "@portfolio/core";
import { NextResponse } from "next/server";
import { getHub } from "@/lib/db";

export const dynamic = "force-dynamic";

async function extractUploadBuffer(request: Request): Promise<Buffer> {
  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("multipart/form-data")) {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      throw new Error("Missing backup file");
    }
    return Buffer.from(await file.arrayBuffer());
  }
  return Buffer.from(await request.arrayBuffer());
}

export async function POST(request: Request) {
  try {
    const buffer = await extractUploadBuffer(request);
    const preview = previewBackupImport(getHub(), buffer);
    return NextResponse.json({ ok: true, preview });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 400 },
    );
  }
}
