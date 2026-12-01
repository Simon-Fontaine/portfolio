import {
  parseEmailFile,
  suggestApplicationsForEmail,
  UploadValidationError,
  validateUploadFile,
} from "@portfolio/core";
import { NextResponse } from "next/server";
import { getHub } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Missing email file" },
        { status: 400 },
      );
    }

    const { sanitizedFilename } = validateUploadFile({
      filename: file.name,
      mimeType: file.type,
      sizeBytes: file.size,
      mode: "email",
    });

    const buffer = Buffer.from(await file.arrayBuffer());
    const parsed = parseEmailFile(sanitizedFilename, buffer);
    const suggestions = suggestApplicationsForEmail(getHub(), parsed, 6);

    return NextResponse.json({
      ok: true,
      emailFilename: sanitizedFilename,
      emailMimeType: file.type || "message/rfc822",
      emailBase64: buffer.toString("base64"),
      parsed: {
        format: parsed.format,
        dateIso: parsed.dateIso,
        rawDate: parsed.rawDate,
        from: parsed.from,
        to: parsed.to,
        subject: parsed.subject,
        textBody: parsed.textBody,
        sanitizedHtmlBody: parsed.sanitizedHtmlBody,
        attachments: parsed.attachments.map((att, index) => ({
          index,
          filename: att.filename,
          mimeType: att.mimeType,
          sizeBytes: att.sizeBytes,
          sha256: att.sha256,
          suggestedKind: att.suggestedKind,
          base64: att.data.toString("base64"),
        })),
      },
      suggestions,
    });
  } catch (error) {
    const status =
      error instanceof UploadValidationError ? error.statusCode : 400;
    return NextResponse.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status },
    );
  }
}
