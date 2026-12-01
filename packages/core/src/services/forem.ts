/**
 * Official Forem report builder (strictly in French):
 * - Excludes drafts, archived, deleted records, private notes, offerText, and verify flags.
 * - Produces structured report data, per-week breakdown, dependency-free XLSX (3 sheets),
 *   and a Forem Proof Bundle ZIP (report PDF + XLSX + period evidence files + manifest).
 */
import { asc, isNull } from "drizzle-orm";
import {
  type DatePeriod,
  type DatePrecision,
  exactDateToUtc,
  formatFuzzyDate,
  formatPeriodFr,
  fuzzyDateBounds,
  isoWeekInfo,
  overlapsPeriod,
  todayBrussels,
} from "../dates";
import type { HubContext } from "../db/client";
import {
  type ActivityKind,
  type ApplicationKind,
  type ApplicationStatus,
  activities,
  applications,
  companies,
  contacts,
  type DocumentProvenance,
  type EventKind,
  events,
  evidence,
  sentAttachments,
  settings,
} from "../db/schema";
import { readStoredBinaryFile, sanitizeFilename } from "../files";
import { type Cell, writeXlsx } from "../xlsx";
import { createZip, type ZipEntry } from "../zip";

export const FOREM_UNCERTAIN_NOTE =
  "Les dates suivies de « ? » sont approximatives.";

export const FOREM_APPLICATION_KIND_FR: Record<ApplicationKind, string> = {
  offer: "Réponse à une offre",
  spontaneous: "Candidature spontanée",
  agency: "Via une agence",
  inbound: "Contact entrant",
};

