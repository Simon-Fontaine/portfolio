import { addEvidence } from "@portfolio/core";
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { getHub } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Missing file field" },
        { status: 400 },
      );
    }
    const applicationIdRaw = form.get("applicationId");
    const activityIdRaw = form.get("activityId");
    const labelRaw = form.get("label");

    const applicationId =
      typeof applicationIdRaw === "string" && applicationIdRaw.trim()
        ? Number.parseInt(applicationIdRaw, 10)
        : null;
    const activityId =
      typeof activityIdRaw === "string" && activityIdRaw.trim()
        ? Number.parseInt(activityIdRaw, 10)
        : null;
    const label =
      typeof labelRaw === "string" && labelRaw.trim()
        ? labelRaw.trim()
        : file.name;

    const buffer = Buffer.from(await file.arrayBuffer());
    const created = addEvidence(
      getHub(),
      {
        applicationId: Number.isFinite(applicationId) ? applicationId : null,
        activityId: Number.isFinite(activityId) ? activityId : null,
        label,
        originalFilename: file.name,
        mimeType: file.type || "application/octet-stream",
      },
      buffer,
    );

    if (applicationId) revalidatePath(`/applications/${applicationId}`);
    revalidatePath("/activities");
    revalidatePath("/forem");

    return NextResponse.json({ ok: true, evidence: created });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 400 },
    );
  }
}
