/**
 * Lossless, idempotent, transaction-wrapped v1 → SQLite migration.
 *
 * Reads:
 *   - `<dataDir>/job-search.json` (14 applications, 9 activities, owner info)
 *   - `<dataDir>/letters/*.md` (7 cover letters)
 *   - Original legacy `@react-pdf/renderer` PDFs from `originalsDirs`
 *     (defaulting to `<dataDir>/originals`, `<dataDir>/baseline/pdfs/cvs`,
 *     `<dataDir>/baseline/pdfs/letters`)
 *
 * Safety guarantees:
 *   1. `dryRun: true` reports everything without creating/modifying any DB row or file.
 *   2. Real run backs up `job-search.json` and `letters/` into `<dataDir>/backups/v1-pre-migration-<ts>/` first.
 *   3. Entire DB write executes inside a single SQLite transaction.
 *   4. Re-running is strictly idempotent (zero duplicates; also backfills any
 *      previously missing original attachment if supplied later via `originalsDirs`).
 *   5. Never substitutes newly regenerated PDFs for missing originals — marks
 *      any missing original clearly as `missingOriginal: true` / `reconstructed: true`.
 */
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
} from "node:fs";
import path from "node:path";
import { parseMarkdown } from "@portfolio/content/read";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { nowIso, parseFuzzyDateInput } from "../dates";
import type { HubContext } from "../db/client";
import {
  ACTIVITY_KINDS,
  APPLICATION_KINDS,
  APPLICATION_STATUSES,
  activities,
  applications,
  companies,
  contacts,
  documents,
  EVENT_KINDS,
  events,
  sentAttachments,
  settings,
} from "../db/schema";
import { storeBinaryFile } from "../files";
import { normalizeCompanyName } from "../normalize";
import { rebuildSearchIndex } from "./search";

const v1EventSchema = z.object({
  date: z.string(),
  kind: z.enum(EVENT_KINDS),
  note: z.string().optional(),
});

const v1ApplicationSchema = z.object({
  id: z.number().int().positive(),
  date: z.string(),
  company: z.string(),
  position: z.string().optional(),
  location: z.string().optional(),
  kind: z.enum(APPLICATION_KINDS),
  channel: z.string().optional(),
  reference: z.string().optional(),
  contact: z.string().optional(),
  status: z.enum(APPLICATION_STATUSES),
  remind: z.string().optional(),
  cv: z.string().optional(),
  letter: z.string().optional(),
  notes: z.string().optional(),
  verify: z.string().optional(),
  events: z.array(v1EventSchema).default([]),
});

const v1ActivitySchema = z.object({
  id: z.number().int().positive(),
  date: z.string(),
  kind: z.enum(ACTIVITY_KINDS),
  organisation: z.string(),
  title: z.string(),
  detail: z.string().optional(),
  outcome: z.string().optional(),
  verify: z.string().optional(),
});

const v1JobSearchSchema = z.object({
  version: z.literal(1),
  owner: z.object({
    name: z.string(),
    intro: z.string().optional(),
    since: z.string().optional(),
  }),
  applications: z.array(v1ApplicationSchema),
  activities: z.array(v1ActivitySchema),
});

interface ParsedV1Letter {
  id: string;
  file: string;
  name: string;
  lang: "fr" | "en";
  cv?: string;
  date?: string;
  place?: string;
  company?: string;
  contact?: string;
  address: string[];
  role?: string;
  subject?: string;
  greeting?: string;
  closing?: string;
  paragraphs: string[];
  rawMarkdown: string;
}

export interface OriginalFileMatch {
  filename: string;
  sourcePath: string;
  sizeBytes: number;
  mtimeIso: string;
  buffer: Buffer;
}

export interface MissingOrReconstructedRecord {
  applicationLegacyId: number | null;
  company: string;
  kind: "cv" | "letter" | "internship_eval";
  expectedFilename: string;
  reason: string;
}

export interface DataVerificationCheck {
  label: string;
  ok: boolean;
  detail: string;
}

export interface V1MigrationReport {
  dryRun: boolean;
  sourceJsonPath: string;
  lettersDir: string;
  v1BackupDir: string | null;
  sourceCounts: {
    applications: number;
    events: number;
    activities: number;
    letters: number;
  };
  insertedCounts: {
    companies: number;
    contacts: number;
    applications: number;
    events: number;
    documents: number;
    sentAttachments: number;
    activities: number;
  };
  updatedAttachments: number;
  skippedExisting: {
    applications: number;
    activities: number;
    documents: number;
  };
  dbTotalsAfter: {
    companies: number;
    contacts: number;
    applications: number;
    events: number;
    documents: number;
    sentAttachments: number;
    activities: number;
    evidence: number;
  };
  attachedOriginals: {
    filename: string;
    sourcePath: string;
    sha256: string;
    sizeBytes: number;
    originalFileMtime: string;
    usedCount: number;
  }[];
  missingOrReconstructed: MissingOrReconstructedRecord[];
  verificationChecks: DataVerificationCheck[];
}

