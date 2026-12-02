import { short } from "~/lib/dates";
import { buildReport, defaultPeriod } from "~/lib/forem";
import { contentDisposition, reportFileName } from "~/lib/names";
import { printPdf } from "~/lib/pdf";
import { readProfile } from "~/lib/profile";
import { readStore } from "~/lib/store";
import { xlsx } from "~/lib/xlsx";

/** The Forem report as PDF (printed by Chrome) or Excel. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const store = readStore();
  const period = defaultPeriod(store);
  const from = url.searchParams.get("from") || period.from;
  const to = url.searchParams.get("to") || period.to;
  const format = url.searchParams.get("format") === "xlsx" ? "xlsx" : "pdf";
  const report = buildReport(store, readProfile(), from, to);

  if (format === "xlsx") {
    const data = xlsx([
      {
        name: "Candidatures",
        columns: [
          { title: "N°", width: 5 },
          { title: "Date", width: 11 },
          { title: "Entreprise", width: 24 },
          { title: "Lieu", width: 16 },
          { title: "Contact", width: 20 },
          { title: "Poste", width: 28 },
          { title: "Référence", width: 16 },
          { title: "Type", width: 20 },
          { title: "Canal", width: 18 },
          { title: "Envoyé", width: 26 },
          { title: "Statut", width: 16 },
          { title: "Suivi", width: 70 },
          { title: "Lien de l'offre", width: 30 },
        ],
        rows: report.rows.map((r) => [
          String(r.n),
          r.date,
          r.company,
          r.location,
          r.contact,
          r.position,
          r.reference,
          r.kind,
          r.channel,
          r.sent,
          r.status,
          r.events.map((e) => `${e.date} : ${e.text}`).join("\n"),
          r.offerUrl,
        ]),
      },
      {
        name: "Démarches",
        columns: [
          { title: "Date", width: 11 },
          { title: "Type", width: 22 },
          { title: "Organisme", width: 26 },
          { title: "Démarche", width: 38 },
          { title: "Détail", width: 60 },
          { title: "Suite, résultat", width: 34 },
        ],
        rows: report.activities.map((a) => [
          a.date,
          a.kind,
          a.organisation,
          a.title,
          a.detail,
          a.outcome,
        ]),
      },
      {
        name: "Résumé",
        columns: [
          {
            title: `${report.name} · du ${short(from)} au ${short(to)}`,
            width: 110,
          },
        ],
        rows: [[report.subtitle], ...report.summary.map((s) => [s])].filter(
          (r) => r[0],
        ),
      },
    ]);
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": contentDisposition(
          "attachment",
          reportFileName(report.name, from, to, "xlsx"),
        ),
        "Cache-Control": "no-store",
      },
    });
  }

  try {
    const html = (t: string) =>
      t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const footer = `<div style="width:100%;padding:0 12mm;display:flex;justify-content:space-between;font-family:Arial,sans-serif;font-size:7px;color:#666"><span>${html(report.name)} · période du ${short(from)} au ${short(to)} · établi le ${short(report.madeOn)}</span><span>Page <span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`;
    const pdf = await printPdf(
      `${url.origin}/print/forem?from=${from}&to=${to}`,
      { lang: "fr", footer },
    );
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": contentDisposition(
          "attachment",
          reportFileName(report.name, from, to, "pdf"),
        ),
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return new Response((error as Error).message, { status: 500 });
  }
}
