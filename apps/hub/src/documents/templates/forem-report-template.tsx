export interface ForemApplicationRow {
  number: number;
  date: string;
  dateFormatted: string;
  company: string;
  location: string;
  contact: string;
  position: string;
  kind: string;
  channel: string;
  reference: string;
  acknowledgedFormatted?: string;
  respondedFormatted?: string;
  status: string;
  timeline: string[];
}

export interface ForemActivityRow {
  dateFormatted: string;
  kind?: string;
  organisation: string;
  title: string;
  detail: string;
  outcome: string;
}

export interface ForemWeeklyRow {
  week: string;
  applications: number;
  activities: number;
}

export interface ForemReportData {
  owner: {
    name: string;
    intro?: string;
  };
  periodText: string;
  generatedFormatted: string;
  summary: string[];
  weekly?: ForemWeeklyRow[];
  applications: ForemApplicationRow[];
  activities: ForemActivityRow[];
  uncertainNote?: string;
}

function escapeCssString(value: string) {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

/**
 * Generates `@page` landscape rules with repeating footer metadata and
 * native CSS Paged Media page numbering (`Page X / Y`).
 */
export function foremPageCss(report: ForemReportData) {
  const footerLeft = escapeCssString(
    `${report.owner.name} · Période ${report.periodText} · établi le ${report.generatedFormatted}`,
  );
  return `
@page {
  size: A4 landscape;
  margin: 32pt 32pt 40pt 32pt;
  @bottom-left {
    content: "${footerLeft}";
    font-family: "Source Sans 3", ui-sans-serif, system-ui, sans-serif;
    font-size: 7.5pt;
    color: #444444;
    vertical-align: top;
    padding-top: 8pt;
  }
  @bottom-right {
    content: "Page " counter(page) " / " counter(pages);
    font-family: "Source Sans 3", ui-sans-serif, system-ui, sans-serif;
    font-size: 7.5pt;
    color: #444444;
    vertical-align: top;
    padding-top: 8pt;
  }
}
.print-document h1,
.print-document h2,
.print-document p,
.print-document li {
  text-wrap: normal;
}
`;
}

/**
 * A4 landscape Forem job-search report styled purely with Tailwind CSS.
 * `thead` uses `table-header-group` so headers repeat automatically across pages,
 * and `tr` uses `break-inside-avoid` so rows never split mid-entry.
 */
export function ForemReportTemplate({ report }: { report: ForemReportData }) {
  const subtitle = `Période ${report.periodText} · établi le ${report.generatedFormatted}`;

  return (
    <div
      lang="fr"
      className="bg-white font-document text-[8.5pt] leading-normal text-doc-ink [font-feature-settings:'liga'_0,'clig'_0,'dlig'_0] [font-variant-ligatures:none] [hyphens:manual]"
    >
      <header>
        <h1 className="m-0 mb-[4pt] font-document text-[15pt] leading-[1.2] font-bold tracking-normal text-doc-ink">
          Relevé de mes démarches de recherche d&apos;emploi
        </h1>
        <p className="m-0 text-[10.5pt] font-semibold text-doc-ink">
          {report.owner.name}
        </p>
        {report.owner.intro && (
          <p className="m-0 text-doc-muted">{report.owner.intro}</p>
        )}
        <p className="m-0 text-doc-muted">{subtitle}</p>
        <ul className="mt-[8pt] mb-[4pt] list-none p-0">
          {report.summary.map((item) => (
            <li key={item} className="mb-[1pt] flex items-start">
              <span className="w-[10pt] shrink-0" aria-hidden="true">
                •
              </span>
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </header>

      {report.weekly && report.weekly.length > 0 && (
        <section className="mt-[10pt]">
          <h2 className="mt-0 mb-[4pt] break-after-avoid font-document text-[11pt] font-bold tracking-normal text-doc-ink">
            Répartition par semaine
          </h2>
          <table className="w-full table-fixed border-collapse">
            <thead className="table-header-group">
              <tr className="border-b border-doc-ink text-left font-semibold">
                <th className="w-[40%] pb-[2pt] pr-[5pt]">Semaine</th>
                <th className="w-[30%] pb-[2pt] pr-[5pt]">Candidatures</th>
                <th className="w-[30%] pb-[2pt] pr-[5pt]">Autres démarches</th>
              </tr>
            </thead>
            <tbody>
              {report.weekly.map((w) => (
                <tr
                  key={w.week}
                  className="break-inside-avoid border-b-[0.5pt] border-doc-rule"
                >
                  <td className="py-[2.5pt] pr-[5pt]">{w.week}</td>
                  <td className="py-[2.5pt] pr-[5pt]">{w.applications}</td>
                  <td className="py-[2.5pt] pr-[5pt]">{w.activities}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section className="mt-[12pt]">
        <h2 className="mt-0 mb-[4pt] break-after-avoid font-document text-[11pt] font-bold tracking-normal text-doc-ink">
          Candidatures
        </h2>
        <table className="w-full table-fixed border-collapse">
          <thead className="table-header-group">
            <tr className="border-b border-doc-ink text-left font-semibold">
              <th className="w-[3%] pb-[2pt] pr-[5pt]">N°</th>
              <th className="w-[7%] pb-[2pt] pr-[5pt]">Date</th>
              <th className="w-[14%] pb-[2pt] pr-[5pt]">Entreprise</th>
              <th className="w-[14%] pb-[2pt] pr-[5pt]">Poste</th>
              <th className="w-[11%] pb-[2pt] pr-[5pt]">Type, canal</th>
              <th className="w-[7%] pb-[2pt] pr-[5pt]">Accusé</th>
              <th className="w-[7%] pb-[2pt] pr-[5pt]">Réponse</th>
              <th className="w-[9%] pb-[2pt] pr-[5pt]">Statut</th>
              <th className="w-[28%] pb-[2pt] pr-[5pt]">Suivi</th>
            </tr>
          </thead>
          <tbody>
            {report.applications.map((r) => (
              <tr
                key={r.number}
                className="break-inside-avoid border-b-[0.5pt] border-doc-rule align-top"
              >
                <td className="py-[3pt] pr-[5pt]">{r.number}</td>
                <td className="py-[3pt] pr-[5pt] whitespace-nowrap">
                  {r.dateFormatted}
                </td>
                <td className="py-[3pt] pr-[5pt] [overflow-wrap:anywhere]">
                  <div>{r.company}</div>
                  {r.location && <div>{r.location}</div>}
                  {r.contact && <div>{r.contact}</div>}
                </td>
                <td className="py-[3pt] pr-[5pt] [overflow-wrap:anywhere]">
                  <div>{r.position}</div>
                  {r.reference && <div>Réf. {r.reference}</div>}
                </td>
                <td className="py-[3pt] pr-[5pt] [overflow-wrap:anywhere]">
                  <div>{r.kind}</div>
                  {r.channel && <div>{r.channel}</div>}
                </td>
                <td className="py-[3pt] pr-[5pt] whitespace-nowrap">
                  {r.acknowledgedFormatted || "–"}
                </td>
                <td className="py-[3pt] pr-[5pt] whitespace-nowrap">
                  {r.respondedFormatted || "–"}
                </td>
                <td className="py-[3pt] pr-[5pt] [overflow-wrap:anywhere]">
                  {r.status}
                </td>
                <td className="py-[3pt] pr-[5pt] [overflow-wrap:anywhere]">
                  {r.timeline.length > 0 ? (
                    r.timeline.map((line) => <div key={line}>{line}</div>)
                  ) : (
                    <div>–</div>
                  )}
                </td>
              </tr>
            ))}
            {report.applications.length === 0 && (
              <tr>
                <td colSpan={9} className="pt-[4pt] text-doc-muted">
                  Aucune sur cette période.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      <section className="mt-[12pt]">
        <h2 className="mt-0 mb-[4pt] break-after-avoid font-document text-[11pt] font-bold tracking-normal text-doc-ink">
          Autres démarches
        </h2>
        <table className="w-full table-fixed border-collapse">
          <thead className="table-header-group">
            <tr className="border-b border-doc-ink text-left font-semibold">
              <th className="w-[7%] pb-[2pt] pr-[5pt]">Date</th>
              <th className="w-[17%] pb-[2pt] pr-[5pt]">Organisme</th>
              <th className="w-[22%] pb-[2pt] pr-[5pt]">Démarche</th>
              <th className="w-[32%] pb-[2pt] pr-[5pt]">Détail</th>
              <th className="w-[22%] pb-[2pt] pr-[5pt]">Suite, résultat</th>
            </tr>
          </thead>
          <tbody>
            {report.activities.map((r, index) => (
              <tr
                // biome-ignore lint/suspicious/noArrayIndexKey: static print rows in chronological order
                key={`${r.dateFormatted}-${r.organisation}-${index}`}
                className="break-inside-avoid border-b-[0.5pt] border-doc-rule align-top"
              >
                <td className="py-[3pt] pr-[5pt] whitespace-nowrap">
                  {r.dateFormatted}
                </td>
                <td className="py-[3pt] pr-[5pt] [overflow-wrap:anywhere]">
                  {r.organisation}
                </td>
                <td className="py-[3pt] pr-[5pt] [overflow-wrap:anywhere]">
                  {r.title}
                </td>
                <td className="py-[3pt] pr-[5pt] whitespace-pre-wrap [overflow-wrap:anywhere]">
                  {r.detail}
                </td>
                <td className="py-[3pt] pr-[5pt] whitespace-pre-wrap [overflow-wrap:anywhere]">
                  {r.outcome}
                </td>
              </tr>
            ))}
            {report.activities.length === 0 && (
              <tr>
                <td colSpan={5} className="pt-[4pt] text-doc-muted">
                  Aucune sur cette période.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      {report.uncertainNote && (
        <p className="mt-[8pt] mb-0 text-doc-muted">{report.uncertainNote}</p>
      )}
    </div>
  );
}
