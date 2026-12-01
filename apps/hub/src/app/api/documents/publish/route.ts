import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { cvFileName, locales } from "@portfolio/content";
import {
  computePublicCvInputHash,
  PUBLIC_CV_DIR,
  renderCv,
  resolvePublicCvSourceDate,
} from "@portfolio/documents";
import { loadVariants } from "@portfolio/documents/engine/variant";
import { sha256, writeCvStamp } from "@portfolio/documents/pdf/stamp";
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const variants = loadVariants();
    const published = variants.find((v) => v.publish);
    if (!published) {
      return NextResponse.json(
        { error: "No variant marked `publish: true` found" },
        { status: 400 },
      );
    }

    const inputHash = computePublicCvInputHash();
    const sourceDate = resolvePublicCvSourceDate(inputHash);
    mkdirSync(PUBLIC_CV_DIR, { recursive: true });

    const files: Record<string, string> = {};
    for (const locale of locales) {
      // Strictly NO phone number (`details: undefined`) on published public CVs.
      const pdf = await renderCv(published, locale, undefined, { sourceDate });
      const name = cvFileName(locale);
      writeFileSync(path.join(PUBLIC_CV_DIR, name), pdf);
      files[name] = sha256(pdf);
    }

    writeCvStamp({
      inputHash,
      sourceDate: sourceDate.toISOString(),
      files,
    });

    revalidatePath("/documents");
    return NextResponse.json({
      ok: true,
      inputHash,
      sourceDate: sourceDate.toISOString(),
      files,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 500 },
    );
  }
}
