import { and, asc, desc, eq, isNull } from "drizzle-orm";
import {
  daysBetween,
  fuzzyDateBounds,
  isDueOn,
  nowIso,
  todayBrussels,
} from "../dates";
import type { HubContext } from "../db/client";
import {
  type ApplicationStatus,
  activities,
  applications,
  companies,
  contacts,
  documents,
  type EventKind,
  events,
  evidence,
  sentAttachments,
  settings,
} from "../db/schema";
import {
  sanitizeFilename,
  storeBinaryFile,
  validateUploadFile,
} from "../files";
import {
  matchesCompanyKey,
  normalizeAliasList,
  normalizeCompanyName,
} from "../normalize";
import {
  createActivitySchema,
  createApplicationSchema,
  createCompanySchema,
  createContactSchema,
  createDocumentSchema,
  createEventSchema,
  createEvidenceSchema,
  markAsAppliedSchema,
  updateActivitySchema,
  updateApplicationSchema,
  updateCompanySchema,
  updateContactSchema,
  updateDocumentSchema,
  updateEventSchema,
  updateSettingsSchema,
} from "../validation";
import { sanitizeUntrustedHtml } from "./offer-fetch";
import {
  syncActivitySearch,
  syncApplicationSearch,
  syncCompanySearch,
} from "./search";

const CLOSED_STATUSES = new Set<ApplicationStatus>([
  "accepted",
  "rejected",
  "declined",
  "withdrawn",
  "no_response",
  "undelivered",
]);

const ACTIVE_WAITING_STATUSES = new Set<ApplicationStatus>([
  "sent",
  "in_progress",
]);

