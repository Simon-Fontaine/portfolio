/**
 * Legacy tracker PDF export shim: delegates to `@portfolio/documents`'s
 * Tailwind CSS `@media print` Forem report renderer until `tracker/` is removed in Step 7.
 */
import { renderForemReportHtmlPdf } from "@portfolio/documents";
import { formatDate } from "../dates";
import { periodLabel, type Report, UNCERTAIN_NOTE } from "../report";

const LONG_WORD = /\S{25,}/;
const WIDTH = 24;

export function splitLongLine(text: string): string[] {
  if (!LONG_WORD.test(text)) return [text];
  const pieces = text
    .split(/(?<=[\s/?&=])/)
    .flatMap((piece) => piece.match(new RegExp(`.{1,${WIDTH}}`, "gs")) ?? []);
  const lines = [""];
  for (const piece of pieces) {
    const last = lines.length - 1;
    if (lines[last] && (lines[last] + piece).trimEnd().length > WIDTH)
      lines.push(piece);
    else lines[last] += piece;
  }
  return lines.map((line) => line.trimEnd());
}

export const renderReportPdf = (report: Report) =>
  renderForemReportHtmlPdf({
    owner: report.owner,
    periodText: periodLabel(report.period),
    generatedFormatted: formatDate(report.generated),
    summary: report.summary,
    applications: report.applications.map((r) => ({
      number: r.number,
      date: r.date,
      dateFormatted: formatDate(r.date),
      company: r.company,
      location: r.location,
      contact: r.contact,
      position: r.position,
      kind: r.kind,
      channel: r.channel,
      reference: r.reference,
      acknowledgedFormatted: formatDate(r.acknowledged) || undefined,
      respondedFormatted: formatDate(r.responded) || undefined,
      status: r.status,
      timeline: r.timeline,
    })),
    activities: report.activities.map((r) => ({
      dateFormatted: formatDate(r.date),
      kind: r.kind,
      organisation: r.organisation,
      title: r.title,
      detail: r.detail,
      outcome: r.outcome,
    })),
    uncertainNote: report.hasUncertainDates ? UNCERTAIN_NOTE : undefined,
  });