export interface MigrateV1Options {
  dryRun?: boolean;
  v1JsonPath?: string;
  lettersDir?: string;
  originalsDirs?: string[];
}

const INTERNSHIP_EVAL_FILENAME = "Simon_Fontaine_Evaluation_Stage_3D-Side.pdf";

function deriveLetterPdfBaseName(id: string): string {
  const withoutDate = id.replace(/^\d{4}-\d{2}-/, "");
  const parts = withoutDate
    .split("-")
    .filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1));
  return `Simon_Fontaine_LM_${parts.join("_")}`;
}

function loadV1Letters(lettersDir: string): ParsedV1Letter[] {
  if (!existsSync(lettersDir)) return [];
  const files = readdirSync(lettersDir)
    .filter((f) => f.endsWith(".md"))
    .sort();
  return files.map((fileName) => {
    const fullPath = path.join(lettersDir, fileName);
    const rawMarkdown = readFileSync(fullPath, "utf8");
    const { data, body } = parseMarkdown(rawMarkdown, fullPath);
    const meta = (data && typeof data === "object" ? data : {}) as Record<
      string,
      unknown
    >;
    const id = path.basename(fileName, ".md");
    const lang = meta.lang === "en" ? "en" : "fr";
    const name =
      typeof meta.name === "string" && meta.name.trim()
        ? meta.name.trim()
        : deriveLetterPdfBaseName(id);
    const paragraphs = body
      .split(/\n{2,}/)
      .map((p) => p.replace(/\n+/g, " ").trim())
      .filter(Boolean);

    return {
      id,
      file: fullPath,
      name,
      lang,
      cv: typeof meta.cv === "string" ? meta.cv : undefined,
      date: typeof meta.date === "string" ? meta.date : undefined,
      place: typeof meta.place === "string" ? meta.place : undefined,
      company: typeof meta.company === "string" ? meta.company : undefined,
      contact: typeof meta.contact === "string" ? meta.contact : undefined,
      address: Array.isArray(meta.address)
        ? meta.address.map((x) => String(x))
        : [],
      role: typeof meta.role === "string" ? meta.role : undefined,
      subject: typeof meta.subject === "string" ? meta.subject : undefined,
      greeting: typeof meta.greeting === "string" ? meta.greeting : undefined,
      closing: typeof meta.closing === "string" ? meta.closing : undefined,
      paragraphs,
      rawMarkdown,
    };
  });
}

function findOriginalPdf(
  filename: string,
  searchDirs: string[],
): OriginalFileMatch | null {
  for (const dir of searchDirs) {
    if (!existsSync(dir)) continue;
    const candidate = path.join(dir, filename);
    if (existsSync(candidate)) {
      const st = statSync(candidate);
      return {
        filename,
        sourcePath: candidate,
        sizeBytes: st.size,
        mtimeIso: st.mtime.toISOString(),
        buffer: readFileSync(candidate),
      };
    }
  }
  return null;
}

function parseContactNameAndRole(raw: string): {
  name: string;
  role: string | null;
} {
  const m = raw.trim().match(/^(.+?)\s*\(([^)]+)\)\s*$/);
  if (m) {
    return { name: m[1].trim(), role: m[2].trim() };
  }
  return { name: raw.trim(), role: null };
}

function expectedCvFilename(
  cvSlug: string | undefined,
  lang: "fr" | "en",
): string {
  const langUpper = lang.toUpperCase();
  if (cvSlug === "cybersecurity") {
    return `Simon_Fontaine_CV_Cybersecurity_${langUpper}.pdf`;
  }
  return `Simon_Fontaine_CV_${langUpper}.pdf`;
}

function mentionsInternshipEvaluation(
  notes: string | undefined,
  letter: ParsedV1Letter | undefined,
): boolean {
  const haystack = [notes ?? "", ...(letter?.paragraphs ?? [])]
    .join(" ")
    .toLowerCase();
  return (
    haystack.includes("évaluation de stage") ||
    haystack.includes("evaluation de stage") ||
    haystack.includes("internship evaluation")
  );
}

