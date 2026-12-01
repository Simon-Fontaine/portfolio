import {
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export const APPLICATION_KINDS = [
  "offer",
  "spontaneous",
  "agency",
  "inbound",
] as const;
export type ApplicationKind = (typeof APPLICATION_KINDS)[number];

export const APPLICATION_STATUSES = [
  "draft",
  "sent",
  "in_progress",
  "on_hold",
  "offer",
  "accepted",
  "rejected",
  "declined",
  "withdrawn",
  "no_response",
  "undelivered",
] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const EVENT_KINDS = [
  "acknowledged",
  "reply",
  "invitation",
  "test",
  "interview",
  "followup",
  "message",
  "offer",
  "rejection",
  "withdrawal",
  "undelivered",
  "note",
] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

export const ACTIVITY_KINDS = [
  "forem",
  "session",
  "training",
  "test",
  "contact",
  "other",
] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

export const DOCUMENT_KINDS = ["cv", "letter"] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

export const ATTACHMENT_KINDS = [
  "cv",
  "letter",
  "internship_eval",
  "other",
] as const;
export type AttachmentKind = (typeof ATTACHMENT_KINDS)[number];

export const PROVENANCE_VALUES = [
  "original",
  "reconstructed",
  "missing",
] as const;
export type DocumentProvenance = (typeof PROVENANCE_VALUES)[number];

export const DATE_PRECISIONS = ["day", "month", "year"] as const;
export const LANGUAGES = ["fr", "en"] as const;
export type HubLanguage = (typeof LANGUAGES)[number];

export const settings = sqliteTable("settings", {
  id: integer("id").primaryKey(),
  ownerName: text("owner_name").notNull().default("Simon Fontaine"),
  ownerIntro: text("owner_intro").notNull().default(""),
  ownerSince: text("owner_since"),
  staleAfterDays: integer("stale_after_days").notNull().default(21),
  defaultLanguage: text("default_language", { enum: LANGUAGES })
    .notNull()
    .default("fr"),
  backupMirrorDir: text("backup_mirror_dir"),
  lastBackupAt: text("last_backup_at"),
  lastMirrorBackupAt: text("last_mirror_backup_at"),
  updatedAt: text("updated_at").notNull(),
});

export const companies = sqliteTable(
  "companies",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    normalizedName: text("normalized_name").notNull(),
    aliasesJson: text("aliases_json").notNull().default("[]"),
    website: text("website"),
    notes: text("notes"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    archivedAt: text("archived_at"),
    deletedAt: text("deleted_at"),
  },
  (table) => [
    uniqueIndex("companies_normalized_name_idx").on(table.normalizedName),
  ],
);

export const contacts = sqliteTable(
  "contacts",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    companyId: integer("company_id").references(() => companies.id, {
      onDelete: "set null",
    }),
    name: text("name").notNull(),
    role: text("role"),
    email: text("email"),
    phone: text("phone"),
    notes: text("notes"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    deletedAt: text("deleted_at"),
  },
  (table) => [index("contacts_company_id_idx").on(table.companyId)],
);

export const applications = sqliteTable(
  "applications",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    legacyId: integer("legacy_id"),
    companyId: integer("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    contactId: integer("contact_id").references(() => contacts.id, {
      onDelete: "set null",
    }),
    date: text("date").notNull(),
    datePrecision: text("date_precision", { enum: DATE_PRECISIONS })
      .notNull()
      .default("day"),
    dateUncertain: integer("date_uncertain", { mode: "boolean" })
      .notNull()
      .default(false),
    position: text("position").notNull().default(""),
    location: text("location"),
    kind: text("kind", { enum: APPLICATION_KINDS }).notNull().default("offer"),
    language: text("language", { enum: LANGUAGES }).notNull().default("fr"),
    channel: text("channel"),
    offerUrl: text("offer_url"),
    reference: text("reference"),
    offerText: text("offer_text"),
    offerSnapshotHtmlPath: text("offer_snapshot_html_path"),
    offerSnapshotHtmlSha256: text("offer_snapshot_html_sha256"),
    offerSnapshotPdfPath: text("offer_snapshot_pdf_path"),
    offerSnapshotPdfSha256: text("offer_snapshot_pdf_sha256"),
    status: text("status", { enum: APPLICATION_STATUSES })
      .notNull()
      .default("draft"),
    statusManualOverride: integer("status_manual_override", { mode: "boolean" })
      .notNull()
      .default(false),
    nextActionAt: text("next_action_at"),
    nextActionPrecision: text("next_action_precision", {
      enum: DATE_PRECISIONS,
    }),
    nextActionUncertain: integer("next_action_uncertain", { mode: "boolean" })
      .notNull()
      .default(false),
    nextActionNote: text("next_action_note"),
    notes: text("notes"),
    verify: text("verify"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    archivedAt: text("archived_at"),
    deletedAt: text("deleted_at"),
  },
  (table) => [
    uniqueIndex("applications_legacy_id_idx").on(table.legacyId),
    index("applications_company_id_idx").on(table.companyId),
    index("applications_status_idx").on(table.status),
    index("applications_date_idx").on(table.date),
  ],
);

