import type { ReactNode } from "react";
import { compareDates, type FuzzyDate, formatDate } from "../dates";
import type { Errors, Fields } from "../forms";
import {
  type Application,
  acknowledgedOn,
  applicationKinds,
  channelSuggestions,
  eventKinds,
  type JobSearch,
  respondedOn,
  sameCompany,
  statuses,
  type TimelineEvent,
} from "../model";
import {
  ActionButton,
  AddIcon,
  AlertIcon,
  Choices,
  DataList,
  DateField,
  DateText,
  DeleteIcon,
  EditIcon,
  ErrorSummary,
  Field,
  Layout,
  Select,
  StatusPill,
} from "./parts";

/** Names of existing CV variants and cover letters, offered in the "documents" fields. */
export interface DocumentNames {
  cvs: string[];
  letters: string[];
}

/** Turn a stored application into form values. */
export function applicationFields(app: Application): Fields {
  return {
    date: formatDate(app.date),
    company: app.company,
    position: app.position ?? "",
    location: app.location ?? "",
    kind: app.kind,
    channel: app.channel ?? "",
    reference: app.reference ?? "",
    contact: app.contact ?? "",
    status: app.status,
    cv: app.cv ?? "",
    letter: app.letter ?? "",
    remind: formatDate(app.remind),
    notes: app.notes ?? "",
    verify: app.verify ?? "",
  };
}

export function ApplicationForm({
  data,
  app,
  fields,
  errors,
  duplicate,
  documents,
}: {
  data: JobSearch;
  app?: Application;
  fields: Fields;
  errors?: Errors;
  /** Same company and position already recorded: ask before saving a second one. */
  duplicate?: Application;
  documents: DocumentNames;
}) {
  const title = app
    ? `Modifier la candidature n° ${app.id}`
    : "Nouvelle candidature";
  return (
    <Layout title={title} section="/">
      <div className="page-head">
        <div>
          <h1>{title}</h1>
          <p className="meta">
            Les champs marqués * sont obligatoires. Tout le reste peut être
            complété plus tard.
          </p>
        </div>
      </div>
      <ErrorSummary errors={errors} />
      {duplicate && (
        <p className="notice notice-error" role="alert">
          Vous avez déjà enregistré une candidature chez {duplicate.company}{" "}
          pour ce poste (n° {duplicate.id}, le {formatDate(duplicate.date)}).
          S'il s'agit bien d'une nouvelle candidature, cochez la case en bas du
          formulaire et enregistrez à nouveau.
        </p>
      )}
      <form
        className="form panel"
        method="post"
        action={app ? `/applications/${app.id}` : "/applications"}
      >
        <DateField
          name="date"
          label="Date de candidature"
          required
          fields={fields}
          errors={errors}
          hint="Pour une approche d'un recruteur : la date du premier contact. jj/mm/aaaa, mm/aaaa ou ? si incertaine."
        />
        <Field
          name="company"
          label="Entreprise"
          required
          fields={fields}
          errors={errors}
          list="companies"
          hint="L'employeur, ou l'agence si l'employeur n'est pas connu."
        />
        <Field
          name="position"
          label="Poste"
          fields={fields}
          errors={errors}
          hint="Vide pour une candidature spontanée ouverte."
        />
        <Field name="location" label="Lieu" fields={fields} errors={errors} />
        <Choices
          name="kind"
          legend="Type"
          options={applicationKinds}
          fields={fields}
          errors={errors}
        />
        <Field
          name="channel"
          label="Canal"
          fields={fields}
          errors={errors}
          list="channels"
          hint="Site de l'entreprise, Indeed, email, Workday…"
        />
        <Field
          name="reference"
          label="Référence ou lien de l'offre"
          fields={fields}
          errors={errors}
        />
        <Field
          name="contact"
          label="Personne de contact"
          fields={fields}
          errors={errors}
        />
        <Select
          name="status"
          label="Statut"
          options={statuses}
          fields={fields}
        />
        {!app && (
          <DateField
            name="acknowledged"
            label="Accusé de réception reçu le"
            fields={fields}
            errors={errors}
            hint="Facultatif. Les étapes suivantes s'ajoutent dans le suivi."
          />
        )}
        <Field
          name="cv"
          label="CV envoyé"
          fields={fields}
          errors={errors}
          list="cvs"
          hint="Variante de CV (npm run doc -- list)."
        />
        <Field
          name="letter"
          label="Lettre de motivation"
          fields={fields}
          errors={errors}
          list="letters"
        />
        <DateField
          name="remind"
          label="À relancer ou recontacter le"
          fields={fields}
          errors={errors}
          hint="Une date ou un mois (12/2026). Apparaît dans « À faire » le moment venu."
        />
        <Field
          name="notes"
          label="Notes"
          fields={fields}
          errors={errors}
          multiline
          wide
          hint="Pour vous uniquement : n'apparaît pas dans le relevé."
        />
        <Field
          name="verify"
          label="À vérifier ou compléter"
          fields={fields}
          errors={errors}
          wide
          hint="Une information manquante ou incertaine. Surligné tant que ce n'est pas vide."
        />
        {duplicate && (
          <label className="check wide">
            <input type="checkbox" name="confirmDuplicate" value="1" /> Oui,
            c'est une nouvelle candidature (je postule à nouveau)
          </label>
        )}
        <div className="form-actions">
          <button type="submit" className="btn btn-primary">
            Enregistrer
          </button>
          <a
            className="btn btn-ghost"
            href={app ? `/applications/${app.id}` : "/"}
          >
            Annuler
          </a>
        </div>
        <DataList
          id="companies"
          values={data.applications.map((a) => a.company)}
        />
        <DataList
          id="channels"
          values={[
            ...channelSuggestions,
            ...data.applications.map((a) => a.channel ?? ""),
          ]}
        />
        <DataList id="cvs" values={documents.cvs} />
        <DataList id="letters" values={documents.letters} />
      </form>
    </Layout>
  );
}

