/** Applications, their timeline, and what needs attention today. */
import { and, asc, desc, eq, isNull } from "drizzle-orm";
import {
  daysBetween,
  isDue,
  nowIso,
  precisionOf,
  todayBrussels,
} from "./dates";
import type { HubContext } from "./db";
import { normalizeCompanyName } from "./normalize";
import {
  type ActivityKind,
  type ApplicationRow,
  type ApplicationStatus,
  activities,
  applications,
  documents,
  type EventKind,
  type EventRow,
  events,
  files,
  OPEN_STATUSES,
  settings,
} from "./schema";
import {
  type ApplicationInput,
  applicationInput,
  applicationPatch,
  eventInput,
  eventPatch,
  parsePatch,
} from "./validation";

export interface ApplicationListItem {
  id: number;
  company: string;
  position: string;
  location: string | null;
  kind: ApplicationRow["kind"];
  channel: string | null;
  status: ApplicationStatus;
  date: string;
  nextActionAt: string | null;
  nextActionNote: string | null;
  /** Latest date in the timeline (or the application date). */
  lastDate: string;
  eventsCount: number;
}

function liveEvents(ctx: HubContext) {
  return ctx.db
    .select()
    .from(events)
    .where(isNull(events.deletedAt))
    .orderBy(asc(events.date), asc(events.id))
    .all();
}

export function listApplications(ctx: HubContext): ApplicationListItem[] {
  const byApp = new Map<number, EventRow[]>();
  for (const event of liveEvents(ctx)) {
    const list = byApp.get(event.applicationId) ?? [];
    list.push(event);
    byApp.set(event.applicationId, list);
  }
  return ctx.db
    .select()
    .from(applications)
    .where(isNull(applications.deletedAt))
    .orderBy(desc(applications.date), desc(applications.id))
    .all()
    .map((app) => {
      const timeline = byApp.get(app.id) ?? [];
      const today = todayBrussels();
      const past = timeline.filter((e) => e.date <= today);
      return {
        id: app.id,
        company: app.company,
        position: app.position,
        location: app.location,
        kind: app.kind,
        channel: app.channel,
        status: app.status,
        date: app.date,
        nextActionAt: app.nextActionAt,
        nextActionNote: app.nextActionNote,
        lastDate: past.length ? past[past.length - 1].date : app.date,
        eventsCount: timeline.length,
      };
    });
}

export function getApplication(ctx: HubContext, id: number) {
  const app = ctx.db
    .select()
    .from(applications)
    .where(eq(applications.id, id))
    .get();
  if (!app || app.deletedAt) return null;
  const timeline = ctx.db
    .select()
    .from(events)
    .where(and(eq(events.applicationId, id), isNull(events.deletedAt)))
    .orderBy(asc(events.date), asc(events.id))
    .all();
  const docs = ctx.db
    .select({
      id: documents.id,
      kind: documents.kind,
      title: documents.title,
      lang: documents.lang,
      lockedAt: documents.lockedAt,
      updatedAt: documents.updatedAt,
    })
    .from(documents)
    .where(and(eq(documents.applicationId, id), isNull(documents.deletedAt)))
    .orderBy(asc(documents.kind), desc(documents.updatedAt))
    .all();
  const attached = ctx.db
    .select({
      id: files.id,
      role: files.role,
      kind: files.kind,
      label: files.label,
      filename: files.filename,
      mime: files.mime,
      size: files.size,
      hasData: files.sha256,
      provenance: files.provenance,
      provenanceNote: files.provenanceNote,
      sentAt: files.sentAt,
      documentId: files.documentId,
      createdAt: files.createdAt,
    })
    .from(files)
    .where(and(eq(files.applicationId, id), isNull(files.deletedAt)))
    .orderBy(asc(files.id))
    .all()
    .map(({ hasData, ...rest }) => ({ ...rest, hasData: Boolean(hasData) }));
  return { ...app, events: timeline, documents: docs, files: attached };
}
export type ApplicationDetail = NonNullable<ReturnType<typeof getApplication>>;