export const FOREM_STATUS_FR: Record<ApplicationStatus, string> = {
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

export const FOREM_EVENT_KIND_FR: Record<EventKind, string> = {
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

export const FOREM_ACTIVITY_KIND_FR: Record<ActivityKind, string> = {
  forem: "Forem",
  session: "Séance d'information",
  training: "Formation",
  test: "Test / évaluation",
  contact: "Contact réseau / recruteur",
  other: "Autre démarche",
};

export interface ForemReportApplicationRow {
  id: number;
  number: number;
  date: string;
  datePrecision: DatePrecision;
  dateUncertain: boolean;
  dateFormatted: string;
  company: string;
  location: string;
  contact: string;
  position: string;
  kind: string;
  channel: string;
  reference: string;
  acknowledged?: { date: string; precision: DatePrecision; uncertain: boolean };
  acknowledgedFormatted: string;
  responded?: { date: string; precision: DatePrecision; uncertain: boolean };
  respondedFormatted: string;
  statusKey: ApplicationStatus;
  status: string;
  timeline: string[];
}

export interface ForemReportActivityRow {
  id: number;
  date: string;
  datePrecision: DatePrecision;
  dateUncertain: boolean;
  dateFormatted: string;
  kind: string;
  organisation: string;
  title: string;
  detail: string;
  outcome: string;
}

export interface ForemWeeklyBreakdown {
  week: string;
  label: string;
  applications: number;
  activities: number;
}

export interface ForemReport {
  owner: { name: string; intro: string };
  period: DatePeriod;
  periodText: string;
  generated: string;
  generatedFormatted: string;
  summary: string[];
  weekly: ForemWeeklyBreakdown[];
  applications: ForemReportApplicationRow[];
  activities: ForemReportActivityRow[];
  hasUncertainDates: boolean;
}

const RESPONSE_EVENT_KINDS = new Set<EventKind>([
  "reply",
  "invitation",
  "test",
  "interview",
  "offer",
  "rejection",
]);

const INTERVIEW_EVENT_KINDS = new Set<EventKind>([
  "invitation",
  "test",
  "interview",
]);

export function defaultForemPeriod(
  ctx: HubContext,
  today: string = todayBrussels(),
): DatePeriod {
  const s = ctx.db.select().from(settings).get();
  if (s?.ownerSince && /^\d{4}-\d{2}-\d{2}$/.test(s.ownerSince)) {
    return { from: s.ownerSince, to: today };
  }
  const earliestApp = ctx.db
    .select({ date: applications.date })
    .from(applications)
    .where(isNull(applications.deletedAt))
    .orderBy(asc(applications.date))
    .get();
  const from =
    earliestApp && /^\d{4}-\d{2}-\d{2}$/.test(earliestApp.date)
      ? earliestApp.date
      : `${today.slice(0, 4)}-01-01`;
  return { from, to: today };
}

export function buildForemReport(
  ctx: HubContext,
  period: DatePeriod = defaultForemPeriod(ctx),
  generated: string = todayBrussels(),
): ForemReport {
  const s = ctx.db.select().from(settings).get();
  const owner = {
    name: s?.ownerName ?? "Simon Fontaine",
    intro: s?.ownerIntro ?? "",
  };

  const companyMap = new Map(
    ctx.db
      .select()
      .from(companies)
      .all()
      .map((c) => [c.id, c]),
  );
  const contactMap = new Map(
    ctx.db
      .select()
      .from(contacts)
      .all()
      .map((c) => [c.id, c]),
  );

  const allEvents = ctx.db
    .select()
    .from(events)
    .where(isNull(events.deletedAt))
    .orderBy(asc(events.date), asc(events.id))
    .all();
  const eventsByApp = new Map<number, typeof allEvents>();
  for (const ev of allEvents) {
    const list = eventsByApp.get(ev.applicationId) ?? [];
    list.push(ev);
    eventsByApp.set(ev.applicationId, list);
  }

  // Strictly exclude drafts, archived, and soft-deleted applications.
  const rawApps = ctx.db
    .select()
    .from(applications)
    .where(isNull(applications.deletedAt))
    .orderBy(asc(applications.date), asc(applications.id))
    .all()
    .filter(
      (a) =>
        !a.archivedAt &&
        a.status !== "draft" &&
        overlapsPeriod(a.date, a.datePrecision, period),
    );

  // Strictly exclude archived and soft-deleted activities.
  const rawActivities = ctx.db
    .select()
    .from(activities)
    .where(isNull(activities.deletedAt))
    .orderBy(asc(activities.date), asc(activities.id))
    .all()
    .filter(
      (a) => !a.archivedAt && overlapsPeriod(a.date, a.datePrecision, period),
    );

  let hasUncertainDates = false;
  const weekBuckets = new Map<
    string,
    { label: string; applications: number; activities: number }
  >();
  const bumpWeek = (
    date: string,
    precision: DatePrecision,
    field: "applications" | "activities",
  ) => {
    const startDay = fuzzyDateBounds(date, precision).start;
    const info = isoWeekInfo(startDay);
    const entry = weekBuckets.get(info.week) ?? {
      label: info.labelFr,
      applications: 0,
      activities: 0,
    };
    entry[field]++;
    weekBuckets.set(info.week, entry);
  };

  let withResponse = 0;
  let withInterview = 0;
  const kindCounts = new Map<ApplicationKind, number>();
  const statusCounts = new Map<ApplicationStatus, number>();

  const appRows: ForemReportApplicationRow[] = rawApps.map((app, index) => {
    if (app.dateUncertain) hasUncertainDates = true;
    bumpWeek(app.date, app.datePrecision, "applications");
    kindCounts.set(app.kind, (kindCounts.get(app.kind) ?? 0) + 1);
    statusCounts.set(app.status, (statusCounts.get(app.status) ?? 0) + 1);

    const appEvents = eventsByApp.get(app.id) ?? [];
    const ack = appEvents.find((e) => e.kind === "acknowledged");
    const resp = appEvents.find((e) => RESPONSE_EVENT_KINDS.has(e.kind));
    if (resp) withResponse++;
    if (appEvents.some((e) => INTERVIEW_EVENT_KINDS.has(e.kind))) {
      withInterview++;
    }

    const timeline = appEvents.map((e) => {
      if (e.dateUncertain) hasUncertainDates = true;
      const dStr = formatFuzzyDate(e.date, e.datePrecision, e.dateUncertain);
      const timeLoc = [e.time, e.location].filter(Boolean).join(", ");
      const head = timeLoc
        ? `${dStr} (${timeLoc}) : ${FOREM_EVENT_KIND_FR[e.kind]}`
        : `${dStr} : ${FOREM_EVENT_KIND_FR[e.kind]}`;
      return e.note ? `${head} – ${e.note}` : head;
    });

    const company = companyMap.get(app.companyId);
    const contact = app.contactId ? contactMap.get(app.contactId) : undefined;
    const contactDisplay = contact
      ? contact.role
        ? `${contact.name} (${contact.role})`
        : contact.name
      : "";

    return {
      id: app.id,
      number: index + 1,
      date: app.date,
      datePrecision: app.datePrecision,
      dateUncertain: app.dateUncertain,
      dateFormatted: formatFuzzyDate(
        app.date,
        app.datePrecision,
        app.dateUncertain,
      ),
      company: company?.name ?? "",
      location: app.location ?? "",
      contact: contactDisplay,
      position: app.position,
      kind: FOREM_APPLICATION_KIND_FR[app.kind],
      channel: app.channel ?? "",
      reference: app.reference ?? app.offerUrl ?? "",
      acknowledged: ack
        ? {
            date: ack.date,
            precision: ack.datePrecision,
            uncertain: ack.dateUncertain,
          }
        : undefined,
      acknowledgedFormatted: ack
        ? formatFuzzyDate(ack.date, ack.datePrecision, ack.dateUncertain)
        : "",
      responded: resp
        ? {
            date: resp.date,
            precision: resp.datePrecision,
            uncertain: resp.dateUncertain,
          }
        : undefined,
      respondedFormatted: resp
        ? formatFuzzyDate(resp.date, resp.datePrecision, resp.dateUncertain)
        : "",
      statusKey: app.status,
      status: FOREM_STATUS_FR[app.status],
      timeline,
    };
  });

  const activityRows: ForemReportActivityRow[] = rawActivities.map((act) => {
    if (act.dateUncertain) hasUncertainDates = true;
    bumpWeek(act.date, act.datePrecision, "activities");
    return {
      id: act.id,
      date: act.date,
      datePrecision: act.datePrecision,
      dateUncertain: act.dateUncertain,
      dateFormatted: formatFuzzyDate(
        act.date,
        act.datePrecision,
        act.dateUncertain,
      ),
      kind: FOREM_ACTIVITY_KIND_FR[act.kind],
      organisation: act.organisation,
      title: act.title,
      detail: act.detail ?? "",
      outcome: act.outcome ?? "",
    };
  });

  const plural = (n: number, one: string, many: string) =>
    `${n} ${n > 1 ? many : one}`;

  const kindParts = (
    ["offer", "spontaneous", "agency", "inbound"] as ApplicationKind[]
  )
    .filter((k) => (kindCounts.get(k) ?? 0) > 0)
    .map(
      (k) =>
        `${FOREM_APPLICATION_KIND_FR[k].toLowerCase()} : ${kindCounts.get(k)}`,
    );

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
    .filter(([k]) => (statusCounts.get(k) ?? 0) > 0)
    .map(([k, one, many]) => plural(statusCounts.get(k) ?? 0, one, many));

  const summary: string[] = [
    `${plural(appRows.length, "candidature", "candidatures")}${kindParts.length ? ` (${kindParts.join(", ")})` : ""}`,
  ];
  if (appRows.length > 0) {
    summary.push(
      `${plural(withResponse, "réponse reçue", "réponses reçues")} de l'employeur${
        withInterview > 0
          ? `, dont ${plural(withInterview, "candidature", "candidatures")} avec test ou entretien`
          : ""
      }`,
    );
    if (statusParts.length > 0) {
      summary.push(`Statut actuel : ${statusParts.join(", ")}`);
    }
  }
  if (activityRows.length > 0) {
    summary.push(
      plural(activityRows.length, "autre démarche", "autres démarches"),
    );
  }

  const weekly: ForemWeeklyBreakdown[] = [...weekBuckets.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([week, bucket]) => ({
      week,
      label: bucket.label,
      applications: bucket.applications,
      activities: bucket.activities,
    }));

  return {
    owner,
    period,
    periodText: formatPeriodFr(period),
    generated,
    generatedFormatted: formatFuzzyDate(generated, "day"),
    summary,
    weekly,
    applications: appRows,
    activities: activityRows,
    hasUncertainDates,
  };
}

/** Convert `ForemReport` into the exact prop shape consumed by `@portfolio/documents`'s `ForemReportTemplate`. */
export function toForemPdfData(report: ForemReport, includeWeekly = true) {
  return {
    owner: report.owner,
    periodText: report.periodText,
    generatedFormatted: report.generatedFormatted,
    summary: report.summary,
    weekly: includeWeekly
      ? report.weekly.map((w) => ({
          week: w.label,
          applications: w.applications,
          activities: w.activities,
        }))
      : undefined,
    applications: report.applications.map((r) => ({
      number: r.number,
      date: r.date,
      dateFormatted: r.dateFormatted,
      company: r.company,
      location: r.location,
      contact: r.contact,
      position: r.position,
      kind: r.kind,
      channel: r.channel,
      reference: r.reference,
      acknowledgedFormatted: r.acknowledgedFormatted || undefined,
      respondedFormatted: r.respondedFormatted || undefined,
      status: r.status,
      timeline: r.timeline,
    })),
    activities: report.activities.map((r) => ({
      dateFormatted: r.dateFormatted,
      kind: r.kind,
      organisation: r.organisation,
      title: r.title,
      detail: r.detail,
      outcome: r.outcome,
    })),
    uncertainNote: report.hasUncertainDates ? FOREM_UNCERTAIN_NOTE : undefined,
  };
}

function excelDateCell(
  date?: string,
  precision: DatePrecision = "day",
  uncertain = false,
): Cell {
  if (!date) return "";
  const exact = exactDateToUtc(date, precision, uncertain);
  return exact ?? formatFuzzyDate(date, precision, uncertain);
}

/** Dependency-free 3-sheet Forem Excel workbook (`Candidatures`, `Autres démarches`, `Par semaine`). */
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
    ...(report.hasUncertainDates ? [FOREM_UNCERTAIN_NOTE] : []),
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
        excelDateCell(r.date, r.datePrecision, r.dateUncertain),
        r.company,
        r.location,
        r.position,
        r.kind,
        r.channel,
        r.reference,
        r.contact,
        r.acknowledged
          ? excelDateCell(
              r.acknowledged.date,
              r.acknowledged.precision,
              r.acknowledged.uncertain,
            )
          : "",
        r.responded
          ? excelDateCell(
              r.responded.date,
              r.responded.precision,
              r.responded.uncertain,
            )
          : "",
        r.status,
        r.timeline.join("\n"),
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
      rows: report.activities.map((r) => [
        excelDateCell(r.date, r.datePrecision, r.dateUncertain),
        r.kind,
        r.organisation,
        r.title,
        r.detail,
        r.outcome,
      ]),
    },
    {
      name: "Par semaine",
      heading: heading.slice(0, 2),
      columns: [
        { header: "Semaine", width: 34 },
        { header: "Candidatures", width: 15 },
        { header: "Autres démarches", width: 18 },
      ],
      rows: report.weekly.map((w) => [w.label, w.applications, w.activities]),
    },
  ]);
}

