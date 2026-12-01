import { compareDates, type FuzzyDate, formatDate } from "../dates";
import type { Errors, Fields } from "../forms";
import { type Activity, activityKinds, type JobSearch } from "../model";
import {
  ActionButton,
  AddIcon,
  Choices,
  DataList,
  DateField,
  DateText,
  DeleteIcon,
  ErrorSummary,
  Field,
  Layout,
} from "./parts";

export function activityFields(act: Activity): Fields {
  return {
    date: formatDate(act.date),
    kind: act.kind,
    organisation: act.organisation,
    title: act.title,
    detail: act.detail ?? "",
    outcome: act.outcome ?? "",
    verify: act.verify ?? "",
  };
}

export function ActivitiesPage({
  data,
  now,
  notice,
}: {
  data: JobSearch;
  now: FuzzyDate;
  notice?: string;
}) {
  const list = [...data.activities].sort(
    (a, b) => compareDates(b.date, a.date) || b.id - a.id,
  );
  return (
    <Layout title="Autres démarches" section="/activities" notice={notice}>
      <div className="page-head">
        <div>
          <h1>Autres démarches</h1>
          <p className="meta">
            Rendez-vous et convocations du Forem, séances d'information,
            formations, tests, contacts avec des recruteurs.
          </p>
        </div>
        <a className="btn btn-primary" href="/activities/new">
          <AddIcon aria-hidden="true" /> Nouvelle démarche
        </a>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Organisme et démarche</th>
              <th>Détail</th>
              <th>Suite, résultat</th>
            </tr>
          </thead>
          <tbody>
            {list.map((act) => (
              <tr key={act.id} className="clickable">
                <td className="date">
                  <DateText date={act.date} />
                  {compareDates(act.date, now) > 0 && (
                    <div className="tags">
                      <span className="tag">à venir</span>
                    </div>
                  )}
                </td>
                <td>
                  <a className="row-link" href={`/activities/${act.id}/edit`}>
                    {act.title}
                  </a>
                  <div className="meta small">
                    {act.organisation} ·{" "}
                    {activityKinds[act.kind].split(" (")[0]}
                  </div>
                  {act.verify && (
                    <div className="tags">
                      <span className="tag tag-warn" title={act.verify}>
                        à vérifier
                      </span>
                    </div>
                  )}
                </td>
                <td className="small prewrap">{act.detail}</td>
                <td className="small prewrap">{act.outcome}</td>
              </tr>
            ))}
            {list.length === 0 && (
              <tr>
                <td colSpan={4} className="empty">
                  Aucune démarche enregistrée.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Layout>
  );
}

export function ActivityForm({
  data,
  act,
  fields,
  errors,
}: {
  data: JobSearch;
  act?: Activity;
  fields: Fields;
  errors?: Errors;
}) {
  const title = act ? "Modifier la démarche" : "Nouvelle démarche";
  return (
    <Layout title={title} section="/activities">
      <div className="page-head">
        <h1>{title}</h1>
      </div>
      <ErrorSummary errors={errors} />
      {act?.verify && (
        <p className="verify">
          <strong>À vérifier :</strong> {act.verify}
        </p>
      )}
      <form
        className="form panel"
        method="post"
        action={act ? `/activities/${act.id}` : "/activities"}
      >
        <DateField
          name="date"
          label="Date"
          required
          fields={fields}
          errors={errors}
          hint="Date du rendez-vous ou de la démarche (une date à venir est possible). jj/mm/aaaa, mm/aaaa, ? si incertaine."
        />
        <Field
          name="organisation"
          label="Organisme"
          required
          fields={fields}
          errors={errors}
          list="organisations"
          hint="Le Forem – Nivelles, Technofutur TIC, un recruteur…"
        />
        <Choices
          name="kind"
          legend="Type"
          options={activityKinds}
          fields={fields}
          errors={errors}
        />
        <Field
          name="title"
          label="Démarche"
          required
          fields={fields}
          errors={errors}
          wide
          hint="Ex. : séance d'information « Développeur chez Odoo »."
        />
        <Field
          name="detail"
          label="Détail"
          fields={fields}
          errors={errors}
          multiline
          wide
        />
        <Field
          name="outcome"
          label="Suite, résultat"
          fields={fields}
          errors={errors}
          multiline
          wide
        />
        <Field
          name="verify"
          label="À vérifier ou compléter"
          fields={fields}
          errors={errors}
          wide
          hint="Pour vous uniquement : n'apparaît pas dans le relevé."
        />
        <div className="form-actions">
          <button type="submit" className="btn btn-primary">
            Enregistrer
          </button>
          <a className="btn btn-ghost" href="/activities">
            Annuler
          </a>
        </div>
        <DataList
          id="organisations"
          values={data.activities.map((a) => a.organisation)}
        />
      </form>
      {act && (
        <div className="actions">
          <ActionButton
            action={`/activities/${act.id}/delete`}
            label="Supprimer cette démarche"
            confirm="Supprimer définitivement cette démarche ?"
            icon={<DeleteIcon aria-hidden="true" />}
          />
        </div>
      )}
    </Layout>
  );
}
