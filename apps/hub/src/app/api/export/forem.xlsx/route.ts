import {
  buildForemReport,
  buildForemXlsx,
  defaultForemPeriod,
} from "@portfolio/core";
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
    const xlsx = buildForemXlsx(report);
    const filename = `Suivi_candidatures_${report.period.from}_au_${report.period.to}.xlsx`;
    return new NextResponse(new Uint8Array(xlsx), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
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
