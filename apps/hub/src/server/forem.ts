/**
 * The Forem report: every application sent and every other action in a
 * period, in French. Drafts, deleted records and private notes are never
 * included. Same data for the PDF, the Excel file and the on-screen preview.
 */
import { asc, isNull } from "drizzle-orm";
import type { ForemReportData } from "../documents/templates/forem-report-template";
import {
  type DatePeriod,
  dateBounds,
  exactDateToUtc,
  formatDate,
  formatPeriodFr,
  overlapsPeriod,
  todayBrussels,
} from "./dates";
import type { HubContext } from "./db";
import {
  type ActivityKind,
  type ApplicationKind,
  type ApplicationStatus,
  activities,
  applications,
  type EventKind,
  type EventRow,
  events,
  settings,
} from "./schema";
import { type Cell, writeXlsx } from "./xlsx";

export const KIND_FR: Record<ApplicationKind, string> = {
  offer: "Réponse à une offre",
  spontaneous: "Candidature spontanée",
  agency: "Via une agence",
  inbound: "Contact entrant",
};

export const STATUS_FR: Record<ApplicationStatus, string> = {
  draft: "Brouillon",
  sent: "Envoyée, en attente",
  in_progress: "En cours",
  on_hold: "En suspens",
  offer: "Offre reçue",
  accepted: "Acceptée",
  rejected: "Refusée",
  declined: "Déclinée",
  withdrawn: "Retirée",
  no_response: "Classée sans réponse",
  undelivered: "Non transmise (erreur)",
};

export const EVENT_FR: Record<EventKind, string> = {
  acknowledged: "Accusé de réception",
  reply: "Réponse de l'employeur",
  invitation: "Invitation (test, entretien)",
  test: "Test technique / épreuve",
  interview: "Entretien",
  followup: "Relance",
  message: "Échange",
  offer: "Offre d'emploi",
  rejection: "Refus",
  withdrawal: "Désistement",
  undelivered: "Non remise (erreur d'envoi)",
  note: "Note",
};

export const ACTIVITY_FR: Record<ActivityKind, string> = {
  forem: "Forem",
  session: "Séance d'information",
  training: "Formation",
  test: "Test / évaluation",
  contact: "Contact réseau / recruteur",
  other: "Autre démarche",
};

/** Replies from the employer (an acknowledgement or my own messages are not). */
const RESPONSE_KINDS = new Set<EventKind>([
  "reply",
  "invitation",
  "test",
  "interview",
  "offer",
  "rejection",
]);
const INTERVIEW_KINDS = new Set<EventKind>(["invitation", "test", "interview"]);

/** From the Forem registration date (or the first application) to today. */
export function defaultPeriod(
  ctx: HubContext,
  today = todayBrussels(),
): DatePeriod {
  const s = ctx.db.select().from(settings).get();
  if (s?.foremRegisteredOn && /^\d{4}-\d{2}-\d{2}$/.test(s.foremRegisteredOn))
    return { from: s.foremRegisteredOn, to: today };
  const first = ctx.db
    .select({ date: applications.date })
    .from(applications)
    .where(isNull(applications.deletedAt))
    .orderBy(asc(applications.date))
    .get();
  return {
    from: first ? dateBounds(first.date).start : `${today.slice(0, 4)}-01-01`,
    to: today,
  };
}

export interface ForemReport extends ForemReportData {
  period: DatePeriod;
  applications: (ForemReportData["applications"][number] & {
    acknowledged?: string;
    responded?: string;
  })[];
  activities: (ForemReportData["activities"][number] & { date: string })[];
}

const plural = (n: number, one: string, many: string) =>
  `${n} ${n > 1 ? many : one}`;

function timelineLine(e: EventRow) {
  const when = [
    formatDate(e.date),
    [e.time, e.location].filter(Boolean).join(", "),
  ]
    .filter(Boolean)
    .join(" (")
    .concat(e.time || e.location ? ")" : "");
  const head = `${when} : ${EVENT_FR[e.kind]}`;
  return e.note ? `${head} – ${e.note}` : head;
}