/** Earlier applications to the same company (any status), most recent first. */
export function findRepeats(
  ctx: HubContext,
  company: string,
  excludeId?: number,
) {
  const key = normalizeCompanyName(company);
  if (!key) return [];
  return listApplications(ctx)
    .filter(
      (a) => a.id !== excludeId && normalizeCompanyName(a.company) === key,
    )
    .map(({ id, company, position, date, status }) => ({
      id,
      company,
      position,
      date,
      status,
    }));
}

/** Company names already used, for autocomplete. */
export function companyNames(ctx: HubContext): string[] {
  const names = ctx.db
    .selectDistinct({ company: applications.company })
    .from(applications)
    .where(isNull(applications.deletedAt))
    .all()
    .map((r) => r.company);
  return names.sort((a, b) => a.localeCompare(b, "fr"));
}

export function createApplication(ctx: HubContext, input: ApplicationInput) {
  const data = applicationInput.parse(input);
  const now = nowIso();
  const row = ctx.db
    .insert(applications)
    .values({ ...data, createdAt: now, updatedAt: now })
    .returning({ id: applications.id })
    .get();
  return { id: row.id, repeats: findRepeats(ctx, data.company, row.id) };
}

export function updateApplication(ctx: HubContext, id: number, patch: unknown) {
  const data = parsePatch(applicationPatch, patch);
  ctx.db
    .update(applications)
    .set({ ...data, updatedAt: nowIso() })
    .where(eq(applications.id, id))
    .run();
}

export function setApplicationDeleted(
  ctx: HubContext,
  id: number,
  deleted: boolean,
) {
  ctx.db
    .update(applications)
    .set({ deletedAt: deleted ? nowIso() : null, updatedAt: nowIso() })
    .where(eq(applications.id, id))
    .run();
}

/** Status implied by a new timeline entry, when the application is still open. */
const STATUS_AFTER: Partial<Record<EventKind, ApplicationStatus>> = {
  invitation: "in_progress",
  test: "in_progress",
  interview: "in_progress",
  offer: "offer",
  rejection: "rejected",
  withdrawal: "withdrawn",
  undelivered: "undelivered",
};

export function addEvent(ctx: HubContext, input: unknown) {
  const data = eventInput.parse(input);
  const now = nowIso();
  return ctx.sqlite.transaction(() => {
    const row = ctx.db
      .insert(events)
      .values({ ...data, createdAt: now, updatedAt: now })
      .returning({ id: events.id })
      .get();
    const app = ctx.db
      .select({ status: applications.status })
      .from(applications)
      .where(eq(applications.id, data.applicationId))
      .get();
    const next = STATUS_AFTER[data.kind];
    let status: ApplicationStatus | null = null;
    if (
      app &&
      next &&
      next !== app.status &&
      OPEN_STATUSES.includes(app.status)
    ) {
      ctx.db
        .update(applications)
        .set({ status: next, updatedAt: now })
        .where(eq(applications.id, data.applicationId))
        .run();
      status = next;
    }
    return { id: row.id, status };
  })();
}

export function updateEvent(ctx: HubContext, id: number, patch: unknown) {
  const data = parsePatch(eventPatch, patch);
  ctx.db
    .update(events)
    .set({ ...data, updatedAt: nowIso() })
    .where(eq(events.id, id))
    .run();
}

export function setEventDeleted(ctx: HubContext, id: number, deleted: boolean) {
  ctx.db
    .update(events)
    .set({ deletedAt: deleted ? nowIso() : null, updatedAt: nowIso() })
    .where(eq(events.id, id))
    .run();
}

// ── Today ────────────────────────────────────────────────────────────────

const ACTIVITY_KINDS_WITH_OUTCOME: ActivityKind[] = [
  "session",
  "test",
  "training",
  "contact",
];

