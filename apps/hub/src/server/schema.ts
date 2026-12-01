/**
 * The hub database: one SQLite file. Binary files (sent PDFs, proofs) are
 * stored as BLOBs, so a backup is a single file and no path from the data ever
 * touches the filesystem.
 */
import {
  blob,
  index,
  integer,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";

import {
  ACTIVITY_KINDS,
  APPLICATION_KINDS,
  APPLICATION_STATUSES,
  DOCUMENT_KINDS,
  EVENT_KINDS,
  FILE_KINDS,
  FILE_ROLES,
  LANGUAGES,
  PROVENANCES,
} from "./enums";

export * from "./enums";

const timestamps = {
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
};

export const settings = sqliteTable("settings", {
  id: integer("id").primaryKey(),
  ownerName: text("owner_name").notNull(),
  ownerIntro: text("owner_intro").notNull().default(""),
  foremRegisteredOn: text("forem_registered_on"),
  staleAfterDays: integer("stale_after_days").notNull().default(21),
  backupDir: text("backup_dir"),
  lastBackupAt: text("last_backup_at"),
  updatedAt: text("updated_at").notNull(),
});

export const applications = sqliteTable(
  "applications",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    company: text("company").notNull(),
    position: text("position").notNull().default(""),
    location: text("location"),
    contact: text("contact"),
    kind: text("kind", { enum: APPLICATION_KINDS }).notNull().default("offer"),
    channel: text("channel"),
    language: text("language", { enum: LANGUAGES }).notNull().default("fr"),
    offerUrl: text("offer_url"),
    reference: text("reference"),
    offerText: text("offer_text"),
    /** `YYYY-MM-DD`, or `YYYY-MM` / `YYYY` when only the month or year is known. */
    date: text("date").notNull(),
    status: text("status", { enum: APPLICATION_STATUSES })
      .notNull()
      .default("draft"),
    nextActionAt: text("next_action_at"),
    nextActionNote: text("next_action_note"),
    notes: text("notes"),
    ...timestamps,
    deletedAt: text("deleted_at"),
  },
  (t) => [index("applications_date_idx").on(t.date)],
);

export const events = sqliteTable(
  "events",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    applicationId: integer("application_id")
      .notNull()
      .references(() => applications.id, { onDelete: "cascade" }),
    /** `YYYY-MM-DD`, or `YYYY-MM` / `YYYY` when only the month or year is known. */
    date: text("date").notNull(),
    time: text("time"),
    location: text("location"),
    kind: text("kind", { enum: EVENT_KINDS }).notNull(),
    note: text("note"),
    ...timestamps,
    deletedAt: text("deleted_at"),
  },
  (t) => [index("events_application_idx").on(t.applicationId)],
);

export const activities = sqliteTable("activities", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  date: text("date").notNull(),
  kind: text("kind", { enum: ACTIVITY_KINDS }).notNull().default("other"),
  organisation: text("organisation").notNull(),
  title: text("title").notNull(),
  detail: text("detail"),
  outcome: text("outcome"),
  /** Private: never printed in the Forem report. */
  notes: text("notes"),
  ...timestamps,
  deletedAt: text("deleted_at"),
});

export const documents = sqliteTable(
  "documents",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    applicationId: integer("application_id").references(() => applications.id, {
      onDelete: "cascade",
    }),
    kind: text("kind", { enum: DOCUMENT_KINDS }).notNull(),
    /** File name without `.pdf`. */
    title: text("title").notNull(),
    lang: text("lang", { enum: LANGUAGES }).notNull().default("fr"),
    /** JSON: `CvDocumentContent` or `LetterContent`. */
    content: text("content").notNull(),
    /** Set when the document was sent: it can no longer change. */
    lockedAt: text("locked_at"),
    /** CVs: the resolved profile at the moment it was sent (JSON). */
    frozenProfile: text("frozen_profile"),
    ...timestamps,
    deletedAt: text("deleted_at"),
  },
  (t) => [index("documents_application_idx").on(t.applicationId)],
);

export const files = sqliteTable(
  "files",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    applicationId: integer("application_id").references(() => applications.id, {
      onDelete: "cascade",
    }),
    activityId: integer("activity_id").references(() => activities.id, {
      onDelete: "cascade",
    }),
    documentId: integer("document_id").references(() => documents.id, {
      onDelete: "set null",
    }),
    role: text("role", { enum: FILE_ROLES }).notNull(),
    kind: text("kind", { enum: FILE_KINDS }).notNull().default("other"),
    label: text("label").notNull(),
    filename: text("filename"),
    mime: text("mime"),
    /** NULL when the bytes were never archived (`missing`). */
    data: blob("data", { mode: "buffer" }),
    sha256: text("sha256"),
    size: integer("size"),
    /** Sent files only. */
    provenance: text("provenance", { enum: PROVENANCES }),
    provenanceNote: text("provenance_note"),
    sentAt: text("sent_at"),
    createdAt: text("created_at").notNull(),
    deletedAt: text("deleted_at"),
  },
  (t) => [
    index("files_application_idx").on(t.applicationId),
    index("files_activity_idx").on(t.activityId),
  ],
);

/** Reusable cover-letter paragraphs. */
export const snippets = sqliteTable("snippets", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  lang: text("lang", { enum: LANGUAGES }).notNull().default("fr"),
  title: text("title").notNull(),
  text: text("text").notNull(),
  ...timestamps,
});

export type ApplicationRow = typeof applications.$inferSelect;
export type EventRow = typeof events.$inferSelect;
export type ActivityRow = typeof activities.$inferSelect;
export type DocumentRow = typeof documents.$inferSelect;
export type FileRow = typeof files.$inferSelect;
export type SnippetRow = typeof snippets.$inferSelect;
export type SettingsRow = typeof settings.$inferSelect;
