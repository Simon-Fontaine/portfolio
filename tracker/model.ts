/**
 * What the tracker stores, the French labels it shows, and everything it
 * works out from the data (acknowledgment and response dates, reminders,
 * repeat applications, totals). The JSON file is the single source of truth:
 * nothing derived here is stored.
 */
import {
  compareDates,
  daysBetween,
  type FuzzyDate,
  inRange,
  isDue,
  isFuzzyDate,
} from "./dates";

// ── Vocabulary ──────────────────────────────────────────────────────────────

export const applicationKinds = {
  offer: "Réponse à une offre",
  spontaneous: "Candidature spontanée",
  agency: "Via une agence",
  inbound: "Approche d'un recruteur",
} as const;
export type ApplicationKind = keyof typeof applicationKinds;

export const statuses = {
  sent: "Envoyée, en attente",
  in_progress: "En cours (test, entretien)",
  on_hold: "En suspens",
  offer: "Offre reçue",
  accepted: "Acceptée",
  rejected: "Refusée",
  declined: "Déclinée par moi",
  withdrawn: "Retirée",
  no_response: "Classée sans réponse",
  undelivered: "Non transmise (erreur)",
} as const;
export type Status = keyof typeof statuses;

/** Statuses where something may still happen. */
export const openStatuses: readonly Status[] = [
  "sent",
  "in_progress",
  "on_hold",
  "offer",
];
export const isOpen = (status: Status) => openStatuses.includes(status);

export const eventKinds = {
  acknowledged: "Accusé de réception",
  reply: "Réponse de l'employeur",
  invitation: "Invitation (test, entretien)",
  test: "Test",
  interview: "Entretien",
  followup: "Relance de ma part",
  message: "Échange",
  offer: "Offre",
  rejection: "Refus",
  undelivered: "Non remise (erreur d'envoi)",
  note: "Note",
} as const;
export type EventKind = keyof typeof eventKinds;

/** The first of these events is the employer's response (an acknowledgment is not one). */
const responseKinds: readonly EventKind[] = [
  "reply",
  "invitation",
  "test",
  "interview",
  "offer",
  "rejection",
];

/** Adding one of these events as the latest step moves the application to this status. */
export const statusAfterEvent: Partial<Record<EventKind, Status>> = {
  invitation: "in_progress",
  test: "in_progress",
  interview: "in_progress",
  offer: "offer",
  rejection: "rejected",
  undelivered: "undelivered",
};

export const activityKinds = {
  forem: "Le Forem (inscription, convocation, entretien)",
  session: "Séance d'information, salon de l'emploi",
  training: "Formation",
  test: "Test, évaluation",
  contact: "Contact avec un recruteur, réseau",
  other: "Autre démarche",
} as const;
export type ActivityKind = keyof typeof activityKinds;

/** Suggestions for the "channel" field. Anything else can be typed. */
export const channelSuggestions = [
  "Site de l'entreprise",
  "Email",
  "Indeed",
  "LinkedIn",
  "Le Forem",
  "Workday",
  "Guide Social",
  "Jobat",
  "StepStone",
  "ICTjob",
  "Site de l'agence",
  "Téléphone",
  "En personne",
];

// ── Records ─────────────────────────────────────────────────────────────────

/** One dated step in an application: acknowledgment, test, interview, refusal… */
export interface TimelineEvent {
  date: FuzzyDate;
  kind: EventKind;
  note?: string;
}

export interface Application {
  /** Sequential number, never reused (shown as "n° 7"). */
  id: number;
  /** When it was sent, or when the recruiter first got in touch for an approach. */
  date: FuzzyDate;
  /** Who the application went to: the employer, or the agency when the employer is unknown. */
  company: string;
  /** Empty for an open spontaneous application. */
  position?: string;
  location?: string;
  kind: ApplicationKind;
  /** How it was sent: company site, Indeed, email, Workday… */
  channel?: string;
  /** Job reference number or link to the offer. */
  reference?: string;
  contact?: string;
  status: Status;
  /** Kept in date order. */
  events: TimelineEvent[];
  /** CV variant id and cover letter id sent (see `npm run doc -- list`). */
  cv?: string;
  letter?: string;
  /** Date to follow up or get back in touch (can be a month: "2026-12"). */
  remind?: FuzzyDate;
  notes?: string;
  /** Something still to check or complete. Shown highlighted, never in the report. */
  verify?: string;
}

