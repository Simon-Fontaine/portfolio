/**
 * Schema migrations, tracked with `PRAGMA user_version`.
 *
 * 1–2: the original schema (SQL files kept as written, so fresh databases go
 *      through the same path as yours did).
 * 3:   consolidation: company and contact become text, `documents.pdf_*`,
 *      `sent_attachments` and `evidence` become one `files` table with the
 *      bytes inside the database, dead columns are dropped. Nothing is lost:
 *      every value in a dropped column is moved to a kept field (see below).
 *
 * Before migrating an existing database, `db.ts` saves a snapshot in
 * `backups/` (restore it with `npm run hub:db -- rollback`).
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type Database from "better-sqlite3";
import { HUB_DIR } from "../paths";

export interface Migration {
  version: number;
  name: string;
  up: (sqlite: Database.Database, dataDir: string) => string[];
}

function sqlFile(name: string) {
  return (sqlite: Database.Database) => {
    const source = readFileSync(
      /* turbopackIgnore: true */ path.join(HUB_DIR, "migrations", name),
      "utf8",
    );
    for (const statement of source.split("--> statement-breakpoint"))
      if (statement.trim()) sqlite.exec(statement);
    return [];
  };
}

const V3_TABLES = `
CREATE TABLE settings_v3 (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  owner_name TEXT NOT NULL,
  owner_intro TEXT NOT NULL DEFAULT '',
  forem_registered_on TEXT,
  stale_after_days INTEGER NOT NULL DEFAULT 21,
  backup_dir TEXT,
  last_backup_at TEXT,
  updated_at TEXT NOT NULL
);
CREATE TABLE applications_v3 (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  company TEXT NOT NULL,
  position TEXT NOT NULL DEFAULT '',
  location TEXT,
  contact TEXT,
  kind TEXT NOT NULL DEFAULT 'offer',
  channel TEXT,
  language TEXT NOT NULL DEFAULT 'fr',
  offer_url TEXT,
  reference TEXT,
  offer_text TEXT,
  date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  next_action_at TEXT,
  next_action_note TEXT,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);
CREATE TABLE events_v3 (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  application_id INTEGER NOT NULL REFERENCES applications_v3(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  time TEXT,
  location TEXT,
  kind TEXT NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);
CREATE TABLE activities_v3 (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'other',
  organisation TEXT NOT NULL,
  title TEXT NOT NULL,
  detail TEXT,
  outcome TEXT,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);
CREATE TABLE documents_v3 (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  application_id INTEGER REFERENCES applications_v3(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  lang TEXT NOT NULL DEFAULT 'fr',
  content TEXT NOT NULL,
  locked_at TEXT,
  frozen_profile TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);
CREATE TABLE files (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  application_id INTEGER REFERENCES applications_v3(id) ON DELETE CASCADE,
  activity_id INTEGER REFERENCES activities_v3(id) ON DELETE CASCADE,
  document_id INTEGER REFERENCES documents_v3(id) ON DELETE SET NULL,
  role TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'other',
  label TEXT NOT NULL,
  filename TEXT,
  mime TEXT,
  data BLOB,
  sha256 TEXT,
  size INTEGER,
  provenance TEXT,
  provenance_note TEXT,
  sent_at TEXT,
  created_at TEXT NOT NULL,
  deleted_at TEXT
);
CREATE TABLE snippets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lang TEXT NOT NULL DEFAULT 'fr',
  title TEXT NOT NULL,
  text TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
`;

const INDEXES = `
CREATE INDEX applications_date_idx ON applications(date);
CREATE INDEX events_application_idx ON events(application_id);
CREATE INDEX documents_application_idx ON documents(application_id);
CREATE INDEX files_application_idx ON files(application_id);
CREATE INDEX files_activity_idx ON files(activity_id);
`;

type Row = Record<string, unknown>;
const str = (v: unknown) =>
  typeof v === "string" && v.trim() ? v.trim() : null;
const joinLines = (...parts: unknown[]) =>
  parts.map(str).filter(Boolean).join("\n") || null;

function isV1CvStub(content: string) {
  try {
    const parsed = JSON.parse(content) as Row;
    return parsed.source === "v1-migration" && !parsed.paragraphs;
  } catch {
    return false;
  }
}

function letterHasText(content: string) {
  try {
    const parsed = JSON.parse(content) as { paragraphs?: unknown[] };
    return (parsed.paragraphs ?? []).some((p) => str(p));
  } catch {
    return false;
  }
}

/** Old letter JSON keeps its fields; file-level keys move to columns. */
function letterContent(content: string) {
  const { id, name, lang, file, source, channel, ...rest } = JSON.parse(
    content,
  ) as Row;
  void [id, name, lang, file, source, channel];
  return JSON.stringify({ address: [], paragraphs: [], ...rest });
}

