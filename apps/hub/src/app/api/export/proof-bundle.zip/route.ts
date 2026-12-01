import {
  buildForemProofBundleZip,
  buildForemReport,
  defaultForemPeriod,
  toForemPdfData,
} from "@portfolio/core";
import { renderForemReportHtmlPdf } from "@portfolio/documents";
import { NextResponse } from "next/server";
import { getHub } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const ctx = getHub();
    const url = new URL(request.url);
    const fallback = defaultForemPeriod(ctx);
    const period = {
      from: url.searchParams.get("from")?.trim() || fallback.from,
      to: url.searchParams.get("to")?.trim() || fallback.to,
    };
    const report = buildForemReport(ctx, period);
    const pdf = await renderForemReportHtmlPdf(toForemPdfData(report, true));
    const zip = buildForemProofBundleZip(ctx, report, pdf);
    const filename = `Dossier_preuves_Forem_${report.period.from}_au_${report.period.to}.zip`;
    return new NextResponse(new Uint8Array(zip), {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${filename}"`,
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