/** Any other job-search step: Forem appointments, training, recruiter contacts… */
export interface Activity {
  id: number;
  date: FuzzyDate;
  kind: ActivityKind;
  organisation: string;
  title: string;
  detail?: string;
  outcome?: string;
  verify?: string;
}

export interface Owner {
  name: string;
  /** Line under the name on the report, e.g. degree and Forem registration date. */
  intro?: string;
  /** Default start of the report period (e.g. the Forem registration date). */
  since?: FuzzyDate;
}

export interface JobSearch {
  version: 1;
  owner: Owner;
  applications: Application[];
  activities: Activity[];
}

export const emptyJobSearch = (): JobSearch => ({
  version: 1,
  owner: { name: "" },
  applications: [],
  activities: [],
});

// ── Validation (on every read and before every write) ───────────────────────

export class DataError extends Error {}

function check(
  condition: unknown,
  where: string,
  message: string,
): asserts condition {
  if (!condition) throw new DataError(`${where}: ${message}`);
}

const optionalText = (value: unknown) =>
  value === undefined || typeof value === "string";
const requiredText = (value: unknown) =>
  typeof value === "string" && value.trim() !== "";
const optionalDate = (value: unknown) =>
  value === undefined || isFuzzyDate(value);
const oneOf = (labels: object, value: unknown) =>
  typeof value === "string" && Object.hasOwn(labels, value);

function checkKeys(record: object, allowed: string[], where: string) {
  for (const key of Object.keys(record))
    check(allowed.includes(key), where, `unknown field \`${key}\``);
}

const dateHelp =
  'should be "2026-08-09", "2026-08" or "2026", optionally followed by "?"';

/** Throws a DataError naming the record and field when the data is not valid. */
export function validate(data: unknown): JobSearch {
  check(data && typeof data === "object", "file", "is not a JSON object");
  const d = data as JobSearch;
  checkKeys(d, ["version", "owner", "applications", "activities"], "file");
  check(d.version === 1, "version", "should be 1");
  check(d.owner && typeof d.owner === "object", "owner", "is missing");
  checkKeys(d.owner, ["name", "intro", "since"], "owner");
  check(typeof d.owner.name === "string", "owner.name", "should be text");
  check(optionalText(d.owner.intro), "owner.intro", "should be text");
  check(optionalDate(d.owner.since), "owner.since", dateHelp);
  check(Array.isArray(d.applications), "applications", "should be a list");
  check(Array.isArray(d.activities), "activities", "should be a list");

  const ids = new Set<number>();
  d.applications.forEach((a, i) => {
    const at = `applications[${i}]${a?.company ? ` (${a.company})` : ""}`;
    check(a && typeof a === "object", at, "is not an object");
    checkKeys(
      a,
      [
        "id",
        "date",
        "company",
        "position",
        "location",
        "kind",
        "channel",
        "reference",
        "contact",
        "status",
        "events",
        "cv",
        "letter",
        "remind",
        "notes",
        "verify",
      ],
      at,
    );
    check(
      Number.isInteger(a.id) && a.id > 0,
      `${at}.id`,
      "should be a positive whole number",
    );
    check(!ids.has(a.id), `${at}.id`, `${a.id} is used twice`);
    ids.add(a.id);
    check(isFuzzyDate(a.date), `${at}.date`, dateHelp);
    check(requiredText(a.company), `${at}.company`, "is required");
    check(
      oneOf(applicationKinds, a.kind),
      `${at}.kind`,
      `should be one of ${Object.keys(applicationKinds).join(", ")}`,
    );
    check(
      oneOf(statuses, a.status),
      `${at}.status`,
      `should be one of ${Object.keys(statuses).join(", ")}`,
    );
    for (const key of [
      "position",
      "location",
      "channel",
      "reference",
      "contact",
      "cv",
      "letter",
      "notes",
      "verify",
    ] as const)
      check(optionalText(a[key]), `${at}.${key}`, "should be text");
    check(optionalDate(a.remind), `${at}.remind`, dateHelp);
    check(Array.isArray(a.events), `${at}.events`, "should be a list");
    a.events.forEach((e, j) => {
      const eat = `${at}.events[${j}]`;
      check(e && typeof e === "object", eat, "is not an object");
      checkKeys(e, ["date", "kind", "note"], eat);
      check(isFuzzyDate(e.date), `${eat}.date`, dateHelp);
      check(
        oneOf(eventKinds, e.kind),
        `${eat}.kind`,
        `should be one of ${Object.keys(eventKinds).join(", ")}`,
      );
      check(optionalText(e.note), `${eat}.note`, "should be text");
    });
  });

  const activityIds = new Set<number>();
  d.activities.forEach((a, i) => {
    const at = `activities[${i}]${a?.title ? ` (${a.title})` : ""}`;
    check(a && typeof a === "object", at, "is not an object");
    checkKeys(
      a,
      [
        "id",
        "date",
        "kind",
        "organisation",
        "title",
        "detail",
        "outcome",
        "verify",
      ],
      at,
    );
    check(
      Number.isInteger(a.id) && a.id > 0,
      `${at}.id`,
      "should be a positive whole number",
    );
    check(!activityIds.has(a.id), `${at}.id`, `${a.id} is used twice`);
    activityIds.add(a.id);
    check(isFuzzyDate(a.date), `${at}.date`, dateHelp);
    check(
      oneOf(activityKinds, a.kind),
      `${at}.kind`,
      `should be one of ${Object.keys(activityKinds).join(", ")}`,
    );
    check(requiredText(a.organisation), `${at}.organisation`, "is required");
    check(requiredText(a.title), `${at}.title`, "is required");
    for (const key of ["detail", "outcome", "verify"] as const)
      check(optionalText(a[key]), `${at}.${key}`, "should be text");
  });
  return d;
}