function runDataVerificationChecks(
  v1: z.infer<typeof v1JobSearchSchema>,
): DataVerificationCheck[] {
  const checks: DataVerificationCheck[] = [];

  // 1. Mutualité chrétienne (both applications): 2026-11-19, jobs.cm.be, Aéropolis Schaerbeek, active
  const cmApps = v1.applications.filter(
    (a) => normalizeCompanyName(a.company) === "mutualite chretienne",
  );
  const cmOk =
    cmApps.length === 2 &&
    cmApps.every(
      (a) =>
        a.date === "2026-11-19" &&
        (a.channel ?? "").includes("jobs.cm.be") &&
        (a.location ?? "").includes("Aéropolis") &&
        (a.location ?? "").includes("Schaerbeek") &&
        a.status === "sent",
    );
  checks.push({
    label:
      "Mutualité chrétienne (2 apps: 19/11/2026, jobs.cm.be, Aéropolis Schaerbeek, active)",
    ok: cmOk,
    detail: cmApps
      .map(
        (a) =>
          `#${a.id} ${a.position} (${a.date}, ${a.location}, ${a.channel}, ${a.status})`,
      )
      .join(" | "),
  });

  // 2. NN: spontaneous 17/11/2026, Workday portal, letter + CV + eval, New Applicant as of 01/12/2026
  const nn = v1.applications.find(
    (a) => normalizeCompanyName(a.company) === "nn",
  );
  const nnOk = Boolean(
    nn &&
      nn.date === "2026-11-17" &&
      nn.kind === "spontaneous" &&
      (nn.channel ?? "").includes("Workday") &&
      nn.letter === "2026-11-nn" &&
      nn.events.some(
        (e) =>
          e.date === "2026-12-01" && (e.note ?? "").includes("New Applicant"),
      ),
  );
  checks.push({
    label:
      "NN (spontaneous 17/11/2026, Workday portal, New Applicant 01/12/2026)",
    ok: nnOk,
    detail: nn
      ? `#${nn.id} ${nn.kind} (${nn.date}, ${nn.channel}, letter=${nn.letter})`
      : "missing",
  });

  // 3. Randstad: Ouvrier de production, Braine-l'Alleud, 24/11/2026, randstad.be, JN -112025-535926
  const randstad = v1.applications.find(
    (a) => normalizeCompanyName(a.company) === "randstad",
  );
  const randstadOk = Boolean(
    randstad &&
      randstad.position === "Ouvrier de production" &&
      randstad.location === "Braine-l'Alleud" &&
      randstad.date === "2026-11-24" &&
      (randstad.channel ?? "").includes("randstad.be") &&
      randstad.reference === "JN -112025-535926",
  );
  checks.push({
    label:
      "Randstad (Ouvrier de production, Braine-l'Alleud, 24/11/2026, JN -112025-535926)",
    ok: randstadOk,
    detail: randstad
      ? `#${randstad.id} ${randstad.position} (${randstad.date}, ${randstad.location}, ref=${randstad.reference})`
      : "missing",
  });

  return checks;
}

function backupV1SourceFiles(
  dataDir: string,
  v1JsonPath: string,
  lettersDir: string,
): string {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const backupDir = path.join(dataDir, "backups", `v1-pre-migration-${stamp}`);
  mkdirSync(backupDir, { recursive: true });
  copyFileSync(v1JsonPath, path.join(backupDir, "job-search.json"));
  if (existsSync(lettersDir)) {
    const destLetters = path.join(backupDir, "letters");
    mkdirSync(destLetters, { recursive: true });
    for (const file of readdirSync(lettersDir)) {
      if (file.endsWith(".md")) {
        copyFileSync(path.join(lettersDir, file), path.join(destLetters, file));
      }
    }
  }
  return backupDir;
}

