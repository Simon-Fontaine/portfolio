import { type AttachmentKind, confirmEmailImport } from "@portfolio/core";
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { getHub } from "@/lib/db";

export const dynamic = "force-dynamic";

interface ConfirmEmailPayload {
  applicationId: number;
  emailFilename: string;
  emailMimeType: string;
  emailBase64: string;
  attachEmailAsEvidence: boolean;
  emailSubject: string | null;
  emailDate: string | null;
  emailFrom: string | null;
  attachmentsToPromote: {
    filename: string;
    kind: AttachmentKind;
    base64: string;
  }[];
  populateLetterBody?: string | null;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as ConfirmEmailPayload;
    if (!Number.isFinite(body.applicationId)) {
      return NextResponse.json(
        { error: "applicationId is required" },
        { status: 400 },
      );
    }

    const result = confirmEmailImport(getHub(), {
      applicationId: body.applicationId,
      emailFilename: body.emailFilename || "email.eml",
      emailMimeType: body.emailMimeType || "message/rfc822",
      emailBuffer: Buffer.from(body.emailBase64 || "", "base64"),
      attachEmailAsEvidence: Boolean(body.attachEmailAsEvidence),
      emailSubject: body.emailSubject ?? null,
      emailDate: body.emailDate ?? null,
      emailFrom: body.emailFrom ?? null,
      attachmentsToPromote: (body.attachmentsToPromote ?? []).map((att) => ({
        filename: att.filename,
        kind: att.kind,
        buffer: Buffer.from(att.base64, "base64"),
      })),
      populateLetterBody: body.populateLetterBody ?? null,
    });

    revalidatePath("/");
    revalidatePath("/applications");
    revalidatePath(`/applications/${body.applicationId}`);
    revalidatePath("/documents");
    revalidatePath("/forem");

    return NextResponse.json({ ok: true, result });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 400 },
    );
  }
}