function deriveStatusFromEvent(
  currentStatus: ApplicationStatus,
  eventKind: EventKind,
): ApplicationStatus {
  if (eventKind === "rejection") return "rejected";
  if (eventKind === "withdrawal") return "withdrawn";
  if (eventKind === "undelivered") return "undelivered";
  if (eventKind === "offer") return "offer";
  if (
    eventKind === "invitation" ||
    eventKind === "test" ||
    eventKind === "interview" ||
    eventKind === "reply"
  ) {
    if (
      currentStatus === "draft" ||
      currentStatus === "sent" ||
      currentStatus === "on_hold"
    ) {
      return "in_progress";
    }
  }
  return currentStatus;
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

// ── Settings ─────────────────────────────────────────────────────────────────

export function getSettings(ctx: HubContext) {
  const row = ctx.db.select().from(settings).where(eq(settings.id, 1)).get();
  if (!row) throw new Error("Hub settings row missing");
  return row;
}

export function updateSettings(ctx: HubContext, input: unknown) {
  const data = updateSettingsSchema.parse(input);
  const now = nowIso();
  const patch: Partial<typeof settings.$inferInsert> = { updatedAt: now };
  if (data.ownerName !== undefined) patch.ownerName = data.ownerName;
  if (data.ownerIntro !== undefined) patch.ownerIntro = data.ownerIntro;
  if (data.ownerSince !== undefined) {
    patch.ownerSince = data.ownerSince ? data.ownerSince.value : null;
  }
  if (data.staleAfterDays !== undefined) {
    patch.staleAfterDays = data.staleAfterDays;
  }
  if (data.defaultLanguage !== undefined) {
    patch.defaultLanguage = data.defaultLanguage;
  }
  if (data.backupMirrorDir !== undefined) {
    patch.backupMirrorDir = data.backupMirrorDir;
  }
  ctx.db.update(settings).set(patch).where(eq(settings.id, 1)).run();
  return getSettings(ctx);
}

// ── Companies ────────────────────────────────────────────────────────────────

export function findMatchingCompany(ctx: HubContext, companyName: string) {
  const normalized = normalizeCompanyName(companyName);
  if (!normalized) return null;
  const direct = ctx.db
    .select()
    .from(companies)
    .where(
      and(
        eq(companies.normalizedName, normalized),
        isNull(companies.deletedAt),
      ),
    )
    .get();
  if (direct) return direct;

  const all = ctx.db
    .select()
    .from(companies)
    .where(isNull(companies.deletedAt))
    .all();
  return (
    all.find((c) =>
      matchesCompanyKey(companyName, {
        normalizedName: c.normalizedName,
        aliases: parseAliases(c.aliasesJson),
      }),
    ) ?? null
  );
}

export function findOrCreateCompany(ctx: HubContext, companyName: string) {
  const trimmed = companyName.trim();
  const existing = findMatchingCompany(ctx, trimmed);
  if (existing) {
    if (existing.name.toLowerCase() !== trimmed.toLowerCase()) {
      const aliases = normalizeAliasList([
        ...parseAliases(existing.aliasesJson),
        trimmed,
      ]).filter((a) => a.toLowerCase() !== existing.name.toLowerCase());
      ctx.db
        .update(companies)
        .set({ aliasesJson: JSON.stringify(aliases), updatedAt: nowIso() })
        .where(eq(companies.id, existing.id))
        .run();
      syncCompanySearch(ctx, existing.id);
    }
    return (
      ctx.db
        .select()
        .from(companies)
        .where(eq(companies.id, existing.id))
        .get() ?? existing
    );
  }
  return createCompany(ctx, { name: trimmed, aliases: [] });
}

export function createCompany(ctx: HubContext, input: unknown) {
  const data = createCompanySchema.parse(input);
  const normalized = normalizeCompanyName(data.name);
  const existing = findMatchingCompany(ctx, data.name);
  if (existing) return existing;

  const now = nowIso();
  const aliases = normalizeAliasList(data.aliases).filter(
    (a) => a.toLowerCase() !== data.name.toLowerCase(),
  );
  const inserted = ctx.db
    .insert(companies)
    .values({
      name: data.name,
      normalizedName: normalized,
      aliasesJson: JSON.stringify(aliases),
      website: data.website ?? null,
      notes: data.notes ?? null,
      createdAt: now,
      updatedAt: now,
    })
    .returning()
    .get();
  syncCompanySearch(ctx, inserted.id);
  return inserted;
}

export function updateCompany(ctx: HubContext, id: number, input: unknown) {
  const data = updateCompanySchema.parse(input);
  const patch: Partial<typeof companies.$inferInsert> = {
    updatedAt: nowIso(),
  };
  if (data.name !== undefined) {
    patch.name = data.name;
    patch.normalizedName = normalizeCompanyName(data.name);
  }
  if (data.aliases !== undefined) {
    patch.aliasesJson = JSON.stringify(normalizeAliasList(data.aliases));
  }
  if (data.website !== undefined) patch.website = data.website;
  if (data.notes !== undefined) patch.notes = data.notes;
  const updated = ctx.db
    .update(companies)
    .set(patch)
    .where(eq(companies.id, id))
    .returning()
    .get();
  if (updated) syncCompanySearch(ctx, id);
  return updated ?? null;
}

export function softDeleteCompany(ctx: HubContext, id: number) {
  const updated = ctx.db
    .update(companies)
    .set({ deletedAt: nowIso(), updatedAt: nowIso() })
    .where(eq(companies.id, id))
    .returning()
    .get();
  if (updated) syncCompanySearch(ctx, id);
  return updated ?? null;
}

export function restoreCompany(ctx: HubContext, id: number) {
  const updated = ctx.db
    .update(companies)
    .set({ deletedAt: null, archivedAt: null, updatedAt: nowIso() })
    .where(eq(companies.id, id))
    .returning()
    .get();
  if (updated) syncCompanySearch(ctx, id);
  return updated ?? null;
}

export function listCompaniesWithStats(
  ctx: HubContext,
  includeArchived = false,
) {
  const allCompanies = ctx.db
    .select()
    .from(companies)
    .where(isNull(companies.deletedAt))
    .orderBy(asc(companies.name))
    .all()
    .filter((c) => includeArchived || !c.archivedAt);

  const allApps = ctx.db
    .select()
    .from(applications)
    .where(isNull(applications.deletedAt))
    .all();
  const allContacts = ctx.db
    .select()
    .from(contacts)
    .where(isNull(contacts.deletedAt))
    .all();

  return allCompanies.map((c) => {
    const companyApps = allApps.filter((a) => a.companyId === c.id);
    const companyContacts = allContacts.filter((ct) => ct.companyId === c.id);
    return {
      ...c,
      aliases: parseAliases(c.aliasesJson),
      applicationCount: companyApps.length,
      applications: companyApps,
      contacts: companyContacts,
    };
  });
}

// ── Contacts ─────────────────────────────────────────────────────────────────

export function createContact(ctx: HubContext, input: unknown) {
  const data = createContactSchema.parse(input);
  const now = nowIso();
  const inserted = ctx.db
    .insert(contacts)
    .values({
      companyId: data.companyId ?? null,
      name: data.name,
      role: data.role ?? null,
      email: data.email ?? null,
      phone: data.phone ?? null,
      notes: data.notes ?? null,
      createdAt: now,
      updatedAt: now,
    })
    .returning()
    .get();
  if (inserted.companyId) syncCompanySearch(ctx, inserted.companyId);
  return inserted;
}

export function updateContact(ctx: HubContext, id: number, input: unknown) {
  const data = updateContactSchema.parse(input);
  const updated = ctx.db
    .update(contacts)
    .set({ ...data, updatedAt: nowIso() })
    .where(eq(contacts.id, id))
    .returning()
    .get();
  if (updated?.companyId) syncCompanySearch(ctx, updated.companyId);
  return updated ?? null;
}

export function softDeleteContact(ctx: HubContext, id: number) {
  const updated = ctx.db
    .update(contacts)
    .set({ deletedAt: nowIso(), updatedAt: nowIso() })
    .where(eq(contacts.id, id))
    .returning()
    .get();
  if (updated?.companyId) syncCompanySearch(ctx, updated.companyId);
  return updated ?? null;
}

export function restoreContact(ctx: HubContext, id: number) {
  const updated = ctx.db
    .update(contacts)
    .set({ deletedAt: null, updatedAt: nowIso() })
    .where(eq(contacts.id, id))
    .returning()
    .get();
  if (updated?.companyId) syncCompanySearch(ctx, updated.companyId);
  return updated ?? null;
}

// ── Repeat / Duplicate Detection ─────────────────────────────────────────────

export function detectRepeatApplications(
  ctx: HubContext,
  companyName: string,
  position?: string,
  date?: string,
) {
  const matchedCompany = findMatchingCompany(ctx, companyName);
  if (!matchedCompany) {
    return {
      company: null,
      previousApplications: [],
      likelyDuplicate: null,
    };
  }
  const previousApplications = ctx.db
    .select()
    .from(applications)
    .where(
      and(
        eq(applications.companyId, matchedCompany.id),
        isNull(applications.deletedAt),
      ),
    )
    .orderBy(desc(applications.date))
    .all();

  const normalizedPos = (position ?? "").trim().toLowerCase();
  const likelyDuplicate =
    previousApplications.find((a) => {
      const samePos =
        normalizedPos.length > 0 &&
        a.position.trim().toLowerCase() === normalizedPos;
      const closeInTime =
        typeof date === "string" &&
        a.datePrecision === "day" &&
        date.length === 10 &&
        Math.abs(daysBetween(a.date, date)) <= 30;
      return samePos && closeInTime;
    }) ?? null;

  return {
    company: matchedCompany,
    previousApplications,
    likelyDuplicate,
  };
}

// ── Applications ─────────────────────────────────────────────────────────────

export function createApplication(ctx: HubContext, input: unknown) {
  const data = createApplicationSchema.parse(input);
  let companyId = data.companyId;
  if (!companyId) {
    if (!data.companyName) {
      throw new Error("Either companyId or companyName is required");
    }
    companyId = findOrCreateCompany(ctx, data.companyName).id;
  }

  let contactId = data.contactId ?? null;
  if (!contactId && data.contactName) {
    const existingContact = ctx.db
      .select()
      .from(contacts)
      .where(
        and(
          eq(contacts.companyId, companyId),
          eq(contacts.name, data.contactName),
          isNull(contacts.deletedAt),
        ),
      )
      .get();
    contactId =
      existingContact?.id ??
      createContact(ctx, { companyId, name: data.contactName }).id;
  }

  const now = nowIso();
  const inserted = ctx.db
    .insert(applications)
    .values({
      companyId,
      contactId,
      date: data.date.value,
      datePrecision: data.date.precision,
      dateUncertain: data.date.uncertain,
      position: data.position,
      location: data.location ?? null,
      kind: data.kind,
      language: data.language,
      channel: data.channel ?? null,
      offerUrl: data.offerUrl ?? null,
      reference: data.reference ?? null,
      offerText: data.offerText ?? null,
      status: data.status,
      statusManualOverride: data.statusManualOverride,
      nextActionAt: data.nextActionAt ? data.nextActionAt.value : null,
      nextActionPrecision: data.nextActionAt
        ? data.nextActionAt.precision
        : null,
      nextActionUncertain: data.nextActionAt
        ? data.nextActionAt.uncertain
        : false,
      nextActionNote: data.nextActionNote ?? null,
      notes: data.notes ?? null,
      verify: data.verify ?? null,
      createdAt: now,
      updatedAt: now,
    })
    .returning()
    .get();

  syncApplicationSearch(ctx, inserted.id);
  return inserted;
}

export function updateApplication(ctx: HubContext, id: number, input: unknown) {
  const data = updateApplicationSchema.parse(input);
  const patch: Partial<typeof applications.$inferInsert> = {
    updatedAt: nowIso(),
  };
  if (data.companyId !== undefined) patch.companyId = data.companyId;
  else if (data.companyName !== undefined) {
    patch.companyId = findOrCreateCompany(ctx, data.companyName).id;
  }
  if (data.contactId !== undefined) patch.contactId = data.contactId;
  if (data.date !== undefined) {
    patch.date = data.date.value;
    patch.datePrecision = data.date.precision;
    patch.dateUncertain = data.date.uncertain;
  }
  if (data.position !== undefined) patch.position = data.position;
  if (data.location !== undefined) patch.location = data.location;
  if (data.kind !== undefined) patch.kind = data.kind;
  if (data.language !== undefined) patch.language = data.language;
  if (data.channel !== undefined) patch.channel = data.channel;
  if (data.offerUrl !== undefined) patch.offerUrl = data.offerUrl;
  if (data.reference !== undefined) patch.reference = data.reference;
  if (data.offerText !== undefined) patch.offerText = data.offerText;
  if (data.status !== undefined) patch.status = data.status;
  if (data.statusManualOverride !== undefined) {
    patch.statusManualOverride = data.statusManualOverride;
  }
  if (data.nextActionAt !== undefined) {
    patch.nextActionAt = data.nextActionAt ? data.nextActionAt.value : null;
    patch.nextActionPrecision = data.nextActionAt
      ? data.nextActionAt.precision
      : null;
    patch.nextActionUncertain = data.nextActionAt
      ? data.nextActionAt.uncertain
      : false;
  }
  if (data.nextActionNote !== undefined) {
    patch.nextActionNote = data.nextActionNote;
  }
  if (data.notes !== undefined) patch.notes = data.notes;
  if (data.verify !== undefined) patch.verify = data.verify;

  const updated = ctx.db
    .update(applications)
    .set(patch)
    .where(eq(applications.id, id))
    .returning()
    .get();
  if (updated) syncApplicationSearch(ctx, id);
  return updated ?? null;
}

export function archiveApplication(ctx: HubContext, id: number) {
  const updated = ctx.db
    .update(applications)
    .set({ archivedAt: nowIso(), updatedAt: nowIso() })
    .where(eq(applications.id, id))
    .returning()
    .get();
  if (updated) syncApplicationSearch(ctx, id);
  return updated ?? null;
}

export function softDeleteApplication(ctx: HubContext, id: number) {
  const updated = ctx.db
    .update(applications)
    .set({ deletedAt: nowIso(), updatedAt: nowIso() })
    .where(eq(applications.id, id))
    .returning()
    .get();
  if (updated) syncApplicationSearch(ctx, id);
  return updated ?? null;
}

export function restoreApplication(ctx: HubContext, id: number) {
  const updated = ctx.db
    .update(applications)
    .set({ deletedAt: null, archivedAt: null, updatedAt: nowIso() })
    .where(eq(applications.id, id))
    .returning()
    .get();
  if (updated) syncApplicationSearch(ctx, id);
  return updated ?? null;
}

export function saveOfferHtmlSnapshot(
  ctx: HubContext,
  applicationId: number,
  html: string,
) {
  const sanitized = sanitizeUntrustedHtml(html);
  const stored = storeBinaryFile(
    ctx.dataDir,
    "snapshots",
    `offer-${applicationId}.html`,
    Buffer.from(sanitized, "utf8"),
  );
  const updated = ctx.db
    .update(applications)
    .set({
      offerSnapshotHtmlPath: stored.relPath,
      offerSnapshotHtmlSha256: stored.sha256,
      updatedAt: nowIso(),
    })
    .where(eq(applications.id, applicationId))
    .returning()
    .get();
  return { application: updated, stored };
}

export function getApplicationDetail(ctx: HubContext, id: number) {
  const app = ctx.db
    .select()
    .from(applications)
    .where(eq(applications.id, id))
    .get();
  if (!app) return null;

  const company = ctx.db
    .select()
    .from(companies)
    .where(eq(companies.id, app.companyId))
    .get();
  const contact = app.contactId
    ? (ctx.db
        .select()
        .from(contacts)
        .where(eq(contacts.id, app.contactId))
        .get() ?? null)
    : null;
  const appEvents = ctx.db
    .select()
    .from(events)
    .where(and(eq(events.applicationId, id), isNull(events.deletedAt)))
    .orderBy(asc(events.date), asc(events.id))
    .all();
  const appDocs = ctx.db
    .select()
    .from(documents)
    .where(and(eq(documents.applicationId, id), isNull(documents.deletedAt)))
    .orderBy(desc(documents.version), desc(documents.id))
    .all();
  const attachments = ctx.db
    .select()
    .from(sentAttachments)
    .where(eq(sentAttachments.applicationId, id))
    .orderBy(asc(sentAttachments.id))
    .all();
  const appEvidence = ctx.db
    .select()
    .from(evidence)
    .where(and(eq(evidence.applicationId, id), isNull(evidence.deletedAt)))
    .orderBy(desc(evidence.createdAt))
    .all();

  return {
    ...app,
    company: company
      ? { ...company, aliases: parseAliases(company.aliasesJson) }
      : null,
    contact,
    events: appEvents,
    documents: appDocs,
    sentAttachments: attachments,
    evidence: appEvidence,
  };
}

export function listApplications(
  ctx: HubContext,
  options?: { includeArchived?: boolean; includeDeleted?: boolean },
) {
  const companyMap = new Map(
    ctx.db
      .select()
      .from(companies)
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
  for (const e of allEvents) {
    const list = eventsByApp.get(e.applicationId) ?? [];
    list.push(e);
    eventsByApp.set(e.applicationId, list);
  }

  return ctx.db
    .select()
    .from(applications)
    .orderBy(desc(applications.date), desc(applications.id))
    .all()
    .filter((a) => (options?.includeDeleted ? true : !a.deletedAt))
    .filter((a) => (options?.includeArchived ? true : !a.archivedAt))
    .map((a) => ({
      ...a,
      companyName: companyMap.get(a.companyId)?.name ?? "",
      events: eventsByApp.get(a.id) ?? [],
    }));
}

// ── Events ───────────────────────────────────────────────────────────────────

export function createEvent(ctx: HubContext, input: unknown) {
  const data = createEventSchema.parse(input);
  const now = nowIso();
  const tx = ctx.sqlite.transaction(() => {
    const app = ctx.db
      .select()
      .from(applications)
      .where(eq(applications.id, data.applicationId))
      .get();
    if (!app) throw new Error(`Application ${data.applicationId} not found`);

    const inserted = ctx.db
      .insert(events)
      .values({
        applicationId: data.applicationId,
        contactId: data.contactId ?? null,
        date: data.date.value,
        datePrecision: data.date.precision,
        dateUncertain: data.date.uncertain,
        time: data.time ?? null,
        location: data.location ?? null,
        kind: data.kind,
        note: data.note ?? null,
        createdAt: now,
        updatedAt: now,
      })
      .returning()
      .get();

    if (!app.statusManualOverride) {
      const nextStatus = deriveStatusFromEvent(app.status, data.kind);
      if (nextStatus !== app.status) {
        ctx.db
          .update(applications)
          .set({ status: nextStatus, updatedAt: now })
          .where(eq(applications.id, app.id))
          .run();
      }
    }
    return inserted;
  });

  const inserted = tx();
  syncApplicationSearch(ctx, data.applicationId);
  return inserted;
}

export function updateEvent(ctx: HubContext, id: number, input: unknown) {
  const data = updateEventSchema.parse(input);
  const patch: Partial<typeof events.$inferInsert> = { updatedAt: nowIso() };
  if (data.contactId !== undefined) patch.contactId = data.contactId;
  if (data.date !== undefined) {
    patch.date = data.date.value;
    patch.datePrecision = data.date.precision;
    patch.dateUncertain = data.date.uncertain;
  }
  if (data.time !== undefined) patch.time = data.time;
  if (data.location !== undefined) patch.location = data.location;
  if (data.kind !== undefined) patch.kind = data.kind;
  if (data.note !== undefined) patch.note = data.note;

  const updated = ctx.db
    .update(events)
    .set(patch)
    .where(eq(events.id, id))
    .returning()
    .get();
  if (updated) syncApplicationSearch(ctx, updated.applicationId);
  return updated ?? null;
}

export function softDeleteEvent(ctx: HubContext, id: number) {
  const updated = ctx.db
    .update(events)
    .set({ deletedAt: nowIso(), updatedAt: nowIso() })
    .where(eq(events.id, id))
    .returning()
    .get();
  if (updated) syncApplicationSearch(ctx, updated.applicationId);
  return updated ?? null;
}

export function restoreEvent(ctx: HubContext, id: number) {
  const updated = ctx.db
    .update(events)
    .set({ deletedAt: null, updatedAt: nowIso() })
    .where(eq(events.id, id))
    .returning()
    .get();
  if (updated) syncApplicationSearch(ctx, updated.applicationId);
  return updated ?? null;
}

// ── Documents & Atomic "Mark as Applied" ─────────────────────────────────────

export function createDocument(ctx: HubContext, input: unknown) {
  const data = createDocumentSchema.parse(input);
  const now = nowIso();
  const existingVersions = data.applicationId
    ? ctx.db
        .select({ version: documents.version })
        .from(documents)
        .where(
          and(
            eq(documents.applicationId, data.applicationId),
            eq(documents.kind, data.kind),
          ),
        )
        .all()
    : [];
  const nextVersion =
    existingVersions.reduce((max, row) => Math.max(max, row.version), 0) + 1;

  return ctx.db
    .insert(documents)
    .values({
      applicationId: data.applicationId ?? null,
      kind: data.kind,
      version: nextVersion,
      lang: data.lang,
      title: data.title,
      slug: data.slug ?? null,
      contentJson: data.contentJson,
      locked: false,
      provenance: data.provenance,
      provenanceSource: data.provenanceSource ?? null,
      provenanceNote: data.provenanceNote ?? null,
      createdAt: now,
      updatedAt: now,
    })
    .returning()
    .get();
}

export function updateDocument(ctx: HubContext, id: number, input: unknown) {
  const existing = ctx.db
    .select()
    .from(documents)
    .where(eq(documents.id, id))
    .get();
  if (!existing) throw new Error(`Document ${id} not found`);
  if (existing.locked) {
    throw new Error(
      "Cannot edit a locked sent document. Duplicate it to a new draft version instead.",
    );
  }
  const data = updateDocumentSchema.parse(input);
  return ctx.db
    .update(documents)
    .set({ ...data, updatedAt: nowIso() })
    .where(eq(documents.id, id))
    .returning()
    .get();
}

export function duplicateDocumentAsNewVersion(ctx: HubContext, id: number) {
  const source = ctx.db
    .select()
    .from(documents)
    .where(eq(documents.id, id))
    .get();
  if (!source) throw new Error(`Document ${id} not found`);
  return createDocument(ctx, {
    applicationId: source.applicationId,
    kind: source.kind,
    lang: source.lang,
    title: source.title,
    slug: source.slug,
    contentJson: source.contentJson,
  });
}

export function softDeleteDocument(ctx: HubContext, id: number) {
  return (
    ctx.db
      .update(documents)
      .set({ deletedAt: nowIso(), updatedAt: nowIso() })
      .where(eq(documents.id, id))
      .returning()
      .get() ?? null
  );
}

export function getDocumentById(ctx: HubContext, id: number) {
  return (
    ctx.db
      .select()
      .from(documents)
      .where(and(eq(documents.id, id), isNull(documents.deletedAt)))
      .get() ?? null
  );
}

export function listDocuments(ctx: HubContext) {
  const appMap = new Map(
    listApplications(ctx, { includeArchived: true }).map((a) => [a.id, a]),
  );
  return ctx.db
    .select()
    .from(documents)
    .where(isNull(documents.deletedAt))
    .orderBy(desc(documents.updatedAt), desc(documents.id))
    .all()
    .map((doc) => {
      const app = doc.applicationId ? appMap.get(doc.applicationId) : undefined;
      return {
        ...doc,
        companyName: app?.companyName ?? null,
        applicationPosition: app?.position ?? null,
      };
    });
}

export function getSentAttachmentById(ctx: HubContext, id: number) {
  return (
    ctx.db
      .select()
      .from(sentAttachments)
      .where(eq(sentAttachments.id, id))
      .get() ?? null
  );
}

export function getEvidenceById(ctx: HubContext, id: number) {
  return (
    ctx.db
      .select()
      .from(evidence)
      .where(and(eq(evidence.id, id), isNull(evidence.deletedAt)))
      .get() ?? null
  );
}

export interface ConfirmEmailImportInput {
  applicationId: number;
  emailFilename: string;
  emailMimeType: string;
  emailBuffer: Buffer;
  attachEmailAsEvidence: boolean;
  emailSubject: string | null;
  emailDate: string | null;
  emailFrom: string | null;
  attachmentsToPromote: {
    filename: string;
    kind: "cv" | "letter" | "internship_eval" | "other";
    buffer: Buffer;
  }[];
  populateLetterBody?: string | null;
}

/**
 * Confirm an email inbox import into an application:
 * - Optionally saves the original `.eml`/`.msg` file as evidence.
 * - Promotes each chosen attachment as an authentic `provenance: "original"`
 *   `sent_attachments` record (and for `cv`/`letter`, also adds a locked original
 *   `documents` version without altering any earlier reconstructed versions).
 * - Optionally saves the email plain text body into a linked cover letter document.
 */
export function confirmEmailImport(
  ctx: HubContext,
  input: ConfirmEmailImportInput,
) {
  const app = ctx.db
    .select()
    .from(applications)
    .where(eq(applications.id, input.applicationId))
    .get();
  if (!app) throw new Error(`Application ${input.applicationId} not found`);

  const now = nowIso();
  const sentDay = input.emailDate ?? app.date ?? todayBrussels();
  const sourceLabel = [
    "Email",
    input.emailDate ? `(${input.emailDate})` : null,
    input.emailSubject ? `— ${input.emailSubject}` : null,
  ]
    .filter(Boolean)
    .join(" ");

  let createdEvidence: typeof evidence.$inferSelect | null = null;
  if (input.attachEmailAsEvidence) {
    createdEvidence = addEvidence(
      ctx,
      {
        applicationId: app.id,
        label: input.emailSubject?.trim() || input.emailFilename,
        originalFilename: input.emailFilename,
        mimeType: input.emailMimeType || "message/rfc822",
      },
      input.emailBuffer,
    );
  }

  const promotedAttachments: (typeof sentAttachments.$inferSelect)[] = [];
  for (const att of input.attachmentsToPromote) {
    const safeName = sanitizeFilename(att.filename);
    const stored = storeBinaryFile(ctx.dataDir, "sent", safeName, att.buffer);
    let docId: number | null = null;
    if (att.kind === "cv" || att.kind === "letter") {
      const existingVersions = ctx.db
        .select({ version: documents.version })
        .from(documents)
        .where(
          and(
            eq(documents.applicationId, app.id),
            eq(documents.kind, att.kind),
          ),
        )
        .all();
      const nextVersion =
        existingVersions.reduce((max, r) => Math.max(max, r.version), 0) + 1;

      const createdDoc = ctx.db
        .insert(documents)
        .values({
          applicationId: app.id,
          kind: att.kind,
          version: nextVersion,
          lang: app.language === "en" ? "en" : "fr",
          title: safeName,
          slug: null,
          contentJson: JSON.stringify({
            importedFromEmail: true,
            filename: safeName,
            subject: input.emailSubject,
            date: sentDay,
          }),
          locked: true,
          provenance: "original",
          provenanceSource: sourceLabel,
          provenanceNote: `Imported from ${sanitizeFilename(input.emailFilename)}`,
          sentAt: sentDay,
          pdfRelPath: stored.relPath,
          pdfSha256: stored.sha256,
          pdfSizeBytes: stored.sizeBytes,
          originalFileMtime: now,
          createdAt: now,
          updatedAt: now,
        })
        .returning()
        .get();
      docId = createdDoc.id;
    }

    const insertedAtt = ctx.db
      .insert(sentAttachments)
      .values({
        applicationId: app.id,
        documentId: docId,
        label: safeName,
        kind: att.kind,
        fileRelPath: stored.relPath,
        fileSha256: stored.sha256,
        sizeBytes: stored.sizeBytes,
        originalFileMtime: now,
        provenance: "original",
        provenanceSource: sourceLabel,
        provenanceNote: `Imported from ${sanitizeFilename(input.emailFilename)}`,
        sentAt: sentDay,
        createdAt: now,
      })
      .returning()
      .get();
    promotedAttachments.push(insertedAtt);
  }

  let createdLetterDoc: typeof documents.$inferSelect | null = null;
  const trimmedBody = input.populateLetterBody?.trim();
  if (trimmedBody) {
    const paragraphs = trimmedBody
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);
    const existingLetters = ctx.db
      .select({ version: documents.version })
      .from(documents)
      .where(
        and(eq(documents.applicationId, app.id), eq(documents.kind, "letter")),
      )
      .all();
    const nextVersion =
      existingLetters.reduce((max, r) => Math.max(max, r.version), 0) + 1;
    createdLetterDoc = ctx.db
      .insert(documents)
      .values({
        applicationId: app.id,
        kind: "letter",
        version: nextVersion,
        lang: app.language === "en" ? "en" : "fr",
        title: input.emailSubject?.trim() || `Message (${sentDay})`,
        slug: null,
        contentJson: JSON.stringify({
          subject: input.emailSubject ?? undefined,
          date: sentDay,
          paragraphs: paragraphs.length > 0 ? paragraphs : [trimmedBody],
        }),
        locked: true,
        provenance: "original",
        provenanceSource: sourceLabel,
        provenanceNote: `Extracted email text body from ${input.emailFilename}`,
        sentAt: sentDay,
        createdAt: now,
        updatedAt: now,
      })
      .returning()
      .get();
  }

  syncApplicationSearch(ctx, app.id);
  return {
    evidence: createdEvidence,
    promotedAttachments,
    letterDocument: createdLetterDoc,
  };
}

export function restoreDocument(ctx: HubContext, id: number) {
  return (
    ctx.db
      .update(documents)
      .set({ deletedAt: null, updatedAt: nowIso() })
      .where(eq(documents.id, id))
      .returning()
      .get() ?? null
  );
}

export interface MarkAsAppliedArtifact {
  documentId: number;
  frozenProfileJson?: string;
  pdfBuffer: Buffer;
  filename: string;
}

export interface ExtraSentAttachment {
  label: string;
  kind: "cv" | "letter" | "internship_eval" | "other";
  filename: string;
  buffer: Buffer;
}

/**
 * Atomic "Mark as Applied" flow wrapped in a single SQLite transaction:
 * 1. Updates application status → `sent`, date, and optional channel.
 * 2. Freezes & locks attached CV/letter documents (storing exact PDF + SHA-256 + frozenProfileJson).
 * 3. Creates immutable `sent_attachments` records for every sent document & extra attachment.
 * 4. Optionally appends a timeline note event.
 */
export function markApplicationAsApplied(
  ctx: HubContext,
  input: unknown,
  artifacts: MarkAsAppliedArtifact[] = [],
  extraAttachments: ExtraSentAttachment[] = [],
) {
  const data = markAsAppliedSchema.parse(input);
  const now = nowIso();
  const sentDay = data.sentDate?.value ?? todayBrussels();

  // Persist binary PDFs first (content-addressed, safe to run before DB commit).
  const storedByDocId = new Map<
    number,
    {
      relPath: string;
      sha256: string;
      sizeBytes: number;
      frozenProfileJson?: string;
    }
  >();
  for (const art of artifacts) {
    const stored = storeBinaryFile(
      ctx.dataDir,
      "sent",
      art.filename,
      art.pdfBuffer,
    );
    storedByDocId.set(art.documentId, {
      ...stored,
      frozenProfileJson: art.frozenProfileJson,
    });
  }

  const storedExtras = extraAttachments.map((ex) => ({
    ...ex,
    stored: storeBinaryFile(ctx.dataDir, "sent", ex.filename, ex.buffer),
  }));

  const tx = ctx.sqlite.transaction(() => {
    const app = ctx.db
      .select()
      .from(applications)
      .where(eq(applications.id, data.applicationId))
      .get();
    if (!app) throw new Error(`Application ${data.applicationId} not found`);

    const appUpdate: Partial<typeof applications.$inferInsert> = {
      status: app.status === "draft" ? "sent" : app.status,
      updatedAt: now,
    };
    if (data.sentDate) {
      appUpdate.date = data.sentDate.value;
      appUpdate.datePrecision = data.sentDate.precision;
      appUpdate.dateUncertain = data.sentDate.uncertain;
    }
    if (data.channel) appUpdate.channel = data.channel;

    ctx.db
      .update(applications)
      .set(appUpdate)
      .where(eq(applications.id, app.id))
      .run();

    const docIdsToLock = [
      ...new Set([...data.documentIds, ...artifacts.map((a) => a.documentId)]),
    ];
    for (const docId of docIdsToLock) {
      const doc = ctx.db
        .select()
        .from(documents)
        .where(eq(documents.id, docId))
        .get();
      if (!doc) continue;

      const art = storedByDocId.get(docId);
      ctx.db
        .update(documents)
        .set({
          applicationId: app.id,
          locked: true,
          provenance: "original",
          provenanceSource: "Hub Document Studio",
          sentAt: now,
          ...(art
            ? {
                pdfRelPath: art.relPath,
                pdfSha256: art.sha256,
                pdfSizeBytes: art.sizeBytes,
                originalFileMtime: now,
                frozenProfileJson:
                  art.frozenProfileJson ?? doc.frozenProfileJson,
              }
            : {}),
          updatedAt: now,
        })
        .where(eq(documents.id, docId))
        .run();

      ctx.db
        .insert(sentAttachments)
        .values({
          applicationId: app.id,
          documentId: doc.id,
          label: doc.title,
          kind: doc.kind,
          fileRelPath: art?.relPath ?? doc.pdfRelPath ?? null,
          fileSha256: art?.sha256 ?? doc.pdfSha256 ?? null,
          sizeBytes: art?.sizeBytes ?? doc.pdfSizeBytes ?? null,
          originalFileMtime: now,
          provenance: "original",
          provenanceSource: "Hub Document Studio",
          provenanceNote: null,
          sentAt: sentDay,
          createdAt: now,
        })
        .run();
    }

    for (const ex of storedExtras) {
      ctx.db
        .insert(sentAttachments)
        .values({
          applicationId: app.id,
          documentId: null,
          label: ex.label,
          kind: ex.kind,
          fileRelPath: ex.stored.relPath,
          fileSha256: ex.stored.sha256,
          sizeBytes: ex.stored.sizeBytes,
          originalFileMtime: now,
          provenance: "original",
          provenanceSource: "Hub Mark as Applied attachment",
          provenanceNote: null,
          sentAt: sentDay,
          createdAt: now,
        })
        .run();
    }

    if (data.note) {
      ctx.db
        .insert(events)
        .values({
          applicationId: app.id,
          date: sentDay,
          datePrecision: data.sentDate?.precision ?? "day",
          dateUncertain: data.sentDate?.uncertain ?? false,
          kind: "note",
          note: data.note,
          createdAt: now,
          updatedAt: now,
        })
        .run();
    }

    const updatedDetail = getApplicationDetail(ctx, app.id);
    if (!updatedDetail) throw new Error(`Application ${app.id} disappeared`);
    return updatedDetail;
  });

  const detail = tx();
  syncApplicationSearch(ctx, data.applicationId);
  return detail;
}

// ── Evidence Attachments ─────────────────────────────────────────────────────

export function addEvidence(ctx: HubContext, input: unknown, buffer: Buffer) {
  const data = createEvidenceSchema.parse(input);
  const { sanitizedFilename } = validateUploadFile({
    filename: data.originalFilename,
    mimeType: data.mimeType,
    sizeBytes: buffer.length,
    mode: "evidence",
  });
  const stored = storeBinaryFile(
    ctx.dataDir,
    "evidence",
    sanitizedFilename,
    buffer,
  );
  return ctx.db
    .insert(evidence)
    .values({
      applicationId: data.applicationId ?? null,
      activityId: data.activityId ?? null,
      label: data.label,
      originalFilename: sanitizedFilename,
      mimeType: data.mimeType,
      fileRelPath: stored.relPath,
      fileSha256: stored.sha256,
      sizeBytes: stored.sizeBytes,
      createdAt: nowIso(),
    })
    .returning()
    .get();
}

export function softDeleteEvidence(ctx: HubContext, id: number) {
  return (
    ctx.db
      .update(evidence)
      .set({ deletedAt: nowIso() })
      .where(eq(evidence.id, id))
      .returning()
      .get() ?? null
  );
}

export function restoreEvidence(ctx: HubContext, id: number) {
  return (
    ctx.db
      .update(evidence)
      .set({ deletedAt: null })
      .where(eq(evidence.id, id))
      .returning()
      .get() ?? null
  );
}

// ── Activities ───────────────────────────────────────────────────────────────

export function createActivity(ctx: HubContext, input: unknown) {
  const data = createActivitySchema.parse(input);
  const now = nowIso();
  const inserted = ctx.db
    .insert(activities)
    .values({
      contactId: data.contactId ?? null,
      date: data.date.value,
      datePrecision: data.date.precision,
      dateUncertain: data.date.uncertain,
      kind: data.kind,
      organisation: data.organisation,
      title: data.title,
      detail: data.detail ?? null,
      outcome: data.outcome ?? null,
      verify: data.verify ?? null,
      createdAt: now,
      updatedAt: now,
    })
    .returning()
    .get();
  syncActivitySearch(ctx, inserted.id);
  return inserted;
}

export function updateActivity(ctx: HubContext, id: number, input: unknown) {
  const data = updateActivitySchema.parse(input);
  const patch: Partial<typeof activities.$inferInsert> = {
    updatedAt: nowIso(),
  };
  if (data.contactId !== undefined) patch.contactId = data.contactId;
  if (data.date !== undefined) {
    patch.date = data.date.value;
    patch.datePrecision = data.date.precision;
    patch.dateUncertain = data.date.uncertain;
  }
  if (data.kind !== undefined) patch.kind = data.kind;
  if (data.organisation !== undefined) patch.organisation = data.organisation;
  if (data.title !== undefined) patch.title = data.title;
  if (data.detail !== undefined) patch.detail = data.detail;
  if (data.outcome !== undefined) patch.outcome = data.outcome;
  if (data.verify !== undefined) patch.verify = data.verify;

  const updated = ctx.db
    .update(activities)
    .set(patch)
    .where(eq(activities.id, id))
    .returning()
    .get();
  if (updated) syncActivitySearch(ctx, id);
  return updated ?? null;
}

export function softDeleteActivity(ctx: HubContext, id: number) {
  const updated = ctx.db
    .update(activities)
    .set({ deletedAt: nowIso(), updatedAt: nowIso() })
    .where(eq(activities.id, id))
    .returning()
    .get();
  if (updated) syncActivitySearch(ctx, id);
  return updated ?? null;
}

export function restoreActivity(ctx: HubContext, id: number) {
  const updated = ctx.db
    .update(activities)
    .set({ deletedAt: null, archivedAt: null, updatedAt: nowIso() })
    .where(eq(activities.id, id))
    .returning()
    .get();
  if (updated) syncActivitySearch(ctx, id);
  return updated ?? null;
}

export function listActivities(ctx: HubContext, includeArchived = false) {
  return ctx.db
    .select()
    .from(activities)
    .where(isNull(activities.deletedAt))
    .orderBy(desc(activities.date), desc(activities.id))
    .all()
    .filter((a) => includeArchived || !a.archivedAt);
}

/** Convert an activity (e.g. an inbound recruiter contact) into a full application. */
export function convertActivityToApplication(
  ctx: HubContext,
  activityId: number,
  overrides?: { position?: string; status?: ApplicationStatus; date?: string },
) {
  const act = ctx.db
    .select()
    .from(activities)
    .where(eq(activities.id, activityId))
    .get();
  if (!act) throw new Error(`Activity ${activityId} not found`);

  const app = createApplication(ctx, {
    companyName: act.organisation,
    contactId: act.contactId,
    date: overrides?.date ?? act.date,
    position: overrides?.position ?? act.title,
    kind: act.kind === "contact" ? "inbound" : "offer",
    status: overrides?.status ?? "draft",
    notes: [act.detail, act.outcome].filter(Boolean).join("\n") || null,
  });

  ctx.db
    .update(activities)
    .set({ convertedApplicationId: app.id, updatedAt: nowIso() })
    .where(eq(activities.id, activityId))
    .run();
  syncActivitySearch(ctx, activityId);

  return app;
}

// ── Dashboard KPIs & Stale / Next-Action Triage ──────────────────────────────

export interface TriageItem {
  kind: "next_action" | "stale" | "verify_application" | "verify_activity";
  entityType: "application" | "activity";
  entityId: number;
  title: string;
  subtitle: string;
  daysSinceLastActivity?: number;
  dueDate?: string;
}

export function getDashboardTriage(
  ctx: HubContext,
  today: string = todayBrussels(),
) {
  const s = getSettings(ctx);
  const apps = listApplications(ctx, { includeArchived: false });
  const acts = listActivities(ctx, false);

  const nonDrafts = apps.filter((a) => a.status !== "draft");
  const activeCount = nonDrafts.filter(
    (a) => !CLOSED_STATUSES.has(a.status),
  ).length;
  const interviewsCount = nonDrafts.filter((a) =>
    a.events.some(
      (e) =>
        e.kind === "invitation" || e.kind === "test" || e.kind === "interview",
    ),
  ).length;
  const responsesCount = nonDrafts.filter((a) =>
    a.events.some((e) =>
      [
        "reply",
        "invitation",
        "test",
        "interview",
        "offer",
        "rejection",
      ].includes(e.kind),
    ),
  ).length;

  const triage: TriageItem[] = [];

  for (const app of apps) {
    // 1. Due nextActionAt reminders.
    if (
      app.nextActionAt &&
      app.nextActionPrecision &&
      isDueOn(app.nextActionAt, app.nextActionPrecision, today)
    ) {
      triage.push({
        kind: "next_action",
        entityType: "application",
        entityId: app.id,
        title: `${app.companyName} — ${app.position || app.kind}`,
        subtitle: app.nextActionNote ?? app.nextActionAt,
        dueDate: app.nextActionAt,
      });
    }

    // 2. Stale waiting applications (configurable staleAfterDays, default 21d).
    if (ACTIVE_WAITING_STATUSES.has(app.status)) {
      const latestDate = app.events.reduce((latest, ev) => {
        const end = fuzzyDateBounds(ev.date, ev.datePrecision).end;
        return end.localeCompare(latest) > 0 ? end : latest;
      }, fuzzyDateBounds(app.date, app.datePrecision).end);

      const ageDays = daysBetween(latestDate, today);
      if (ageDays >= s.staleAfterDays) {
        triage.push({
          kind: "stale",
          entityType: "application",
          entityId: app.id,
          title: `${app.companyName} — ${app.position || app.kind}`,
          subtitle: `${ageDays}d`,
          daysSinceLastActivity: ageDays,
        });
      }
    }

    // 3. Verify flags on applications.
    if (app.verify) {
      triage.push({
        kind: "verify_application",
        entityType: "application",
        entityId: app.id,
        title: `${app.companyName} — ${app.position || app.kind}`,
        subtitle: app.verify,
      });
    }
  }

  for (const act of acts) {
    if (act.verify) {
      triage.push({
        kind: "verify_activity",
        entityType: "activity",
        entityId: act.id,
        title: `${act.organisation} — ${act.title}`,
        subtitle: act.verify,
      });
    }
  }

  return {
    kpis: {
      totalApplications: nonDrafts.length,
      draftsCount: apps.length - nonDrafts.length,
      activeCount,
      responsesCount,
      interviewsCount,
      activitiesCount: acts.length,
      triageCount: triage.length,
    },
    staleAfterDays: s.staleAfterDays,
    triage,
  };
}
