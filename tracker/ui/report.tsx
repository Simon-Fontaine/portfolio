import { formatDate } from "../dates";
import type { Errors, Fields } from "../forms";
import type { Owner } from "../model";
import { periodLabel, type Report, UNCERTAIN_NOTE } from "../report";
import { DateField, DownloadIcon, ErrorSummary, Field, Layout } from "./parts";

export const ownerFields = (owner: Owner): Fields => ({
  name: owner.name,
  intro: owner.intro ?? "",
  since: formatDate(owner.since),
});

export function ReportPage({
  report,
  periodFields,
  periodErrors,
  ownerForm,
  ownerErrors,
  notice,
}: {
  report: Report;
  periodFields: Fields;
  periodErrors?: Errors;
  ownerForm: Fields;
  ownerErrors?: Errors;
  notice?: string;
}) {
  const query = new URLSearchParams({
    from: periodFields.from ?? "",
    to: periodFields.to ?? "",
  }).toString();
  return (
    <Layout title="Relevé Forem" section="/report" notice={notice}>
      <div className="page-head no-print">
        <div>
          <h1>Relevé de mes démarches</h1>
          <p className="meta">
            Le document à remettre au Forem : candidatures et autres démarches
            sur une période. Les notes et les points « à vérifier » n'y figurent
            pas.
          </p>
        </div>
      </div>
      <ErrorSummary errors={periodErrors} />
      <form className="form panel no-print" method="get" action="/report">
        <DateField
          name="from"
          label="Du"
          fields={periodFields}
          errors={periodErrors}
          hint="Vide = depuis le début"
        />
        <DateField
          name="to"
          label="Au"
          fields={periodFields}
          errors={periodErrors}
          hint="Vide = jusqu'à aujourd'hui"
        />
        <div className="form-actions">
          <button type="submit" className="btn btn-secondary">
            Afficher cette période
          </button>
          <a className="btn btn-primary" href={`/export/releve.pdf?${query}`}>
            <DownloadIcon aria-hidden="true" /> PDF
          </a>
          <a
            className="btn btn-secondary"
            href={`/export/releve.xlsx?${query}`}
          >
            <DownloadIcon aria-hidden="true" /> Excel
          </a>
          <a className="btn btn-ghost" href="/export/job-search.json">
            Copie des données (JSON)
          </a>
        </div>
      </form>

      <ReportPreview report={report} />

      <details
        className="panel no-print"
        open={ownerErrors !== undefined || !report.owner.name}
      >
        <summary style={{ cursor: "pointer", fontWeight: 650 }}>
          En-tête du relevé (nom, situation, date d'inscription)
        </summary>
        <ErrorSummary errors={ownerErrors} />
        <form className="form" method="post" action="/owner">
          <Field
            name="name"
            label="Nom"
            required
            fields={ownerForm}
            errors={ownerErrors}
          />
          <DateField
            name="since"
            label="Inscrit au Forem depuis le"
            fields={ownerForm}
            errors={ownerErrors}
            hint="Début par défaut de la période du relevé."
          />
          <Field
            name="intro"
            label="Ligne sous le nom"
            fields={ownerForm}
            errors={ownerErrors}
            wide
            hint="Ex. : Bachelier en Technologies de l'informatique (EPHEC, 2026), inscrit au Forem depuis le 04/08/2026."
          />
          <div className="form-actions">
            <button type="submit" className="btn btn-primary">
              Enregistrer l'en-tête
            </button>
          </div>
        </form>
      </details>
    </Layout>
  );
}

function ReportPreview({ report }: { report: Report }) {
  return (
    <article className="report" aria-label="Aperçu du relevé">
      <header style={{ display: "grid", gap: "0.35rem" }}>
        <h2>Relevé de mes démarches de recherche d'emploi</h2>
        <p>
          <strong>
            {report.owner.name || "Votre nom (à compléter ci-dessous)"}
          </strong>
          {report.owner.intro ? ` · ${report.owner.intro}` : ""}
        </p>
        <p className="meta">
          Période {periodLabel(report.period)} · établi le{" "}
          {formatDate(report.generated)}
        </p>
      </header>
      <ul>
        {report.summary.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>

      <h3>Candidatures</h3>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>N°</th>
              <th>Date</th>
              <th>Entreprise</th>
              <th>Poste</th>
              <th>Type, canal</th>
              <th>Accusé</th>
              <th>Réponse</th>
              <th>Statut</th>
              <th>Suivi</th>
            </tr>
          </thead>
          <tbody>
            {report.applications.map((row) => (
              <tr key={row.number}>
                <td className="num">{row.number}</td>
                <td className="date">{formatDate(row.date)}</td>
                <td>
                  {row.company}
                  {(row.location || row.contact) && (
                    <div className="meta small">
                      {[row.location, row.contact].filter(Boolean).join(" · ")}
                    </div>
                  )}
                </td>
                <td>
                  {row.position}
                  {row.reference && (
                    <div className="meta small">Réf. {row.reference}</div>
                  )}
                </td>
                <td className="small">
                  {row.kind}
                  {row.channel && <div className="meta">{row.channel}</div>}
                </td>
                <td className="date">{formatDate(row.acknowledged) || "–"}</td>
                <td className="date">{formatDate(row.responded) || "–"}</td>
                <td className="small">{row.status}</td>
                <td className="small">
                  {row.timeline.length > 0 ? (
                    <ul>
                      {row.timeline.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                  ) : (
                    "–"
                  )}
                </td>
              </tr>
            ))}
            {report.applications.length === 0 && (
              <tr>
                <td colSpan={9} className="empty">
                  Aucune candidature sur cette période.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <h3>Autres démarches</h3>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Organisme</th>
              <th>Démarche</th>
              <th>Détail</th>
              <th>Suite, résultat</th>
            </tr>
          </thead>
          <tbody>
            {report.activities.map((row, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: static rows, never reordered
              <tr key={i}>
                <td className="date">{formatDate(row.date)}</td>
                <td>{row.organisation}</td>
                <td>{row.title}</td>
                <td className="small prewrap">{row.detail}</td>
                <td className="small prewrap">{row.outcome}</td>
              </tr>
            ))}
            {report.activities.length === 0 && (
              <tr>
                <td colSpan={5} className="empty">
                  Aucune autre démarche sur cette période.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {report.hasUncertainDates && (
        <p className="meta small">{UNCERTAIN_NOTE}</p>
      )}
    </article>
  );
}
