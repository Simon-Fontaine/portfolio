/**
 * The report for the Forem, as plain rows of text. The HTML preview, the
 * PDF and the Excel export all read this, so they always say the same thing.
 * Internal fields (notes, "to check", reminders) never appear in it.
 */
import { type FuzzyDate, formatDate, isUncertain, plain, today } from "./dates";
import {
  type Activity,
  type Application,
  acknowledgedOn,
  activityKinds,
  applicationKinds,
  eventKinds,
  inPeriod,
  type JobSearch,
  type Period,
  respondedOn,
  type Status,
  statuses,
  totals,
} from "./model";

export interface ApplicationRow {
  number: number;
  date: FuzzyDate;
  company: string;
  location: string;
  contact: string;
  position: string;
  kind: string;
  channel: string;
  reference: string;
  acknowledged?: FuzzyDate;
  responded?: FuzzyDate;
  status: string;
  /** "10/08/2026 : Test – Coderbyte, 1 h", in date order. */
  timeline: string[];
}

export interface ActivityRow {
  date: FuzzyDate;
  kind: string;
  organisation: string;
  title: string;
  detail: string;
  outcome: string;
}

export interface Report {
  owner: JobSearch["owner"];
  period: Period;
  generated: FuzzyDate;
  summary: string[];
  applications: ApplicationRow[];
  activities: ActivityRow[];
  /** Some dates are approximate: explain the "?" under the tables. */
  hasUncertainDates: boolean;
}

/** The period asked for, or by default from the registration date (or first record) to today. */
export function defaultPeriod(
  data: JobSearch,
  now = today(),
): Required<Period> {
  const first = [...data.applications, ...data.activities]
    .map((r) => plain(r.date))
    .sort()[0];
  const from = data.owner.since ?? first ?? now;
  return { from: plain(from).padEnd(10, "-01").slice(0, 10), to: now };
}

/** How each status reads in the summary, singular and plural. */
const statusWords: Record<Status, [string, string]> = {
  sent: ["en attente de réponse", "en attente de réponse"],
  on_hold: ["en suspens (à recontacter)", "en suspens (à recontacter)"],
  in_progress: ["en cours (test, entretien)", "en cours (test, entretien)"],
  offer: ["offre reçue", "offres reçues"],
  accepted: ["acceptée", "acceptées"],
  rejected: ["refusée", "refusées"],
  declined: ["déclinée par moi", "déclinées par moi"],
  withdrawn: ["retirée", "retirées"],
  no_response: ["classée sans réponse", "classées sans réponse"],
  undelivered: [
    "non transmise (erreur technique)",
    "non transmises (erreur technique)",
  ],
};

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

function applicationRow(app: Application): ApplicationRow {
  return {
    number: app.id,
    date: app.date,
    company: app.company,
    location: app.location ?? "",
    contact: app.contact ?? "",
    position:
      app.position ||
      (app.kind === "spontaneous" ? "Candidature spontanée" : ""),
    kind: applicationKinds[app.kind],
    channel: app.channel ?? "",
    reference: app.reference ?? "",
    acknowledged: acknowledgedOn(app),
    responded: respondedOn(app),
    status: statuses[app.status],
    timeline: app.events.map(
      (e) =>
        `${formatDate(e.date)} : ${eventKinds[e.kind]}${e.note ? ` – ${e.note}` : ""}`,
    ),
  };
}

function activityRow(act: Activity): ActivityRow {
  return {
    date: act.date,
    kind: activityKinds[act.kind],
    organisation: act.organisation,
    title: act.title,
    detail: act.detail ?? "",
    outcome: act.outcome ?? "",
  };
}

export function buildReport(
  data: JobSearch,
  period: Period,
  now = today(),
): Report {
  const selected = inPeriod(data, period);
  const t = totals(selected.applications, selected.activities);
  const kinds = (Object.keys(t.byKind) as (keyof typeof t.byKind)[])
    .filter((k) => t.byKind[k] > 0)
    .map((k) => `${applicationKinds[k].toLowerCase()} : ${t.byKind[k]}`);
  const summary = [
    `${plural(t.applications, "candidature", "candidatures")}${kinds.length ? ` (${kinds.join(", ")})` : ""}`,
    t.answered === 0
      ? "Aucune réponse de l'employeur pour l'instant"
      : `${plural(t.answered, "réponse reçue", "réponses reçues")} de l'employeur${
          t.withInterview
            ? `, dont ${plural(t.withInterview, "candidature", "candidatures")} avec test ou entretien`
            : ""
        }`,
    `Statut actuel : ${
      (Object.keys(statusWords) as Status[])
        .map(
          (status) =>
            [
              status,
              selected.applications.filter((a) => a.status === status).length,
            ] as const,
        )
        .filter(([, n]) => n > 0)
        .map(([status, n]) => `${n} ${statusWords[status][n === 1 ? 0 : 1]}`)
        .join(", ") || "–"
    }`,
    t.activities === 0
      ? "Aucune autre démarche"
      : plural(t.activities, "autre démarche", "autres démarches"),
  ];
  const applications = selected.applications.map(applicationRow);
  const activities = selected.activities.map(activityRow);
  const dates = [
    ...selected.applications.flatMap((a) => [
      a.date,
      ...a.events.map((e) => e.date),
    ]),
    ...selected.activities.map((a) => a.date),
  ];
  return {
    owner: data.owner,
    period,
    generated: now,
    summary,
    applications,
    activities,
    hasUncertainDates: dates.some(
      (d) => isUncertain(d) || plain(d).length < 10,
    ),
  };
}

export const periodLabel = (period: Period) =>
  period.from && period.to
    ? `du ${formatDate(period.from)} au ${formatDate(period.to)}`
    : period.from
      ? `depuis le ${formatDate(period.from)}`
      : period.to
        ? `jusqu'au ${formatDate(period.to)}`
        : "toute la période";

export const UNCERTAIN_NOTE =
  "Les dates suivies de « ? » sont approximatives ; « 08/2026 » indique que seul le mois est connu.";