// ── Derived facts ───────────────────────────────────────────────────────────

export const sortEvents = (events: TimelineEvent[]) =>
  [...events].sort((a, b) => compareDates(a.date, b.date));

export const acknowledgedOn = (app: Application) =>
  app.events.find((e) => e.kind === "acknowledged")?.date;

export const respondedOn = (app: Application) =>
  app.events.find((e) => responseKinds.includes(e.kind))?.date;

/** Date of the last thing that happened (the application itself or a later event). */
export const lastActivity = (app: Application) =>
  app.events.reduce(
    (latest, e) => (compareDates(e.date, latest) > 0 ? e.date : latest),
    app.date,
  );

/**
 * "Acme SA (bureau de Wavre)" and "ACME" are the same company: compare
 * names without accents, case, brackets or legal forms.
 */
export function companyKey(name: string) {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\(.*?\)/g, " ")
    .replace(
      /\b(s\.?a|n\.?v|sprl|srl|bv|asbl|vzw|sa\/nv|inc|ltd|gmbh)\b\.?/g,
      " ",
    )
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Other applications to the same company, oldest first. */
export const sameCompany = (
  app: Pick<Application, "id" | "company">,
  all: Application[],
) =>
  all
    .filter(
      (other) =>
        other.id !== app.id &&
        companyKey(other.company) === companyKey(app.company),
    )
    .sort((a, b) => compareDates(a.date, b.date) || a.id - b.id);

/** An earlier application to the same company for the same position (likely entered twice). */
export const likelyDuplicate = (
  app: Pick<Application, "id" | "company" | "position">,
  all: Application[],
) =>
  sameCompany(app, all).find(
    (other) =>
      companyKey(other.position ?? "") === companyKey(app.position ?? ""),
  );

/** Days without any news before suggesting a follow-up. */
export const FOLLOW_UP_AFTER = 21;

/** Days since the last step when an open application is waiting for news, else undefined. */
export function waitingFor(app: Application, now: FuzzyDate) {
  if (app.status !== "sent" || respondedOn(app)) return undefined;
  const days = daysBetween(lastActivity(app), now);
  return days >= FOLLOW_UP_AFTER ? days : undefined;
}

