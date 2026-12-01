import {
  applyBackupImport,
  getMaxUploadBytes,
  UploadValidationError,
  validateUploadFile,
} from "@portfolio/core";
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { getHub } from "@/lib/db";

export const dynamic = "force-dynamic";

async function extractUploadBuffer(request: Request): Promise<Buffer> {
  const maxBytes = getMaxUploadBytes();
  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("multipart/form-data")) {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      throw new UploadValidationError("Missing backup file", 400);
    }
    validateUploadFile({
      filename: file.name,
      mimeType: file.type,
      sizeBytes: file.size,
      maxBytes,
      mode: "backup",
    });
    return Buffer.from(await file.arrayBuffer());
  }
  const buf = Buffer.from(await request.arrayBuffer());
  if (buf.length > maxBytes) {
    throw new UploadValidationError(
      `Backup payload exceeds maximum size of ${(maxBytes / (1024 * 1024)).toFixed(1)} MB.`,
      413,
    );
  }
  return buf;
}

export async function POST(request: Request) {
  try {
    const buffer = await extractUploadBuffer(request);
    const result = applyBackupImport(getHub(), buffer);
    revalidatePath("/");
    revalidatePath("/applications");
    revalidatePath("/companies");
    revalidatePath("/activities");
    revalidatePath("/documents");
    revalidatePath("/forem");
    revalidatePath("/settings");
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    const status =
      error instanceof UploadValidationError ? error.statusCode : 400;
    return NextResponse.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status },
    );
  }
}
