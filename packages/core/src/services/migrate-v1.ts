/**
 * Lossless, idempotent, transaction-wrapped v1 → SQLite migration with honest
 * document provenance (`original` | `reconstructed` | `missing`).
 *
 * Rules:
 *   1. Legacy PDFs from `private/baseline/pdfs/` are re-renders from current
 *      sources — they are ALWAYS marked `provenance: "reconstructed"`, NEVER `original`.
 *   2. Missing attachments (e.g. internship evaluations not yet supplied) are
 *      marked `provenance: "missing"`.
 *   3. Authentic sent files are ONLY marked `provenance: "original"` when imported
 *      from a user-designated authentic source (`--originals-dir <path>` per-application
 *      subfolders, `.eml`/`.msg` confirmation import, or Guide Social form confirmation).
 *   4. `dryRun: true` reports everything without writing a single byte.
 *   5. Real run backs up `job-search.json` and `letters/` first, wraps DB writes
 *      in a single transaction, and is 100% idempotent.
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
  type DocumentProvenance,
  documents,
  EVENT_KINDS,
  events,
  sentAttachments,
  settings,
} from "../db/schema";
import { storeBinaryFile } from "../files";
import { normalizeCompanyName } from "../normalize";
import {
  importOriginalsFromDir,
  type OriginalsImportReport,
} from "./originals";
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

interface BaselineRenderMatch {
  filename: string;
  sourcePath: string;
  sizeBytes: number;
  mtimeIso: string;
  buffer: Buffer;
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
  provenanceSummary: {
    documents: Record<DocumentProvenance, number>;
    sentAttachments: Record<DocumentProvenance, number>;
  };
  originalsImport: OriginalsImportReport | null;
  verificationChecks: DataVerificationCheck[];
}

export interface MigrateV1Options {
  dryRun?: boolean;
  v1JsonPath?: string;
  lettersDir?: string;
  /** Optional directory with per-application subfolders (`02-easi/`, `04-metech/`, `10-nn/`…) containing authentic sent files. */
  originalsDir?: string;
  originalsSourceLabel?: string;
}

const INTERNSHIP_EVAL_LABEL = "Évaluation de stage 3D-Side";
const BASELINE_PROVENANCE_SOURCE = "Legacy @react-pdf baseline (2026-12-01)";
const BASELINE_PROVENANCE_NOTE =
  "Re-rendered from current sources; exact bytes sent to the employer may differ.";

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

