import {
  buildForemReport,
  defaultForemPeriod,
  toForemPdfData,
} from "@portfolio/core";
import { renderForemReportHtmlPdf } from "@portfolio/documents";
import { NextResponse } from "next/server";
import { getHub } from "@/lib/db";

export const dynamic = "force-dynamic";

function resolvePeriod(url: URL, ctx: ReturnType<typeof getHub>) {
  const fallback = defaultForemPeriod(ctx);
  const from = url.searchParams.get("from")?.trim() || fallback.from;
  const to = url.searchParams.get("to")?.trim() || fallback.to;
  return { from, to };
}

export async function GET(request: Request) {
  try {
    const ctx = getHub();
    const period = resolvePeriod(new URL(request.url), ctx);
    const report = buildForemReport(ctx, period);
    const pdf = await renderForemReportHtmlPdf(toForemPdfData(report, true));
    const filename = `Releve_demarches_${report.period.from}_au_${report.period.to}.pdf`;
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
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