export function buildForemReport(
  ctx: HubContext,
  period: DatePeriod = defaultPeriod(ctx),
  generated = todayBrussels(),
): ForemReport {
  const s = ctx.db.select().from(settings).get();
  const timelines = new Map<number, EventRow[]>();
  for (const e of ctx.db
    .select()
    .from(events)
    .where(isNull(events.deletedAt))
    .orderBy(asc(events.date), asc(events.id))
    .all()) {
    if (e.date > generated) continue; // planned, not happened yet
    timelines.set(e.applicationId, [
      ...(timelines.get(e.applicationId) ?? []),
      e,
    ]);
  }

  const apps = ctx.db
    .select()
    .from(applications)
    .where(isNull(applications.deletedAt))
    .orderBy(asc(applications.date), asc(applications.id))
    .all()
    .filter((a) => a.status !== "draft" && overlapsPeriod(a.date, period));

  const acts = ctx.db
    .select()
    .from(activities)
    .where(isNull(activities.deletedAt))
    .orderBy(asc(activities.date), asc(activities.id))
    .all()
    .filter((a) => overlapsPeriod(a.date, period));

  let withResponse = 0;
  let withInterview = 0;
  const kinds = new Map<ApplicationKind, number>();
  const statuses = new Map<ApplicationStatus, number>();

  const appRows = apps.map((app, index) => {
    const timeline = timelines.get(app.id) ?? [];
    const ack = timeline.find((e) => e.kind === "acknowledged");
    const resp = timeline.find((e) => RESPONSE_KINDS.has(e.kind));
    if (resp) withResponse++;
    if (timeline.some((e) => INTERVIEW_KINDS.has(e.kind))) withInterview++;
    kinds.set(app.kind, (kinds.get(app.kind) ?? 0) + 1);
    statuses.set(app.status, (statuses.get(app.status) ?? 0) + 1);
    return {
      number: index + 1,
      date: app.date,
      dateFormatted: formatDate(app.date),
      company: app.company,
      location: app.location ?? "",
      contact: app.contact ?? "",
      position: app.position,
      kind: KIND_FR[app.kind],
      channel: app.channel ?? "",
      reference: app.reference ?? app.offerUrl ?? "",
      acknowledged: ack?.date,
      acknowledgedFormatted: ack ? formatDate(ack.date) : undefined,
      responded: resp?.date,
      respondedFormatted: resp ? formatDate(resp.date) : undefined,
      status: STATUS_FR[app.status],
      timeline: timeline.map(timelineLine),
    };
  });

  const actRows = acts.map((a) => ({
    date: a.date,
    dateFormatted: formatDate(a.date),
    kind: ACTIVITY_FR[a.kind],
    organisation: a.organisation,
    title: a.title,
    detail: a.detail ?? "",
    outcome: a.outcome ?? "",
  }));

  const kindParts = (Object.keys(KIND_FR) as ApplicationKind[])
    .filter((k) => kinds.get(k))
    .map((k) => `${KIND_FR[k].toLowerCase()} : ${kinds.get(k)}`);
  const statusOrder: [ApplicationStatus, string, string][] = [
    ["in_progress", "en cours", "en cours"],
    ["sent", "en attente de réponse", "en attente de réponse"],
    ["on_hold", "en suspens (à recontacter)", "en suspens (à recontacter)"],
    ["offer", "offre reçue", "offres reçues"],
    ["accepted", "acceptée", "acceptées"],
    ["rejected", "refusée", "refusées"],
    ["declined", "déclinée", "déclinées"],
    ["withdrawn", "retirée", "retirées"],
    ["no_response", "classée sans réponse", "classées sans réponse"],
    [
      "undelivered",
      "non transmise (erreur technique)",
      "non transmises (erreur technique)",
    ],
  ];
  const statusParts = statusOrder
    .filter(([k]) => statuses.get(k))
    .map(([k, one, many]) => plural(statuses.get(k) ?? 0, one, many));

  const summary = [
    `${plural(appRows.length, "candidature", "candidatures")}${kindParts.length ? ` (${kindParts.join(", ")})` : ""}`,
  ];
  if (appRows.length) {
    summary.push(
      `${plural(withResponse, "réponse reçue", "réponses reçues")} de l'employeur${
        withInterview
          ? `, dont ${plural(withInterview, "candidature", "candidatures")} avec test ou entretien`
          : ""
      }`,
    );
    if (statusParts.length)
      summary.push(`Statut actuel : ${statusParts.join(", ")}`);
  }
  if (actRows.length)
    summary.push(plural(actRows.length, "autre démarche", "autres démarches"));

  return {
    owner: { name: s?.ownerName ?? "", intro: s?.ownerIntro ?? "" },
    period,
    periodText: formatPeriodFr(period),
    generatedFormatted: formatDate(generated),
    summary,
    applications: appRows,
    activities: actRows,
  };
}

const dateCell = (value?: string): Cell =>
  value ? (exactDateToUtc(value) ?? formatDate(value)) : "";

/** Two sheets: applications and other actions, A4 landscape, ready to print. */
export function buildForemXlsx(report: ForemReport): Buffer {
  const heading = [
    `Suivi de la recherche d'emploi – ${report.owner.name}`,
    [
      report.owner.intro,
      `période ${report.periodText}`,
      `établi le ${report.generatedFormatted}`,
    ]
      .filter(Boolean)
      .join(" – "),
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
      rows: report.applications.map((r) => [
        r.number,
        dateCell(r.date),
        r.company,
        r.location,
        r.position,
        r.kind,
        r.channel,
        r.reference,
        r.contact,
        dateCell(r.acknowledged),
        dateCell(r.responded),
        r.status,
        r.timeline.join("\n"),
      ]),
    },
    {
      name: "Autres démarches",
      heading,
      columns: [
        { header: "Date", width: 12 },
        { header: "Type", width: 24 },
        { header: "Organisme", width: 28 },
        { header: "Démarche", width: 40 },
        { header: "Détail", width: 50 },
        { header: "Suite / résultat", width: 36 },
      ],
      rows: report.activities.map((r) => [
        dateCell(r.date),
        r.kind ?? "",
        r.organisation,
        r.title,
        r.detail,
        r.outcome,
      ]),
    },
  ]);
}

export function foremFileName(period: DatePeriod, ext: "pdf" | "xlsx") {
  return `${ext === "pdf" ? "Releve_demarches" : "Suivi_candidatures"}_${period.from}_au_${period.to}.${ext}`;
}