export function migrateV1Data(
  ctx: HubContext,
  options: MigrateV1Options = {},
): V1MigrationReport {
  const dryRun = options.dryRun ?? false;
  const sourceJsonPath =
    options.v1JsonPath ?? path.join(ctx.dataDir, "job-search.json");
  const lettersDir = options.lettersDir ?? path.join(ctx.dataDir, "letters");

  if (!existsSync(sourceJsonPath)) {
    throw new Error(`v1 source file not found: ${sourceJsonPath}`);
  }

  const v1 = v1JobSearchSchema.parse(
    JSON.parse(readFileSync(sourceJsonPath, "utf8")),
  );
  const letters = loadV1Letters(lettersDir);
  const letterById = new Map(letters.map((l) => [l.id, l]));

  const originalsDirs = [
    ...(options.originalsDirs ?? []),
    path.join(ctx.dataDir, "originals"),
    path.join(ctx.dataDir, "baseline", "pdfs", "cvs"),
    path.join(ctx.dataDir, "baseline", "pdfs", "letters"),
  ];

  const verificationChecks = runDataVerificationChecks(v1);

  const attachedOriginalsMap = new Map<
    string,
    {
      filename: string;
      sourcePath: string;
      sha256: string;
      sizeBytes: number;
      originalFileMtime: string;
      usedCount: number;
    }
  >();
  const missingOrReconstructed: MissingOrReconstructedRecord[] = [];

  const insertedCounts = {
    companies: 0,
    contacts: 0,
    applications: 0,
    events: 0,
    documents: 0,
    sentAttachments: 0,
    activities: 0,
  };
  let updatedAttachments = 0;
  const skippedExisting = {
    applications: 0,
    activities: 0,
    documents: 0,
  };

  // Pre-resolve and store (only when !dryRun) original PDFs.
  const resolvedOriginals = new Map<
    string,
    {
      match: OriginalFileMatch;
      stored?: { relPath: string; sha256: string; sizeBytes: number };
    }
  >();

  const lookupOriginal = (filename: string) => {
    const cached = resolvedOriginals.get(filename);
    if (cached) return cached;
    const match = findOriginalPdf(filename, originalsDirs);
    if (!match) return null;
    const stored = dryRun
      ? undefined
      : storeBinaryFile(ctx.dataDir, "sent", match.filename, match.buffer);
    const entry = { match, stored };
    resolvedOriginals.set(filename, entry);
    return entry;
  };

  const trackOriginalUse = (
    entry: NonNullable<ReturnType<typeof lookupOriginal>>,
  ) => {
    const existing = attachedOriginalsMap.get(entry.match.filename);
    if (existing) {
      existing.usedCount++;
      return;
    }
    attachedOriginalsMap.set(entry.match.filename, {
      filename: entry.match.filename,
      sourcePath: entry.match.sourcePath,
      sha256: entry.stored?.sha256 ?? "(dry-run)",
      sizeBytes: entry.match.sizeBytes,
      originalFileMtime: entry.match.mtimeIso,
      usedCount: 1,
    });
  };

  // Automatic backup of v1 JSON + letters before touching SQLite.
  const v1BackupDir = dryRun
    ? null
    : backupV1SourceFiles(ctx.dataDir, sourceJsonPath, lettersDir);

  const now = nowIso();
  const linkedLetterIds = new Set<string>();

  const runMigrationBody = () => {
    // 1. Settings (owner metadata)
    const ownerSinceParsed = v1.owner.since
      ? parseFuzzyDateInput(v1.owner.since)
      : null;
    if (!dryRun) {
      ctx.db
        .update(settings)
        .set({
          ownerName: v1.owner.name,
          ownerIntro: v1.owner.intro ?? "",
          ownerSince: ownerSinceParsed?.value ?? null,
          updatedAt: now,
        })
        .where(eq(settings.id, 1))
        .run();
    }

    // Track simulated companies during dry-run to report accurate insert counts.
    const existingCompanyMap = new Map(
      ctx.db
        .select()
        .from(companies)
        .where(isNull(companies.deletedAt))
        .all()
        .map((c) => [c.normalizedName, c]),
    );
    const dryCompanies = new Set<string>(existingCompanyMap.keys());
    const dryContacts = new Set<string>(
      ctx.db
        .select()
        .from(contacts)
        .where(isNull(contacts.deletedAt))
        .all()
        .map((c) => `${c.companyId ?? 0}:${c.name.toLowerCase()}`),
    );

    // 2. Applications + Companies + Contacts + Events + Original Sent Docs/Attachments
    for (const app of v1.applications) {
      const normalizedCo = normalizeCompanyName(app.company);
      let companyId = existingCompanyMap.get(normalizedCo)?.id ?? 0;

      if (!dryCompanies.has(normalizedCo)) {
        dryCompanies.add(normalizedCo);
        insertedCounts.companies++;
        if (!dryRun) {
          const insertedCo = ctx.db
            .insert(companies)
            .values({
              name: app.company.trim(),
              normalizedName: normalizedCo,
              aliasesJson: "[]",
              createdAt: now,
              updatedAt: now,
            })
            .returning()
            .get();
          existingCompanyMap.set(normalizedCo, insertedCo);
          companyId = insertedCo.id;
        }
      }

      let contactId: number | null = null;
      if (app.contact?.trim()) {
        const parsedContact = parseContactNameAndRole(app.contact);
        const contactKey = `${companyId}:${parsedContact.name.toLowerCase()}`;
        if (!dryRun) {
          const existingContact = ctx.db
            .select()
            .from(contacts)
            .where(
              and(
                eq(contacts.companyId, companyId),
                eq(contacts.name, parsedContact.name),
                isNull(contacts.deletedAt),
              ),
            )
            .get();
          if (existingContact) {
            contactId = existingContact.id;
          } else {
            const insertedCt = ctx.db
              .insert(contacts)
              .values({
                companyId,
                name: parsedContact.name,
                role: parsedContact.role,
                createdAt: now,
                updatedAt: now,
              })
              .returning()
              .get();
            contactId = insertedCt.id;
            insertedCounts.contacts++;
          }
        } else if (!dryContacts.has(contactKey)) {
          dryContacts.add(contactKey);
          insertedCounts.contacts++;
        }
      }

      const letter = app.letter ? letterById.get(app.letter) : undefined;
      if (letter) linkedLetterIds.add(letter.id);
      const appLang: "fr" | "en" = letter?.lang ?? "fr";

      const parsedDate = parseFuzzyDateInput(app.date);
      if (!parsedDate) {
        throw new Error(`Invalid v1 application #${app.id} date: ${app.date}`);
      }
      const parsedRemind = app.remind ? parseFuzzyDateInput(app.remind) : null;
      const isHttpRef = Boolean(
        app.reference && /^https?:\/\//i.test(app.reference.trim()),
      );

      // Enrich NN note with source "NN Local Website" if missing (Step 4 Req #2).
      let notes = app.notes ?? null;
      if (
        normalizedCo === "nn" &&
        notes &&
        !notes.includes("NN Local Website")
      ) {
        notes = `${notes} Source : NN Local Website.`;
      }

      const existingApp = ctx.db
        .select()
        .from(applications)
        .where(eq(applications.legacyId, app.id))
        .get();

      let appId = existingApp?.id ?? 0;
      if (existingApp) {
        skippedExisting.applications++;
      } else {
        insertedCounts.applications++;
        if (!dryRun) {
          const insertedApp = ctx.db
            .insert(applications)
            .values({
              legacyId: app.id,
              companyId,
              contactId,
              date: parsedDate.value,
              datePrecision: parsedDate.precision,
              dateUncertain: parsedDate.uncertain,
              position: app.position ?? "",
              location: app.location ?? null,
              kind: app.kind,
              language: appLang,
              channel: app.channel ?? null,
              offerUrl:
                isHttpRef && app.reference ? app.reference.trim() : null,
              reference: app.reference ?? null,
              status: app.status,
              statusManualOverride: true,
              nextActionAt: parsedRemind?.value ?? null,
              nextActionPrecision: parsedRemind?.precision ?? null,
              nextActionUncertain: parsedRemind?.uncertain ?? false,
              nextActionNote: parsedRemind ? "Relancer (rappel prévu)" : null,
              notes,
              verify: app.verify ?? null,
              createdAt: now,
              updatedAt: now,
            })
            .returning()
            .get();
          appId = insertedApp.id;
        }
      }

      // Events (idempotent by applicationId + date + kind + note)
      for (const ev of app.events) {
        const evDate = parseFuzzyDateInput(ev.date);
        if (!evDate) {
          throw new Error(
            `Invalid v1 event date on app #${app.id}: ${ev.date}`,
          );
        }
        const existingEv = appId
          ? ctx.db
              .select()
              .from(events)
              .where(
                and(
                  eq(events.applicationId, appId),
                  eq(events.date, evDate.value),
                  eq(events.kind, ev.kind),
                  isNull(events.deletedAt),
                ),
              )
              .all()
              .find((e) => (e.note ?? "") === (ev.note ?? ""))
          : undefined;
        if (!existingEv) {
          insertedCounts.events++;
          if (!dryRun) {
            ctx.db
              .insert(events)
              .values({
                applicationId: appId,
                date: evDate.value,
                datePrecision: evDate.precision,
                dateUncertain: evDate.uncertain,
                kind: ev.kind,
                note: ev.note ?? null,
                createdAt: now,
                updatedAt: now,
              })
              .run();
          }
        }
      }

      // Attached original CV (for every non-draft application)
      const cvSlug = app.cv ?? "generic";
      const cvFilename = expectedCvFilename(cvSlug, appLang);
      const cvOrig = lookupOriginal(cvFilename);
      if (cvOrig) {
        trackOriginalUse(cvOrig);
      } else {
        missingOrReconstructed.push({
          applicationLegacyId: app.id,
          company: app.company,
          kind: "cv",
          expectedFilename: cvFilename,
          reason:
            "Original legacy @react-pdf CV file not found in search paths",
        });
      }

      const existingCvDoc = appId
        ? ctx.db
            .select()
            .from(documents)
            .where(
              and(
                eq(documents.applicationId, appId),
                eq(documents.kind, "cv"),
                eq(documents.slug, cvSlug),
                isNull(documents.deletedAt),
              ),
            )
            .get()
        : undefined;

      let cvDocId = existingCvDoc?.id ?? null;
      if (existingCvDoc) {
        skippedExisting.documents++;
        if (!dryRun && existingCvDoc.reconstructed && cvOrig?.stored) {
          ctx.db
            .update(documents)
            .set({
              reconstructed: false,
              pdfRelPath: cvOrig.stored.relPath,
              pdfSha256: cvOrig.stored.sha256,
              pdfSizeBytes: cvOrig.stored.sizeBytes,
              originalFileMtime: cvOrig.match.mtimeIso,
              updatedAt: now,
            })
            .where(eq(documents.id, existingCvDoc.id))
            .run();
        }
      } else {
        insertedCounts.documents++;
        if (!dryRun) {
          const insertedDoc = ctx.db
            .insert(documents)
            .values({
              applicationId: appId,
              kind: "cv",
              version: 1,
              lang: appLang,
              title: cvFilename.replace(/\.pdf$/i, ""),
              slug: cvSlug,
              contentJson: JSON.stringify({
                variant: cvSlug,
                lang: appLang,
                source: "v1-migration",
              }),
              locked: true,
              reconstructed: !cvOrig,
              sentAt: parsedDate.value,
              pdfRelPath: cvOrig?.stored?.relPath ?? null,
              pdfSha256: cvOrig?.stored?.sha256 ?? null,
              pdfSizeBytes: cvOrig?.stored?.sizeBytes ?? null,
              originalFileMtime: cvOrig?.match.mtimeIso ?? null,
              createdAt: now,
              updatedAt: now,
            })
            .returning()
            .get();
          cvDocId = insertedDoc.id;
        }
      }

      // CV sent_attachment (idempotent + backfill if original later provided)
      const existingCvAtt = appId
        ? ctx.db
            .select()
            .from(sentAttachments)
            .where(
              and(
                eq(sentAttachments.applicationId, appId),
                eq(sentAttachments.kind, "cv"),
              ),
            )
            .get()
        : undefined;
      if (!existingCvAtt) {
        insertedCounts.sentAttachments++;
        if (!dryRun) {
          ctx.db
            .insert(sentAttachments)
            .values({
              applicationId: appId,
              documentId: cvDocId,
              label: cvFilename,
              kind: "cv",
              fileRelPath: cvOrig?.stored?.relPath ?? null,
              fileSha256: cvOrig?.stored?.sha256 ?? null,
              sizeBytes: cvOrig?.stored?.sizeBytes ?? null,
              originalFileMtime: cvOrig?.match.mtimeIso ?? null,
              reconstructed: !cvOrig,
              missingOriginal: !cvOrig,
              sentAt: parsedDate.value,
              createdAt: now,
            })
            .run();
        }
      } else if (!dryRun && existingCvAtt.missingOriginal && cvOrig?.stored) {
        ctx.db
          .update(sentAttachments)
          .set({
            fileRelPath: cvOrig.stored.relPath,
            fileSha256: cvOrig.stored.sha256,
            sizeBytes: cvOrig.stored.sizeBytes,
            originalFileMtime: cvOrig.match.mtimeIso,
            reconstructed: false,
            missingOriginal: false,
          })
          .where(eq(sentAttachments.id, existingCvAtt.id))
          .run();
        updatedAttachments++;
      }

      // Attached original Cover Letter (when linked in v1)
      if (letter) {
        const letterFilename = `${letter.name}.pdf`;
        const letterOrig = lookupOriginal(letterFilename);
        if (letterOrig) {
          trackOriginalUse(letterOrig);
        } else {
          missingOrReconstructed.push({
            applicationLegacyId: app.id,
            company: app.company,
            kind: "letter",
            expectedFilename: letterFilename,
            reason:
              "Original legacy @react-pdf cover letter PDF not found in search paths",
          });
        }

        const existingLetterDoc = appId
          ? ctx.db
              .select()
              .from(documents)
              .where(
                and(
                  eq(documents.applicationId, appId),
                  eq(documents.kind, "letter"),
                  eq(documents.slug, letter.id),
                  isNull(documents.deletedAt),
                ),
              )
              .get()
          : undefined;
        let letterDocId = existingLetterDoc?.id ?? null;
        if (existingLetterDoc) {
          skippedExisting.documents++;
        } else {
          insertedCounts.documents++;
          if (!dryRun) {
            const insertedDoc = ctx.db
              .insert(documents)
              .values({
                applicationId: appId,
                kind: "letter",
                version: 1,
                lang: letter.lang,
                title: letter.name,
                slug: letter.id,
                contentJson: JSON.stringify({
                  id: letter.id,
                  name: letter.name,
                  lang: letter.lang,
                  cv: letter.cv,
                  date: letter.date,
                  place: letter.place,
                  company: letter.company,
                  contact: letter.contact,
                  address: letter.address,
                  role: letter.role,
                  subject: letter.subject,
                  greeting: letter.greeting,
                  closing: letter.closing,
                  paragraphs: letter.paragraphs,
                }),
                locked: true,
                reconstructed: !letterOrig,
                sentAt: parsedDate.value,
                pdfRelPath: letterOrig?.stored?.relPath ?? null,
                pdfSha256: letterOrig?.stored?.sha256 ?? null,
                pdfSizeBytes: letterOrig?.stored?.sizeBytes ?? null,
                originalFileMtime: letterOrig?.match.mtimeIso ?? null,
                createdAt: now,
                updatedAt: now,
              })
              .returning()
              .get();
            letterDocId = insertedDoc.id;
          }
        }

        const existingLetterAtt = appId
          ? ctx.db
              .select()
              .from(sentAttachments)
              .where(
                and(
                  eq(sentAttachments.applicationId, appId),
                  eq(sentAttachments.kind, "letter"),
                ),
              )
              .get()
          : undefined;
        if (!existingLetterAtt) {
          insertedCounts.sentAttachments++;
          if (!dryRun) {
            ctx.db
              .insert(sentAttachments)
              .values({
                applicationId: appId,
                documentId: letterDocId,
                label: letterFilename,
                kind: "letter",
                fileRelPath: letterOrig?.stored?.relPath ?? null,
                fileSha256: letterOrig?.stored?.sha256 ?? null,
                sizeBytes: letterOrig?.stored?.sizeBytes ?? null,
                originalFileMtime: letterOrig?.match.mtimeIso ?? null,
                reconstructed: !letterOrig,
                missingOriginal: !letterOrig,
                sentAt: parsedDate.value,
                createdAt: now,
              })
              .run();
          }
        } else if (
          !dryRun &&
          existingLetterAtt.missingOriginal &&
          letterOrig?.stored
        ) {
          ctx.db
            .update(sentAttachments)
            .set({
              fileRelPath: letterOrig.stored.relPath,
              fileSha256: letterOrig.stored.sha256,
              sizeBytes: letterOrig.stored.sizeBytes,
              originalFileMtime: letterOrig.match.mtimeIso,
              reconstructed: false,
              missingOriginal: false,
            })
            .where(eq(sentAttachments.id, existingLetterAtt.id))
            .run();
          updatedAttachments++;
        }
      }

      // Internship evaluation attachment (Easi #2, NN #10, Leonardo #14)
      if (mentionsInternshipEvaluation(app.notes, letter)) {
        const evalOrig = lookupOriginal(INTERNSHIP_EVAL_FILENAME);
        if (evalOrig) {
          trackOriginalUse(evalOrig);
        } else {
          missingOrReconstructed.push({
            applicationLegacyId: app.id,
            company: app.company,
            kind: "internship_eval",
            expectedFilename: INTERNSHIP_EVAL_FILENAME,
            reason:
              "Internship evaluation PDF not found in repo or out/ (supply path via --originals-dir to attach original)",
          });
        }

        const existingEvalAtt = appId
          ? ctx.db
              .select()
              .from(sentAttachments)
              .where(
                and(
                  eq(sentAttachments.applicationId, appId),
                  eq(sentAttachments.kind, "internship_eval"),
                ),
              )
              .get()
          : undefined;

        if (!existingEvalAtt) {
          insertedCounts.sentAttachments++;
          if (!dryRun) {
            ctx.db
              .insert(sentAttachments)
              .values({
                applicationId: appId,
                documentId: null,
                label: INTERNSHIP_EVAL_FILENAME,
                kind: "internship_eval",
                fileRelPath: evalOrig?.stored?.relPath ?? null,
                fileSha256: evalOrig?.stored?.sha256 ?? null,
                sizeBytes: evalOrig?.stored?.sizeBytes ?? null,
                originalFileMtime: evalOrig?.match.mtimeIso ?? null,
                reconstructed: !evalOrig,
                missingOriginal: !evalOrig,
                sentAt: parsedDate.value,
                createdAt: now,
              })
              .run();
          }
        } else if (
          !dryRun &&
          existingEvalAtt.missingOriginal &&
          evalOrig?.stored
        ) {
          ctx.db
            .update(sentAttachments)
            .set({
              fileRelPath: evalOrig.stored.relPath,
              fileSha256: evalOrig.stored.sha256,
              sizeBytes: evalOrig.stored.sizeBytes,
              originalFileMtime: evalOrig.match.mtimeIso,
              reconstructed: false,
              missingOriginal: false,
            })
            .where(eq(sentAttachments.id, existingEvalAtt.id))
            .run();
          updatedAttachments++;
        }
      }
    }

    // 3. Standalone Cover Letters (not linked to any application, e.g. 2026-09-open-application)
    for (const letter of letters) {
      if (linkedLetterIds.has(letter.id)) continue;
      const letterFilename = `${letter.name}.pdf`;
      const letterOrig = lookupOriginal(letterFilename);
      if (letterOrig) {
        trackOriginalUse(letterOrig);
      } else {
        missingOrReconstructed.push({
          applicationLegacyId: null,
          company: "(standalone letter)",
          kind: "letter",
          expectedFilename: letterFilename,
          reason:
            "Original standalone cover letter PDF not found in search paths",
        });
      }

      const existingStandalone = ctx.db
        .select()
        .from(documents)
        .where(
          and(
            isNull(documents.applicationId),
            eq(documents.kind, "letter"),
            eq(documents.slug, letter.id),
            isNull(documents.deletedAt),
          ),
        )
        .get();

      if (existingStandalone) {
        skippedExisting.documents++;
      } else {
        insertedCounts.documents++;
        if (!dryRun) {
          ctx.db
            .insert(documents)
            .values({
              applicationId: null,
              kind: "letter",
              version: 1,
              lang: letter.lang,
              title: letter.name,
              slug: letter.id,
              contentJson: JSON.stringify({
                id: letter.id,
                name: letter.name,
                lang: letter.lang,
                cv: letter.cv,
                date: letter.date,
                place: letter.place,
                company: letter.company,
                contact: letter.contact,
                address: letter.address,
                role: letter.role,
                subject: letter.subject,
                greeting: letter.greeting,
                closing: letter.closing,
                paragraphs: letter.paragraphs,
              }),
              locked: true,
              reconstructed: !letterOrig,
              sentAt: letter.date ?? null,
              pdfRelPath: letterOrig?.stored?.relPath ?? null,
              pdfSha256: letterOrig?.stored?.sha256 ?? null,
              pdfSizeBytes: letterOrig?.stored?.sizeBytes ?? null,
              originalFileMtime: letterOrig?.match.mtimeIso ?? null,
              createdAt: now,
              updatedAt: now,
            })
            .run();
        }
      }
    }

    // 4. Activities (idempotent by legacyId)
    for (const act of v1.activities) {
      const actDate = parseFuzzyDateInput(act.date);
      if (!actDate) {
        throw new Error(`Invalid v1 activity #${act.id} date: ${act.date}`);
      }
      const existingAct = ctx.db
        .select()
        .from(activities)
        .where(eq(activities.legacyId, act.id))
        .get();
      if (existingAct) {
        skippedExisting.activities++;
      } else {
        insertedCounts.activities++;
        if (!dryRun) {
          ctx.db
            .insert(activities)
            .values({
              legacyId: act.id,
              date: actDate.value,
              datePrecision: actDate.precision,
              dateUncertain: actDate.uncertain,
              kind: act.kind,
              organisation: act.organisation,
              title: act.title,
              detail: act.detail ?? null,
              outcome: act.outcome ?? null,
              verify: act.verify ?? null,
              createdAt: now,
              updatedAt: now,
            })
            .run();
        }
      }
    }
  };

  if (dryRun) {
    runMigrationBody();
  } else {
    const tx = ctx.sqlite.transaction(() => {
      runMigrationBody();
    });
    tx();
    rebuildSearchIndex(ctx);
  }

  const countTable = (table: string) =>
    (
      ctx.sqlite.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get() as {
        c: number;
      }
    ).c;

  return {
    dryRun,
    sourceJsonPath,
    lettersDir,
    v1BackupDir,
    sourceCounts: {
      applications: v1.applications.length,
      events: v1.applications.reduce((sum, a) => sum + a.events.length, 0),
      activities: v1.activities.length,
      letters: letters.length,
    },
    insertedCounts,
    updatedAttachments,
    skippedExisting,
    dbTotalsAfter: {
      companies: countTable("companies"),
      contacts: countTable("contacts"),
      applications: countTable("applications"),
      events: countTable("events"),
      documents: countTable("documents"),
      sentAttachments: countTable("sent_attachments"),
      activities: countTable("activities"),
      evidence: countTable("evidence"),
    },
    attachedOriginals: [...attachedOriginalsMap.values()].sort((a, b) =>
      a.filename.localeCompare(b.filename),
    ),
    missingOrReconstructed,
    verificationChecks,
  };
}
