import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { publishPublicCvs } from "@/documents/cli";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    await publishPublicCvs();
    revalidatePath("/documents");
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 500 },
    );
  }
}