function findBaselineRender(
  filename: string,
  searchDirs: string[],
): BaselineRenderMatch | null {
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
  if (m) return { name: m[1].trim(), role: m[2].trim() };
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

  // Legacy baseline PDFs — strictly reconstructed renders, NEVER marked `original`.
  const baselineDirs = [
    path.join(ctx.dataDir, "baseline", "pdfs", "cvs"),
    path.join(ctx.dataDir, "baseline", "pdfs", "letters"),
  ];

  const verificationChecks = runDataVerificationChecks(v1);

  const insertedCounts = {
    companies: 0,
    contacts: 0,
    applications: 0,
    events: 0,
    documents: 0,
    sentAttachments: 0,
    activities: 0,
  };
  const skippedExisting = {
    applications: 0,
    activities: 0,
    documents: 0,
  };

  const resolvedBaselines = new Map<
    string,
    {
      match: BaselineRenderMatch;
      stored?: { relPath: string; sha256: string; sizeBytes: number };
    }
  >();

  const lookupBaseline = (filename: string) => {
    const cached = resolvedBaselines.get(filename);
    if (cached) return cached;
    const match = findBaselineRender(filename, baselineDirs);
    if (!match) return null;
    const stored = dryRun
      ? undefined
      : storeBinaryFile(ctx.dataDir, "documents", match.filename, match.buffer);
    const entry = { match, stored };
    resolvedBaselines.set(filename, entry);
    return entry;
  };

  const v1BackupDir = dryRun
    ? null
    : backupV1SourceFiles(ctx.dataDir, sourceJsonPath, lettersDir);

  const now = nowIso();
  const linkedLetterIds = new Set<string>();

  const runMigrationBody = () => {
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

      // Clear `reference` when it only duplicates `offerUrl` (e.g. Leonardo #14).
      const trimmedRef = app.reference?.trim() ?? null;
      const isHttpRef = Boolean(trimmedRef && /^https?:\/\//i.test(trimmedRef));
      const offerUrl = isHttpRef ? trimmedRef : null;
      const reference = isHttpRef ? null : trimmedRef;

      // Next-action phrasing tailored for Easi (#2) or generic reminder.
      let nextActionNote: string | null = null;
      if (parsedRemind) {
        nextActionNote =
          normalizedCo === "easi"
            ? "Recontacter M. Dupont"
            : "Relancer (rappel prévu)";
      }

      // Enrich NN note with source "NN Local Website".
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
              offerUrl,
              reference,
              status: app.status,
              statusManualOverride: true,
              nextActionAt: parsedRemind?.value ?? null,
              nextActionPrecision: parsedRemind?.precision ?? null,
              nextActionUncertain: parsedRemind?.uncertain ?? false,
              nextActionNote,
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

      // Timeline events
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

      // CV: baseline render is strictly `reconstructed` (never `original`).
      const cvSlug = app.cv ?? "generic";
      const cvFilename = expectedCvFilename(cvSlug, appLang);
      const cvBaseline = lookupBaseline(cvFilename);
      const cvProvenance: DocumentProvenance = cvBaseline
        ? "reconstructed"
        : "missing";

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
              provenance: cvProvenance,
              provenanceSource: cvBaseline ? BASELINE_PROVENANCE_SOURCE : null,
              provenanceNote: cvBaseline
                ? BASELINE_PROVENANCE_NOTE
                : "No CV file available; import authentic sent file via --originals-dir.",
              sentAt: parsedDate.value,
              pdfRelPath: cvBaseline?.stored?.relPath ?? null,
              pdfSha256: cvBaseline?.stored?.sha256 ?? null,
              pdfSizeBytes: cvBaseline?.stored?.sizeBytes ?? null,
              originalFileMtime: cvBaseline?.match.mtimeIso ?? null,
              createdAt: now,
              updatedAt: now,
            })
            .returning()
            .get();
          cvDocId = insertedDoc.id;
        }
      }

      const existingCvAtt = appId
        ? ctx.db
            .select()
            .from(sentAttachments)
            .where(
              and(
                eq(sentAttachments.applicationId, appId),
                eq(sentAttachments.kind, "cv"),
                eq(sentAttachments.provenance, cvProvenance),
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
              fileRelPath: cvBaseline?.stored?.relPath ?? null,
              fileSha256: cvBaseline?.stored?.sha256 ?? null,
              sizeBytes: cvBaseline?.stored?.sizeBytes ?? null,
              originalFileMtime: cvBaseline?.match.mtimeIso ?? null,
              provenance: cvProvenance,
              provenanceSource: cvBaseline ? BASELINE_PROVENANCE_SOURCE : null,
              provenanceNote: cvBaseline
                ? BASELINE_PROVENANCE_NOTE
                : "Original CV file not yet supplied.",
              sentAt: parsedDate.value,
              createdAt: now,
            })
            .run();
        }
      }

      // Cover Letter: baseline render is strictly `reconstructed` (never `original`).
      if (letter) {
        const letterFilename = `${letter.name}.pdf`;
        const letterBaseline = lookupBaseline(letterFilename);
        const letterProvenance: DocumentProvenance = letterBaseline
          ? "reconstructed"
          : "missing";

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
                provenance: letterProvenance,
                provenanceSource: letterBaseline
                  ? BASELINE_PROVENANCE_SOURCE
                  : null,
                provenanceNote: letterBaseline
                  ? BASELINE_PROVENANCE_NOTE
                  : "Original cover letter PDF not yet supplied.",
                sentAt: parsedDate.value,
                pdfRelPath: letterBaseline?.stored?.relPath ?? null,
                pdfSha256: letterBaseline?.stored?.sha256 ?? null,
                pdfSizeBytes: letterBaseline?.stored?.sizeBytes ?? null,
                originalFileMtime: letterBaseline?.match.mtimeIso ?? null,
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
                  eq(sentAttachments.provenance, letterProvenance),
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
                fileRelPath: letterBaseline?.stored?.relPath ?? null,
                fileSha256: letterBaseline?.stored?.sha256 ?? null,
                sizeBytes: letterBaseline?.stored?.sizeBytes ?? null,
                originalFileMtime: letterBaseline?.match.mtimeIso ?? null,
                provenance: letterProvenance,
                provenanceSource: letterBaseline
                  ? BASELINE_PROVENANCE_SOURCE
                  : null,
                provenanceNote: letterBaseline
                  ? BASELINE_PROVENANCE_NOTE
                  : "Original cover letter PDF not yet supplied.",
                sentAt: parsedDate.value,
                createdAt: now,
              })
              .run();
          }
        }
      }

      // Guide Social (#8 Data Officer): form message letter with provenance `original`
      // from "Guide Social confirmation email 2026-11-12" (awaiting `.eml` attachment).
      if (
        (app.channel ?? "").toLowerCase().includes("guide social") &&
        !letter
      ) {
        const gsSlug = "2026-11-guide-social-message";
        const existingGsDoc = appId
          ? ctx.db
              .select()
              .from(documents)
              .where(
                and(
                  eq(documents.applicationId, appId),
                  eq(documents.kind, "letter"),
                  eq(documents.slug, gsSlug),
                  isNull(documents.deletedAt),
                ),
              )
              .get()
          : undefined;
        if (existingGsDoc) {
          skippedExisting.documents++;
        } else {
          insertedCounts.documents++;
          if (!dryRun) {
            ctx.db
              .insert(documents)
              .values({
                applicationId: appId,
                kind: "letter",
                version: 1,
                lang: "fr",
                title: "Message formulaire Guide Social (Data Officer)",
                slug: gsSlug,
                contentJson: JSON.stringify({
                  source: "guide-social-form-message",
                  channel: app.channel,
                  company: app.company,
                  role: app.position,
                  date: parsedDate.value,
                  paragraphs: [],
                }),
                locked: false,
                provenance: "original",
                provenanceSource: "Guide Social confirmation email 2026-11-12",
                provenanceNote:
                  "Submitted as Guide Social web form message text; attach the confirmation .eml as evidence to populate full text.",
                sentAt: parsedDate.value,
                createdAt: now,
                updatedAt: now,
              })
              .run();
          }
        }
      }

      // Internship evaluation: logical attachment kind `internship_eval`, supporting
      // multiple physical files (Simon_Fontaine_Eval_Stage.pdf, Simon_Fontaine_Evaluation_Stage_3D-Side.pdf).
      // Marked `missing` until supplied via `--originals-dir`.
      if (mentionsInternshipEvaluation(app.notes, letter)) {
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
                label: INTERNSHIP_EVAL_LABEL,
                kind: "internship_eval",
                fileRelPath: null,
                fileSha256: null,
                sizeBytes: null,
                originalFileMtime: null,
                provenance: "missing",
                provenanceSource: null,
                provenanceNote:
                  "Physical file (Simon_Fontaine_Eval_Stage.pdf or Simon_Fontaine_Evaluation_Stage_3D-Side.pdf) not yet imported; supply via --originals-dir.",
                sentAt: parsedDate.value,
                createdAt: now,
              })
              .run();
          }
        }
      }
    }

    // Standalone cover letters (e.g. 2026-09-open-application)
    for (const letter of letters) {
      if (linkedLetterIds.has(letter.id)) continue;
      const letterFilename = `${letter.name}.pdf`;
      const letterBaseline = lookupBaseline(letterFilename);
      const letterProvenance: DocumentProvenance = letterBaseline
        ? "reconstructed"
        : "missing";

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
              provenance: letterProvenance,
              provenanceSource: letterBaseline
                ? BASELINE_PROVENANCE_SOURCE
                : null,
              provenanceNote: letterBaseline
                ? BASELINE_PROVENANCE_NOTE
                : "No PDF file available.",
              sentAt: letter.date ?? null,
              pdfRelPath: letterBaseline?.stored?.relPath ?? null,
              pdfSha256: letterBaseline?.stored?.sha256 ?? null,
              pdfSizeBytes: letterBaseline?.stored?.sizeBytes ?? null,
              originalFileMtime: letterBaseline?.match.mtimeIso ?? null,
              createdAt: now,
              updatedAt: now,
            })
            .run();
        }
      }
    }

    // Activities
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
    ctx.sqlite.transaction(runMigrationBody)();
    rebuildSearchIndex(ctx);
  }

  // Optional authentic originals import from per-application subfolders (`--originals-dir`).
  const originalsImport = options.originalsDir
    ? importOriginalsFromDir(ctx, options.originalsDir, {
        dryRun,
        sourceLabel: options.originalsSourceLabel,
      })
    : null;

  const countTable = (table: string) =>
    (
      ctx.sqlite.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get() as {
        c: number;
      }
    ).c;

  const countByProvenance = (
    table: "documents" | "sent_attachments",
  ): Record<DocumentProvenance, number> => {
    const out: Record<DocumentProvenance, number> = {
      original: 0,
      reconstructed: 0,
      missing: 0,
    };
    const rows = ctx.sqlite
      .prepare(
        `SELECT provenance, COUNT(*) AS c FROM ${table} GROUP BY provenance`,
      )
      .all() as { provenance: DocumentProvenance; c: number }[];
    for (const r of rows) out[r.provenance] = r.c;
    return out;
  };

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
    provenanceSummary: {
      documents: countByProvenance("documents"),
      sentAttachments: countByProvenance("sent_attachments"),
    },
    originalsImport,
    verificationChecks,
  };
}