export interface Todo {
  kind: "remind" | "follow-up" | "verify";
  date?: FuzzyDate;
  text: string;
  href: string;
}

/** What needs doing: reminders that are due, applications without news, data to check. */
export function todos(data: JobSearch, now: FuzzyDate): Todo[] {
  const list: Todo[] = [];
  for (const app of data.applications) {
    const href = `/applications/${app.id}`;
    const name = `${app.company}${app.position ? ` – ${app.position}` : ""}`;
    if (app.remind && isDue(app.remind, now) && isOpen(app.status))
      list.push({ kind: "remind", date: app.remind, text: name, href });
    const days = waitingFor(app, now);
    if (days !== undefined)
      list.push({
        kind: "follow-up",
        text: `${name} : sans nouvelles depuis ${days} jours`,
        href,
      });
    if (app.verify)
      list.push({ kind: "verify", text: `${name} : ${app.verify}`, href });
  }
  for (const act of data.activities)
    if (act.verify)
      list.push({
        kind: "verify",
        text: `${act.organisation} – ${act.title} : ${act.verify}`,
        href: `/activities/${act.id}/edit`,
      });
  return list.sort((a, b) =>
    a.date && b.date ? compareDates(a.date, b.date) : 0,
  );
}

/** Planned steps: activities and application events dated after today. */
export function upcoming(data: JobSearch, now: FuzzyDate) {
  const items: { date: FuzzyDate; text: string; href: string }[] = [];
  for (const act of data.activities)
    if (compareDates(act.date, now) > 0)
      items.push({
        date: act.date,
        text: `${act.organisation} – ${act.title}`,
        href: `/activities/${act.id}/edit`,
      });
  for (const app of data.applications)
    for (const e of app.events)
      if (compareDates(e.date, now) > 0)
        items.push({
          date: e.date,
          text: `${eventKinds[e.kind]} – ${app.company}${e.note ? ` : ${e.note}` : ""}`,
          href: `/applications/${app.id}`,
        });
  return items.sort((a, b) => compareDates(a.date, b.date));
}

export interface Period {
  from?: FuzzyDate;
  to?: FuzzyDate;
}

export function inPeriod(data: JobSearch, period: Period) {
  const byDate = <T extends { date: FuzzyDate; id: number }>(list: T[]) =>
    list
      .filter((item) => inRange(item.date, period.from, period.to))
      .sort((a, b) => compareDates(a.date, b.date) || a.id - b.id);
  return {
    applications: byDate(data.applications),
    activities: byDate(data.activities),
  };
}

export function totals(applications: Application[], activities: Activity[]) {
  const count = (test: (a: Application) => boolean) =>
    applications.filter(test).length;
  return {
    applications: applications.length,
    byKind: Object.fromEntries(
      Object.keys(applicationKinds).map((k) => [k, count((a) => a.kind === k)]),
    ) as Record<ApplicationKind, number>,
    waiting: count((a) => a.status === "sent" || a.status === "on_hold"),
    inProgress: count(
      (a) => a.status === "in_progress" || a.status === "offer",
    ),
    withInterview: count((a) =>
      a.events.some((e) => e.kind === "test" || e.kind === "interview"),
    ),
    rejected: count((a) => a.status === "rejected"),
    undelivered: count((a) => a.status === "undelivered"),
    answered: count((a) => respondedOn(a) !== undefined),
    activities: activities.length,
  };
}

/** Next free number. Numbers of deleted records are not reused. */
export const nextId = (records: { id: number }[]) =>
  records.reduce((max, r) => Math.max(max, r.id), 0) + 1;

/** Short label of the type and channel: "Offre · Indeed". */
export function kindAndChannel(app: Application) {
  const short: Record<ApplicationKind, string> = {
    offer: "Offre",
    spontaneous: "Spontanée",
    agency: "Agence",
    inbound: "Approche",
  };
  return [short[app.kind], app.channel].filter(Boolean).join(" · ");
}
