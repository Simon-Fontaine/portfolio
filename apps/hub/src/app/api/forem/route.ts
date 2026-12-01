import { renderForemReportHtmlPdf } from "@/documents";
import { errorResponse, fileResponse } from "@/lib/download";
import { getHub } from "@/lib/hub";
import {
  buildForemReport,
  buildForemXlsx,
  defaultPeriod,
  foremFileName,
  parseDateInput,
} from "@/server";

export const dynamic = "force-dynamic";

/** `?format=pdf|xlsx&from=YYYY-MM-DD&to=YYYY-MM-DD` */
export async function GET(request: Request) {
  try {
    const ctx = getHub();
    const url = new URL(request.url);
    const fallback = defaultPeriod(ctx);
    const day = (key: string, fallbackValue: string) => {
      const parsed = parseDateInput(url.searchParams.get(key) ?? "");
      return parsed && /^\d{4}-\d{2}-\d{2}$/.test(parsed)
        ? parsed
        : fallbackValue;
    };
    const period = {
      from: day("from", fallback.from),
      to: day("to", fallback.to),
    };
    const report = buildForemReport(ctx, period);
    if (url.searchParams.get("format") === "xlsx")
      return fileResponse(buildForemXlsx(report), {
        filename: foremFileName(period, "xlsx"),
        mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
    const pdf = await renderForemReportHtmlPdf(report);
    return fileResponse(pdf, {
      filename: foremFileName(period, "pdf"),
      mime: "application/pdf",
    });
  } catch (error) {
    return errorResponse(error);
  }
}