/**
 * Assemble a Forem Proof Bundle ZIP containing:
 * - `Releve_demarches_<from>_au_<to>.pdf`
 * - `Suivi_candidatures_<from>_au_<to>.xlsx`
 * - Sent documents per application in the period: prefers `original` files when
 *   available; otherwise includes `reconstructed` files with `_RECONSTITUE` in
 *   their filename and explicit provenance recorded in `manifest.json`.
 * - Every non-deleted `evidence` attachment linked to applications or activities in the period.
 * - `manifest.json` listing all included files, provenance, and SHA-256 digests.
 */
export function buildForemProofBundleZip(
  ctx: HubContext,
  report: ForemReport,
  reportPdf: Buffer,
): Buffer {
  const periodSlug = `${report.period.from}_au_${report.period.to}`;
  const xlsxBuf = buildForemXlsx(report);

  const entries: ZipEntry[] = [
    { name: `Releve_demarches_${periodSlug}.pdf`, data: reportPdf },
    { name: `Suivi_candidatures_${periodSlug}.xlsx`, data: xlsxBuf },
  ];

  const appIdToRow = new Map(report.applications.map((a) => [a.id, a]));
  const actIdToRow = new Map(report.activities.map((a) => [a.id, a]));

  const manifestSentDocs: {
    archivePath: string;
    applicationNumber: number;
    company: string;
    kind: string;
    label: string;
    provenance: DocumentProvenance;
    provenanceSource: string | null;
    sha256: string;
    sizeBytes: number;
  }[] = [];

  // 1. Sent documents: prefer originals over reconstructed per (applicationId, kind).
  const allSent = ctx.db
    .select()
    .from(sentAttachments)
    .orderBy(asc(sentAttachments.id))
    .all();

  const sentByAppKind = new Map<string, typeof allSent>();
  for (const att of allSent) {
    if (!appIdToRow.has(att.applicationId)) continue;
    if (!att.fileRelPath || !att.fileSha256 || att.provenance === "missing") {
      continue;
    }
    const key = `${att.applicationId}:${att.kind}`;
    const list = sentByAppKind.get(key) ?? [];
    list.push(att);
    sentByAppKind.set(key, list);
  }

  for (const [, list] of sentByAppKind) {
    const originals = list.filter((a) => a.provenance === "original");
    const chosen = originals.length > 0 ? originals : list;
    for (const att of chosen) {
      const row = appIdToRow.get(att.applicationId);
      if (!row || !att.fileRelPath || !att.fileSha256) continue;
      const companySlug = sanitizeFilename(row.company);
      const num = String(row.number).padStart(2, "0");
      const safeLabel = sanitizeFilename(att.label);
      const finalName =
        att.provenance === "reconstructed"
          ? safeLabel.replace(/(\.[^.]+)$/, "_RECONSTITUE$1")
          : safeLabel;
      const archivePath = `documents_envoyes/${num}-${companySlug}/${finalName}`;
      const bytes = readStoredBinaryFile(ctx.dataDir, att.fileRelPath);
      entries.push({ name: archivePath, data: bytes });
      manifestSentDocs.push({
        archivePath,
        applicationNumber: row.number,
        company: row.company,
        kind: att.kind,
        label: att.label,
        provenance: att.provenance,
        provenanceSource: att.provenanceSource,
        sha256: att.fileSha256,
        sizeBytes: bytes.length,
      });
    }
  }

  // 2. Evidence files linked to applications or activities in the period.
  const allEvidence = ctx.db
    .select()
    .from(evidence)
    .where(isNull(evidence.deletedAt))
    .orderBy(asc(evidence.id))
    .all();

  const manifestFiles: {
    archivePath: string;
    label: string;
    sha256: string;
    sizeBytes: number;
  }[] = [];

  for (const item of allEvidence) {
    let prefix: string | null = null;
    if (item.applicationId && appIdToRow.has(item.applicationId)) {
      const row = appIdToRow.get(item.applicationId);
      const companySlug = sanitizeFilename(row?.company ?? "entreprise");
      const num = String(row?.number ?? 0).padStart(2, "0");
      prefix = `preuves/candidatures/${num}-${companySlug}`;
    } else if (item.activityId && actIdToRow.has(item.activityId)) {
      const row = actIdToRow.get(item.activityId);
      const orgSlug = sanitizeFilename(row?.organisation ?? "demarche");
      prefix = `preuves/demarches/${row?.date ?? "date"}-${orgSlug}`;
    }
    if (!prefix) continue;

    const bytes = readStoredBinaryFile(ctx.dataDir, item.fileRelPath);
    const archivePath = `${prefix}/${item.id}-${sanitizeFilename(item.originalFilename)}`;
    entries.push({ name: archivePath, data: bytes });
    manifestFiles.push({
      archivePath,
      label: item.label,
      sha256: item.fileSha256,
      sizeBytes: item.sizeBytes,
    });
  }

  const reconstructedCount = manifestSentDocs.filter(
    (d) => d.provenance === "reconstructed",
  ).length;

  entries.push({
    name: "manifest.json",
    data: Buffer.from(
      `${JSON.stringify(
        {
          period: report.period,
          generated: report.generated,
          applicationCount: report.applications.length,
          activityCount: report.activities.length,
          note:
            reconstructedCount > 0
              ? `${reconstructedCount} document(s) reconstitué(s) inclus (marqués _RECONSTITUE) faute d'original archivé.`
              : "Tous les documents envoyés inclus sont des originaux vérifiés.",
          sentDocuments: manifestSentDocs,
          evidenceFiles: manifestFiles,
        },
        null,
        2,
      )}\n`,
      "utf8",
    ),
  });

  return createZip(entries);
}