function consolidate(sqlite: Database.Database, dataDir: string): string[] {
  const warnings: string[] = [];
  const all = (sql: string) => sqlite.prepare(sql).all() as Row[];
  sqlite.exec(V3_TABLES);

  // settings: owner_since → forem_registered_on, backup_mirror_dir → backup_dir.
  sqlite.exec(`INSERT INTO settings_v3
    SELECT 1, owner_name, owner_intro, owner_since, stale_after_days, backup_mirror_dir, last_backup_at, updated_at
    FROM settings WHERE id = 1`);

  // applications: company/contact rows become text; verify, uncertain dates and
  // company website/notes move into notes; archived becomes deleted (both were
  // already excluded from the Forem report).
  const insertApp = sqlite.prepare(`INSERT INTO applications_v3 VALUES
    (@id, @company, @position, @location, @contact, @kind, @channel, @language, @offer_url,
     @reference, @offer_text, @date, @status, @next_action_at, @next_action_note, @notes,
     @created_at, @updated_at, @deleted_at)`);
  for (const a of all(`SELECT a.*, c.name AS company_name, c.website AS company_website,
      c.notes AS company_notes, ct.name AS contact_name, ct.role AS contact_role,
      ct.email AS contact_email, ct.phone AS contact_phone, ct.notes AS contact_notes
      FROM applications a JOIN companies c ON c.id = a.company_id
      LEFT JOIN contacts ct ON ct.id = a.contact_id`)) {
    const contact = str(a.contact_name)
      ? [
          str(a.contact_role)
            ? `${a.contact_name} (${a.contact_role})`
            : a.contact_name,
          str(a.contact_email),
          str(a.contact_phone),
        ]
          .filter(Boolean)
          .join(" – ")
      : null;
    insertApp.run({
      ...a,
      company: a.company_name,
      contact,
      next_action_at: a.next_action_at ?? null,
      notes: joinLines(
        a.notes,
        str(a.verify) && `À vérifier : ${a.verify}`,
        a.date_uncertain ? "Date approximative." : null,
        str(a.company_website) && `Site : ${a.company_website}`,
        a.company_notes,
        a.contact_notes,
      ),
      deleted_at: a.deleted_at ?? a.archived_at ?? null,
    });
  }

  sqlite.exec(`INSERT INTO events_v3
    SELECT id, application_id, date, time, location, kind,
      CASE WHEN date_uncertain THEN trim(coalesce(note, '') || ' (date approximative)') ELSE note END,
      created_at, updated_at, deleted_at
    FROM events`);

  const insertActivity = sqlite.prepare(`INSERT INTO activities_v3 VALUES
    (@id, @date, @kind, @organisation, @title, @detail, @outcome, @notes, @created_at, @updated_at, @deleted_at)`);
  for (const a of all("SELECT * FROM activities"))
    insertActivity.run({
      ...a,
      notes: joinLines(
        str(a.verify) && `À vérifier : ${a.verify}`,
        a.date_uncertain ? "Date approximative." : null,
        a.converted_application_id
          ? `Devenue la candidature n° ${a.converted_application_id}.`
          : null,
      ),
      deleted_at: a.deleted_at ?? a.archived_at ?? null,
    });

  // documents: keep the ones with real content (letters with text, CVs made in
  // the hub). v1 CV stubs only pointed at a variant; their PDF lives on in `files`.
  const keptDocs = new Map<number, number>();
  const insertDoc = sqlite.prepare(`INSERT INTO documents_v3 VALUES
    (NULL, @application_id, @kind, @title, @lang, @content, @locked_at, @frozen_profile_json,
     @created_at, @updated_at, @deleted_at)`);
  const oldDocs = all("SELECT * FROM documents ORDER BY id");
  for (const d of oldDocs) {
    const content = String(d.content_json);
    const keep =
      d.kind === "letter" ? letterHasText(content) : !isV1CvStub(content);
    if (!keep) continue;
    const result = insertDoc.run({
      ...d,
      content: d.kind === "letter" ? letterContent(content) : content,
      locked_at: d.locked ? (d.sent_at ?? d.updated_at) : null,
    });
    keptDocs.set(Number(d.id), Number(result.lastInsertRowid));
  }

  const readBytes = (rel: unknown, sha: unknown, what: string) => {
    if (!str(rel)) return null;
    const full = path.join(dataDir, String(rel));
    if (!existsSync(full)) {
      warnings.push(`${what}: file ${rel} not found on disk`);
      return null;
    }
    const data = readFileSync(full);
    const actual = createHash("sha256").update(data).digest("hex");
    if (str(sha) && actual !== sha)
      warnings.push(`${what}: SHA-256 of ${rel} does not match the record`);
    return data;
  };
  const provenanceNote = (r: Row) =>
    [str(r.provenance_source), str(r.provenance_note)]
      .filter(Boolean)
      .join(" — ") || null;
  const insertFile = sqlite.prepare(`INSERT INTO files VALUES
    (NULL, @application_id, @activity_id, @document_id, @role, @kind, @label, @filename, @mime,
     @data, @sha256, @size, @provenance, @provenance_note, @sent_at, @created_at, @deleted_at)`);
  const pdfName = (label: string) =>
    label.toLowerCase().endsWith(".pdf") ? label : `${label}.pdf`;

  // Sent attachments → sent files (internship evaluations become kind "other").
  const attached = new Set<number>();
  for (const s of all("SELECT * FROM sent_attachments ORDER BY id")) {
    if (s.document_id) attached.add(Number(s.document_id));
    const data = readBytes(
      s.file_rel_path,
      s.file_sha256,
      `attachment ${s.id}`,
    );
    insertFile.run({
      application_id: s.application_id,
      activity_id: null,
      document_id: s.document_id
        ? (keptDocs.get(Number(s.document_id)) ?? null)
        : null,
      role: "sent",
      kind: s.kind === "cv" || s.kind === "letter" ? s.kind : "other",
      label: s.label,
      filename: data ? pdfName(String(s.label)) : null,
      mime: data ? "application/pdf" : null,
      data,
      sha256: data ? s.file_sha256 : null,
      size: data ? data.length : null,
      provenance: s.provenance,
      provenance_note: provenanceNote(s),
      sent_at: s.sent_at,
      created_at: s.created_at,
      deleted_at: null,
    });
  }
  // Sent documents with no attachment row (an unlinked letter, a web-form message).
  for (const d of oldDocs) {
    const sent = d.locked || d.sent_at;
    if (!sent || attached.has(Number(d.id))) continue;
    const data = readBytes(d.pdf_rel_path, d.pdf_sha256, `document ${d.id}`);
    insertFile.run({
      application_id: d.application_id ?? null,
      activity_id: null,
      document_id: keptDocs.get(Number(d.id)) ?? null,
      role: "sent",
      kind: d.kind,
      label: d.title,
      filename: data ? pdfName(String(d.title)) : null,
      mime: data ? "application/pdf" : null,
      data,
      sha256: data ? d.pdf_sha256 : null,
      size: data ? data.length : null,
      provenance: d.provenance,
      provenance_note: provenanceNote(d),
      sent_at: d.sent_at ?? d.updated_at,
      created_at: d.created_at,
      deleted_at: d.deleted_at ?? null,
    });
  }
  // Uploaded proofs.
  for (const e of all("SELECT * FROM evidence ORDER BY id")) {
    const data = readBytes(e.file_rel_path, e.file_sha256, `evidence ${e.id}`);
    insertFile.run({
      application_id: e.application_id,
      activity_id: e.activity_id,
      document_id: null,
      role: "proof",
      kind: "other",
      label: e.label,
      filename: e.original_filename,
      mime: e.mime_type,
      data,
      sha256: data ? e.file_sha256 : null,
      size: data ? data.length : null,
      provenance: null,
      provenance_note: null,
      sent_at: null,
      created_at: e.created_at,
      deleted_at: e.deleted_at,
    });
  }
  // Saved offer pages become proofs of the offer.
  for (const a of all(
    "SELECT id, offer_snapshot_html_path AS p, offer_snapshot_html_sha256 AS s, created_at FROM applications WHERE offer_snapshot_html_path IS NOT NULL",
  )) {
    const data = readBytes(a.p, a.s, `offer snapshot of application ${a.id}`);
    if (!data) continue;
    insertFile.run({
      application_id: a.id,
      activity_id: null,
      document_id: null,
      role: "proof",
      kind: "other",
      label: "Page de l'offre (copie)",
      filename: "offre.html",
      mime: "text/html",
      data,
      sha256: a.s,
      size: data.length,
      provenance: null,
      provenance_note: null,
      sent_at: null,
      created_at: a.created_at,
      deleted_at: null,
    });
  }

  sqlite.exec(`
    DROP TABLE IF EXISTS search_index;
    DROP TABLE evidence;
    DROP TABLE sent_attachments;
    DROP TABLE documents;
    DROP TABLE events;
    DROP TABLE activities;
    DROP TABLE applications;
    DROP TABLE contacts;
    DROP TABLE companies;
    DROP TABLE settings;
    DROP TABLE IF EXISTS __drizzle_migrations;
    ALTER TABLE settings_v3 RENAME TO settings;
    ALTER TABLE applications_v3 RENAME TO applications;
    ALTER TABLE events_v3 RENAME TO events;
    ALTER TABLE activities_v3 RENAME TO activities;
    ALTER TABLE documents_v3 RENAME TO documents;
    ${INDEXES}
  `);
  return warnings;
}

export const MIGRATIONS: Migration[] = [
  { version: 1, name: "initial schema", up: sqlFile("0001_init.sql") },
  { version: 2, name: "search index", up: sqlFile("0002_fts5_search.sql") },
  { version: 3, name: "consolidation", up: consolidate },
];

export const LATEST_VERSION = MIGRATIONS[MIGRATIONS.length - 1].version;
