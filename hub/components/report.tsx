/** The Forem report: printed landscape by Chrome, previewed on screen. */
import { short } from "~/lib/dates";
import type { Report } from "~/lib/forem";

export function ReportDocument({ report }: { report: Report }) {
  return (
    <div className="report font-doc text-[8.6pt] leading-[1.32] text-[#111]">
      <h1 className="text-[15pt] font-bold">
        Relevé de mes démarches de recherche d'emploi
      </h1>
      <div className="mt-1 text-[10pt] font-semibold">{report.name}</div>
      {report.subtitle && <div className="text-[#555]">{report.subtitle}</div>}
      <div className="text-[#555]">
        Période du {short(report.from)} au {short(report.to)} · établi le{" "}
        {short(report.madeOn)}
      </div>

      <ul className="mt-3 flex flex-col gap-0.5">
        {report.summary.map((line) => (
          <li key={line} className="flex gap-1.5">
            <span>•</span>
            {line}
          </li>
        ))}
      </ul>

      <h2 className="mt-5 mb-1.5 text-[11pt] font-bold">Candidatures</h2>
      {report.rows.length === 0 ? (
        <p className="text-[#555]">
          Aucune candidature envoyée pendant cette période.
        </p>
      ) : (
        <table className="w-full border-collapse">
          <thead className="[display:table-header-group]">
            <tr className="border-b-[0.8pt] border-[#111] text-left align-bottom">
              <th className="w-[4%] py-1 pr-2 font-semibold">N°</th>
              <th className="w-[8%] py-1 pr-2 font-semibold">Date</th>
              <th className="w-[17%] py-1 pr-2 font-semibold">Entreprise</th>
              <th className="w-[16%] py-1 pr-2 font-semibold">Poste</th>
              <th className="w-[15%] py-1 pr-2 font-semibold">
                Type, canal, envoi
              </th>
              <th className="w-[9%] py-1 pr-2 font-semibold">Statut</th>
              <th className="py-1 font-semibold">Suivi</th>
            </tr>
          </thead>
          <tbody>
            {report.rows.map((row) => (
              <tr
                key={row.n}
                className="break-inside-avoid border-b-[0.5pt] border-[#d8d4cc] align-top"
              >
                <td className="py-1.5 pr-2">{row.n}</td>
                <td className="py-1.5 pr-2 whitespace-nowrap">{row.date}</td>
                <td className="py-1.5 pr-2">
                  <div className="font-semibold">{row.company}</div>
                  {row.location && <div>{row.location}</div>}
                  {row.contact && (
                    <div className="text-[#555]">{row.contact}</div>
                  )}
                </td>
                <td className="py-1.5 pr-2">
                  <div>{row.position}</div>
                  {row.reference && (
                    <div className="text-[#555]">Réf. {row.reference}</div>
                  )}
                </td>
                <td className="py-1.5 pr-2">
                  <div>{row.kind}</div>
                  {row.channel && <div>{row.channel}</div>}
                  {row.sent && <div className="text-[#555]">{row.sent}</div>}
                </td>
                <td className="py-1.5 pr-2">{row.status}</td>
                <td className="py-1.5">
                  {row.events.length === 0 ? (
                    <span className="text-[#777]">
                      Pas de réponse à ce jour
                    </span>
                  ) : (
                    row.events.map((e) => (
                      <div key={`${e.date}-${e.label}-${e.note}`}>
                        <span className="whitespace-nowrap">{e.date}</span> :{" "}
                        {e.label}
                        {e.note && (
                          <span className="text-[#444]"> – {e.note}</span>
                        )}
                      </div>
                    ))
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h2 className="mt-6 mb-1.5 text-[11pt] font-bold [break-after:avoid]">
        Autres démarches
      </h2>
      {report.activities.length === 0 ? (
        <p className="text-[#555]">
          Aucune autre démarche pendant cette période.
        </p>
      ) : (
        <table className="w-full border-collapse">
          <thead className="[display:table-header-group]">
            <tr className="border-b-[0.8pt] border-[#111] text-left">
              <th className="w-[8%] py-1 pr-2 font-semibold">Date</th>
              <th className="w-[17%] py-1 pr-2 font-semibold">Organisme</th>
              <th className="w-[24%] py-1 pr-2 font-semibold">Démarche</th>
              <th className="py-1 pr-2 font-semibold">Détail</th>
              <th className="w-[20%] py-1 font-semibold">Suite, résultat</th>
            </tr>
          </thead>
          <tbody>
            {report.activities.map((a) => (
              <tr
                key={`${a.date}-${a.title}`}
                className="break-inside-avoid border-b-[0.5pt] border-[#d8d4cc] align-top"
              >
                <td className="py-1.5 pr-2 whitespace-nowrap">{a.date}</td>
                <td className="py-1.5 pr-2">{a.organisation}</td>
                <td className="py-1.5 pr-2">
                  <div>{a.title}</div>
                  <div className="text-[#555]">{a.kind}</div>
                </td>
                <td className="py-1.5 pr-2">{a.detail}</td>
                <td className="py-1.5">{a.outcome}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
