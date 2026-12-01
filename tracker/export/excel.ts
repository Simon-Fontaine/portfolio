/** The report as an Excel workbook: one sheet for applications, one for other activities. */
import { type FuzzyDate, firstDay, formatDate, isExact } from "../dates";
import { periodLabel, type Report, UNCERTAIN_NOTE } from "../report";
import { type Cell, writeXlsx } from "./xlsx";

/** Exact dates become real Excel dates (sortable); partial or uncertain ones stay as text. */
const dateCell = (date?: FuzzyDate): Cell =>
  !date ? "" : isExact(date) ? firstDay(date) : formatDate(date);

export function reportWorkbook(report: Report): Buffer {
  const heading = [
    `Suivi de la recherche d'emploi – ${report.owner.name}`,
    [
      report.owner.intro,
      `période ${periodLabel(report.period)}`,
      `établi le ${formatDate(report.generated)}`,
    ]
      .filter(Boolean)
      .join(" – "),
    ...(report.hasUncertainDates ? [UNCERTAIN_NOTE] : []),
  ];
  return writeXlsx([
    {
      name: "Candidatures",
      heading: [...heading, ...report.summary.map((line) => `• ${line}`)],
      columns: [
        { header: "N°", width: 5 },
        { header: "Date de candidature", width: 13 },
        { header: "Entreprise", width: 26 },
        { header: "Lieu", width: 14 },
        { header: "Poste", width: 28 },
        { header: "Type", width: 18 },
        { header: "Canal", width: 18 },
        { header: "Référence", width: 18 },
        { header: "Contact", width: 18 },
        { header: "Accusé de réception", width: 13 },
        { header: "Réponse de l'employeur", width: 13 },
        { header: "Statut", width: 20 },
        { header: "Suivi détaillé", width: 70 },
      ],
      rows: report.applications.map((row) => [
        row.number,
        dateCell(row.date),
        row.company,
        row.location,
        row.position,
        row.kind,
        row.channel,
        row.reference,
        row.contact,
        dateCell(row.acknowledged),
        dateCell(row.responded),
        row.status,
        row.timeline.join("\n"),
      ]),
    },
    {
      name: "Autres démarches",
      heading: heading.slice(0, 2),
      columns: [
        { header: "Date", width: 12 },
        { header: "Type", width: 24 },
        { header: "Organisme", width: 28 },
        { header: "Démarche", width: 40 },
        { header: "Détail", width: 50 },
        { header: "Suite / résultat", width: 36 },
      ],
      rows: report.activities.map((row) => [
        dateCell(row.date),
        row.kind,
        row.organisation,
        row.title,
        row.detail,
        row.outcome,
      ]),
    },
  ]);
}
