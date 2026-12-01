import { and, eq, isNull } from "drizzle-orm";
import type { HubContext } from "../db/client";
import {
  activities,
  applications,
  companies,
  contacts,
  events,
} from "../db/schema";
import { buildFtsMatchQuery } from "../normalize";

export interface SearchHit {
  entityType: "application" | "activity" | "company";
  entityId: number;
  title: string;
  subtitle: string;
  snippet: string;
  rank: number;
}

function parseAliases(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === "string")
      : [];
  } catch {
    return [];
  }
}

export function deleteSearchEntry(
  ctx: HubContext,
  entityType: "application" | "activity" | "company",
  entityId: number,
): void {
  ctx.sqlite
    .prepare("DELETE FROM search_index WHERE entity_type = ? AND entity_id = ?")
    .run(entityType, entityId);
}

export function syncCompanySearch(ctx: HubContext, companyId: number): void {
  deleteSearchEntry(ctx, "company", companyId);
  const company = ctx.db
    .select()
    .from(companies)
    .where(eq(companies.id, companyId))
    .get();
  if (!company || company.deletedAt) return;

  const aliases = parseAliases(company.aliasesJson);
  const companyContacts = ctx.db
    .select()
    .from(contacts)
    .where(and(eq(contacts.companyId, companyId), isNull(contacts.deletedAt)))
    .all();

  const body = [
    ...aliases,
    company.website ?? "",
    company.notes ?? "",
    ...companyContacts.map((c) =>
      [c.name, c.role, c.email].filter(Boolean).join(" "),
    ),
  ]
    .filter(Boolean)
    .join(" ");

  ctx.sqlite
    .prepare(
      "INSERT INTO search_index (entity_type, entity_id, title, subtitle, body) VALUES (?, ?, ?, ?, ?)",
    )
    .run("company", company.id, company.name, aliases.join(", "), body);
}

export function syncApplicationSearch(
  ctx: HubContext,
  applicationId: number,
): void {
  deleteSearchEntry(ctx, "application", applicationId);
  const app = ctx.db
    .select()
    .from(applications)
    .where(eq(applications.id, applicationId))
    .get();
  if (!app || app.deletedAt) return;

  const company = ctx.db
    .select()
    .from(companies)
    .where(eq(companies.id, app.companyId))
    .get();
  const contact = app.contactId
    ? ctx.db.select().from(contacts).where(eq(contacts.id, app.contactId)).get()
    : null;
  const appEvents = ctx.db
    .select()
    .from(events)
    .where(
      and(eq(events.applicationId, applicationId), isNull(events.deletedAt)),
    )
    .all();

  const aliases = company ? parseAliases(company.aliasesJson) : [];
  const title = `${company?.name ?? ""} — ${app.position || app.kind}`.trim();
  const subtitle = [app.location, app.channel, app.status]
    .filter(Boolean)
    .join(" · ");
  const body = [
    company?.name ?? "",
    ...aliases,
    app.position,
    app.location ?? "",
    app.channel ?? "",
    app.reference ?? "",
    app.offerUrl ?? "",
    app.offerText ?? "",
    app.notes ?? "",
    app.nextActionNote ?? "",
    app.verify ?? "",
    contact?.name ?? "",
    contact?.role ?? "",
    ...appEvents.map((e) =>
      [e.kind, e.location, e.note].filter(Boolean).join(" "),
    ),
  ]
    .filter(Boolean)
    .join(" ");

  ctx.sqlite
    .prepare(
      "INSERT INTO search_index (entity_type, entity_id, title, subtitle, body) VALUES (?, ?, ?, ?, ?)",
    )
    .run("application", app.id, title, subtitle, body);
}

export function syncActivitySearch(ctx: HubContext, activityId: number): void {
  deleteSearchEntry(ctx, "activity", activityId);
  const act = ctx.db
    .select()
    .from(activities)
    .where(eq(activities.id, activityId))
    .get();
  if (!act || act.deletedAt) return;

  const title = `${act.organisation} — ${act.title}`;
  const subtitle = `${act.kind} · ${act.date}`;
  const body = [
    act.organisation,
    act.title,
    act.detail ?? "",
    act.outcome ?? "",
    act.verify ?? "",
  ]
    .filter(Boolean)
    .join(" ");

  ctx.sqlite
    .prepare(
      "INSERT INTO search_index (entity_type, entity_id, title, subtitle, body) VALUES (?, ?, ?, ?, ?)",
    )
    .run("activity", act.id, title, subtitle, body);
}

/** Rebuild the entire FTS5 search index from active (non-deleted) rows. */
export function rebuildSearchIndex(ctx: HubContext): void {
  ctx.sqlite.exec("DELETE FROM search_index;");
  const allCompanies = ctx.db
    .select({ id: companies.id })
    .from(companies)
    .where(isNull(companies.deletedAt))
    .all();
  for (const c of allCompanies) syncCompanySearch(ctx, c.id);

  const allApps = ctx.db
    .select({ id: applications.id })
    .from(applications)
    .where(isNull(applications.deletedAt))
    .all();
  for (const a of allApps) syncApplicationSearch(ctx, a.id);

  const allActs = ctx.db
    .select({ id: activities.id })
    .from(activities)
    .where(isNull(activities.deletedAt))
    .all();
  for (const act of allActs) syncActivitySearch(ctx, act.id);
}

/** Accent-insensitive full-text search across applications, companies, and activities. */
export function searchHub(
  ctx: HubContext,
  rawQuery: string,
  limit = 25,
): SearchHit[] {
  const match = buildFtsMatchQuery(rawQuery);
  if (!match) return [];

  const rows = ctx.sqlite
    .prepare(
      `SELECT
        entity_type AS entityType,
        CAST(entity_id AS INTEGER) AS entityId,
        title,
        subtitle,
        snippet(search_index, 4, '[', ']', '…', 18) AS snippet,
        bm25(search_index, 4.0, 2.0, 1.0) AS rank
      FROM search_index
      WHERE search_index MATCH ?
      ORDER BY rank ASC
      LIMIT ?`,
    )
    .all(match, limit) as SearchHit[];

  return rows;
}