export interface TodayItem {
  key: string;
  href: string;
  title: string;
  detail: string;
  date: string;
}

export function getToday(ctx: HubContext, today = todayBrussels()) {
  const s = ctx.db.select().from(settings).get();
  const staleAfter = s?.staleAfterDays ?? 21;
  const apps = listApplications(ctx);
  const label = (a: ApplicationListItem) =>
    a.position ? `${a.company} — ${a.position}` : a.company;

  const due: TodayItem[] = apps
    .filter((a) => a.nextActionAt && isDue(a.nextActionAt, today))
    .map((a) => ({
      key: `due-${a.id}`,
      href: `/applications/${a.id}`,
      title: label(a),
      detail: a.nextActionNote ?? "Relance prévue",
      date: a.nextActionAt ?? "",
    }));

  const dueIds = new Set(due.map((d) => d.key.slice(4)));
  const stale: TodayItem[] = apps
    .filter(
      (a) =>
        (a.status === "sent" || a.status === "in_progress") &&
        !dueIds.has(String(a.id)) &&
        !(a.nextActionAt && !isDue(a.nextActionAt, today)) &&
        precisionOf(a.lastDate) === "day" &&
        daysBetween(a.lastDate, today) >= staleAfter,
    )
    .map((a) => ({
      key: `stale-${a.id}`,
      href: `/applications/${a.id}`,
      title: label(a),
      detail: `Sans nouvelles depuis ${daysBetween(a.lastDate, today)} jours`,
      date: a.lastDate,
    }));

  const drafts: TodayItem[] = apps
    .filter((a) => a.status === "draft")
    .map((a) => ({
      key: `draft-${a.id}`,
      href: `/applications/${a.id}`,
      title: label(a),
      detail: "À préparer et envoyer",
      date: a.date,
    }));

  const liveActivities = ctx.db
    .select()
    .from(activities)
    .where(isNull(activities.deletedAt))
    .all();

  const toComplete: TodayItem[] = liveActivities
    .filter(
      (a) =>
        a.date <= today &&
        !a.outcome &&
        ACTIVITY_KINDS_WITH_OUTCOME.includes(a.kind),
    )
    .map((a) => ({
      key: `act-${a.id}`,
      href: `/activities#activity-${a.id}`,
      title: `${a.organisation} — ${a.title}`,
      detail: "Ajouter la suite ou le résultat",
      date: a.date,
    }));

  const byId = new Map(apps.map((a) => [a.id, a]));
  const upcoming: TodayItem[] = [
    ...liveEvents(ctx)
      .filter(
        (e) =>
          byId.has(e.applicationId) &&
          (e.date > today ||
            (e.date === today &&
              (e.kind === "interview" || e.kind === "test"))),
      )
      .map((e) => {
        const app = byId.get(e.applicationId) as ApplicationListItem;
        return {
          key: `event-${e.id}`,
          href: `/applications/${app.id}`,
          title: label(app),
          detail: [e.time, e.location, e.note].filter(Boolean).join(" · "),
          date: e.date,
        };
      }),
    ...liveActivities
      .filter((a) => a.date > today)
      .map((a) => ({
        key: `act-next-${a.id}`,
        href: `/activities#activity-${a.id}`,
        title: `${a.organisation} — ${a.title}`,
        detail: a.detail ?? "",
        date: a.date,
      })),
  ].sort((a, b) => a.date.localeCompare(b.date));

  const month = today.slice(0, 7);
  return {
    today,
    due,
    stale,
    drafts,
    toComplete,
    upcoming,
    counts: {
      open: apps.filter((a) => OPEN_STATUSES.includes(a.status)).length,
      sentThisMonth: apps.filter(
        (a) => a.status !== "draft" && a.date.startsWith(month),
      ).length,
      activitiesThisMonth: liveActivities.filter((a) =>
        a.date.startsWith(month),
      ).length,
    },
  };
}
export type TodayData = ReturnType<typeof getToday>;