export function ApplicationPage({
  data,
  app,
  now,
  notice,
  eventFields = { date: formatDate(now), kind: "reply", note: "" },
  eventErrors,
}: {
  data: JobSearch;
  app: Application;
  now: FuzzyDate;
  notice?: string;
  eventFields?: Fields;
  eventErrors?: Errors;
}) {
  const others = sameCompany(app, data.applications);
  const facts: [string, ReactNode][] = [
    ["Date de candidature", <DateText key="d" date={app.date} />],
    ["Type", applicationKinds[app.kind]],
    ["Canal", app.channel || "–"],
    ["Lieu", app.location || "–"],
    [
      "Référence",
      app.reference ? <Reference key="r" value={app.reference} /> : "–",
    ],
    ["Contact", app.contact || "–"],
    [
      "Accusé de réception",
      <DateText key="a" date={acknowledgedOn(app)} fallback="pas reçu" />,
    ],
    [
      "Réponse de l'employeur",
      <DateText key="r" date={respondedOn(app)} fallback="pas encore" />,
    ],
    [
      "Documents envoyés",
      [app.cv && `CV ${app.cv}`, app.letter && `lettre ${app.letter}`]
        .filter(Boolean)
        .join(", ") || "–",
    ],
    ["À relancer", <DateText key="m" date={app.remind} />],
  ];
  return (
    <Layout title={app.company} section="/" notice={notice}>
      <div className="page-head">
        <div>
          <p className="meta">Candidature n° {app.id}</p>
          <h1>{app.company}</h1>
          <p className="meta">
            {app.position ||
              (app.kind === "spontaneous"
                ? "Candidature spontanée"
                : "Poste non précisé")}
          </p>
        </div>
        <div className="actions">
          <StatusPill status={app.status} />
          <a
            className="btn btn-secondary"
            href={`/applications/${app.id}/edit`}
          >
            <EditIcon aria-hidden="true" /> Modifier
          </a>
        </div>
      </div>

      {app.verify && (
        <p className="verify">
          <AlertIcon
            aria-hidden="true"
            style={{ verticalAlign: "-0.25em", marginRight: "0.4rem" }}
          />
          <strong>À vérifier :</strong> {app.verify}
        </p>
      )}
      {others.length > 0 && (
        <p className="notice">
          Autres candidatures chez {app.company} :{" "}
          {others.map((o, i) => (
            <span key={o.id}>
              {i > 0 && ", "}
              <a href={`/applications/${o.id}`}>
                n° {o.id} du {formatDate(o.date)}
                {o.position ? ` (${o.position})` : ""}
              </a>
            </span>
          ))}
          .
        </p>
      )}

      <div className="columns">
        <section className="panel" aria-labelledby="facts">
          <h2 id="facts">Détails</h2>
          <dl className="facts">
            {facts.map(([term, value]) => (
              <div key={term} style={{ display: "contents" }}>
                <dt>{term}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          {app.notes && (
            <div>
              <h3>Notes</h3>
              <p className="prewrap">{app.notes}</p>
            </div>
          )}
        </section>

        <section className="panel" aria-labelledby="timeline">
          <h2 id="timeline">Suivi</h2>
          <ol className="timeline">
            <li>
              <span className="when">{formatDate(app.date)}</span> ·{" "}
              {app.kind === "inbound"
                ? "Premier contact du recruteur"
                : "Candidature envoyée"}
              {app.channel ? ` (${app.channel})` : ""}
            </li>
            {app.events.map((event, index) => (
              <EventItem
                // biome-ignore lint/suspicious/noArrayIndexKey: the index is the event address in the URLs
                key={`${event.date}-${index}`}
                app={app}
                event={event}
                index={index}
                now={now}
              />
            ))}
          </ol>
          <details open={eventErrors !== undefined || app.events.length === 0}>
            <summary
              className="btn btn-secondary btn-small"
              style={{ width: "fit-content", listStyle: "none" }}
            >
              <AddIcon aria-hidden="true" /> Ajouter une étape
            </summary>
            <EventForm
              action={`/applications/${app.id}/events`}
              fields={eventFields}
              errors={eventErrors}
            />
          </details>
        </section>
      </div>

      <div className="actions">
        <ActionButton
          action={`/applications/${app.id}/delete`}
          label="Supprimer cette candidature"
          confirm={`Supprimer définitivement la candidature n° ${app.id} (${app.company}) et tout son suivi ?`}
          icon={<DeleteIcon aria-hidden="true" />}
        />
      </div>
    </Layout>
  );
}

function Reference({ value }: { value: string }) {
  return /^https?:\/\//.test(value) ? (
    <a href={value} target="_blank" rel="noreferrer noopener">
      {value}
    </a>
  ) : (
    value
  );
}

function EventItem({
  app,
  event,
  index,
  now,
}: {
  app: Application;
  event: TimelineEvent;
  index: number;
  now: FuzzyDate;
}) {
  const fields = {
    date: formatDate(event.date),
    kind: event.kind,
    note: event.note ?? "",
  };
  return (
    <li data-future={compareDates(event.date, now) > 0 ? "" : undefined}>
      <span className="when">{formatDate(event.date)}</span> ·{" "}
      <strong>{eventKinds[event.kind]}</strong>
      {event.note && <p className="prewrap">{event.note}</p>}
      <details>
        <summary>Modifier</summary>
        <EventForm
          action={`/applications/${app.id}/events/${index}`}
          fields={fields}
          idPrefix={`e${index}-`}
        />
        <div style={{ marginTop: "0.5rem" }}>
          <ActionButton
            action={`/applications/${app.id}/events/${index}/delete`}
            label="Supprimer cette étape"
            confirm="Supprimer cette étape du suivi ?"
            icon={<DeleteIcon aria-hidden="true" />}
          />
        </div>
      </details>
    </li>
  );
}

function EventForm({
  action,
  fields,
  errors,
  idPrefix = "",
}: {
  action: string;
  fields: Fields;
  errors?: Errors;
  idPrefix?: string;
}) {
  // Field ids must be unique on the page: one form per event.
  const prefixed = (record: Record<string, string> = {}) =>
    Object.fromEntries(
      Object.entries(record).map(([k, v]) => [`${idPrefix}${k}`, v]),
    );
  return (
    <form className="form" method="post" action={action} data-prefix={idPrefix}>
      <DateField
        name={`${idPrefix}date`}
        label="Date"
        required
        fields={prefixed(fields)}
        errors={prefixed(errors)}
        hint="Une date à venir (entretien prévu) est possible."
      />
      <Select
        name={`${idPrefix}kind`}
        label="Étape"
        options={eventKinds}
        fields={prefixed(fields)}
      />
      <Field
        name={`${idPrefix}note`}
        label="Détail"
        fields={prefixed(fields)}
        errors={prefixed(errors)}
        multiline
        wide
        hint="Ex. : test technique en ligne (1 h), entretien RH en visio avec Mme X…"
      />
      <div className="form-actions">
        <button type="submit" className="btn btn-primary btn-small">
          Enregistrer l'étape
        </button>
      </div>
    </form>
  );
}