export const events = sqliteTable(
  "events",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    applicationId: integer("application_id")
      .notNull()
      .references(() => applications.id, { onDelete: "cascade" }),
    contactId: integer("contact_id").references(() => contacts.id, {
      onDelete: "set null",
    }),
    date: text("date").notNull(),
    datePrecision: text("date_precision", { enum: DATE_PRECISIONS })
      .notNull()
      .default("day"),
    dateUncertain: integer("date_uncertain", { mode: "boolean" })
      .notNull()
      .default(false),
    time: text("time"),
    location: text("location"),
    kind: text("kind", { enum: EVENT_KINDS }).notNull(),
    note: text("note"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    deletedAt: text("deleted_at"),
  },
  (table) => [
    index("events_application_id_idx").on(table.applicationId),
    index("events_date_idx").on(table.date),
  ],
);

export const documents = sqliteTable(
  "documents",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    applicationId: integer("application_id").references(() => applications.id, {
      onDelete: "set null",
    }),
    kind: text("kind", { enum: DOCUMENT_KINDS }).notNull(),
    version: integer("version").notNull().default(1),
    lang: text("lang", { enum: LANGUAGES }).notNull().default("fr"),
    title: text("title").notNull(),
    slug: text("slug"),
    contentJson: text("content_json").notNull(),
    frozenProfileJson: text("frozen_profile_json"),
    locked: integer("locked", { mode: "boolean" }).notNull().default(false),
    provenance: text("provenance", { enum: PROVENANCE_VALUES })
      .notNull()
      .default("reconstructed"),
    provenanceSource: text("provenance_source"),
    provenanceNote: text("provenance_note"),
    sentAt: text("sent_at"),
    pdfRelPath: text("pdf_rel_path"),
    pdfSha256: text("pdf_sha256"),
    pdfSizeBytes: integer("pdf_size_bytes"),
    originalFileMtime: text("original_file_mtime"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    deletedAt: text("deleted_at"),
  },
  (table) => [
    index("documents_application_id_idx").on(table.applicationId),
    index("documents_slug_idx").on(table.slug),
  ],
);

export const sentAttachments = sqliteTable(
  "sent_attachments",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    applicationId: integer("application_id")
      .notNull()
      .references(() => applications.id, { onDelete: "cascade" }),
    documentId: integer("document_id").references(() => documents.id, {
      onDelete: "set null",
    }),
    label: text("label").notNull(),
    kind: text("kind", { enum: ATTACHMENT_KINDS }).notNull(),
    fileRelPath: text("file_rel_path"),
    fileSha256: text("file_sha256"),
    sizeBytes: integer("size_bytes"),
    originalFileMtime: text("original_file_mtime"),
    provenance: text("provenance", { enum: PROVENANCE_VALUES })
      .notNull()
      .default("reconstructed"),
    provenanceSource: text("provenance_source"),
    provenanceNote: text("provenance_note"),
    sentAt: text("sent_at").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("sent_attachments_app_id_idx").on(table.applicationId)],
);

export const activities = sqliteTable(
  "activities",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    legacyId: integer("legacy_id"),
    contactId: integer("contact_id").references(() => contacts.id, {
      onDelete: "set null",
    }),
    date: text("date").notNull(),
    datePrecision: text("date_precision", { enum: DATE_PRECISIONS })
      .notNull()
      .default("day"),
    dateUncertain: integer("date_uncertain", { mode: "boolean" })
      .notNull()
      .default(false),
    kind: text("kind", { enum: ACTIVITY_KINDS }).notNull().default("other"),
    organisation: text("organisation").notNull(),
    title: text("title").notNull(),
    detail: text("detail"),
    outcome: text("outcome"),
    verify: text("verify"),
    convertedApplicationId: integer("converted_application_id").references(
      () => applications.id,
      { onDelete: "set null" },
    ),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    archivedAt: text("archived_at"),
    deletedAt: text("deleted_at"),
  },
  (table) => [
    uniqueIndex("activities_legacy_id_idx").on(table.legacyId),
    index("activities_date_idx").on(table.date),
  ],
);

export const evidence = sqliteTable(
  "evidence",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    applicationId: integer("application_id").references(() => applications.id, {
      onDelete: "cascade",
    }),
    activityId: integer("activity_id").references(() => activities.id, {
      onDelete: "cascade",
    }),
    label: text("label").notNull(),
    originalFilename: text("original_filename").notNull(),
    mimeType: text("mime_type").notNull(),
    fileRelPath: text("file_rel_path").notNull(),
    fileSha256: text("file_sha256").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    createdAt: text("created_at").notNull(),
    deletedAt: text("deleted_at"),
  },
  (table) => [
    index("evidence_application_id_idx").on(table.applicationId),
    index("evidence_activity_id_idx").on(table.activityId),
  ],
);
