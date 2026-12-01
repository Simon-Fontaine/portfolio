/**
 * Per-application subfolder originals importer (`--originals-dir <path>`).
 *
 * Expects a directory containing one subfolder per application, e.g.:
 *   02-easi/
 *     Simon_Fontaine_CV_FR.pdf
 *     Simon_Fontaine_Eval_Stage.pdf
 *   04-metech/
 *     Simon_Fontaine_CL_MeTech.pdf
 *     Simon_Fontaine_CV_FR.pdf
 *     Simon_Fontaine_Eval_Stage.pdf
 *   10-nn/
 *     Simon_Fontaine_CV_FR.pdf
 *     Simon_Fontaine_LM_NN.pdf
 *     Simon_Fontaine_Evaluation_Stage_3D-Side.pdf
 *
 * Supports:
 * - `--dry-run` with a complete matching report (`file → application → document/attachment`,
 *   provenance transition, and full SHA-256) writing zero bytes to disk or SQLite.
 * - Multiple files of the same kind in one subfolder (e.g. two internship evaluations or
 *   two CV/letter revisions), replacing any `missing` placeholder once and inserting
 *   additional versioned documents/attachments cleanly without clobbering `reconstructed` rows.
 * - Flexible filename classification (`Simon_Fontaine_CL_MeTech.pdf`, `CoverLetter.pdf`,
 *   `CurriculumVitae.pdf`, `Simon_Fontaine_Eval_Stage.pdf`, etc.).
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { and, eq, isNull } from "drizzle-orm";
import { nowIso } from "../dates";
import type { HubContext } from "../db/client";
import {
  type AttachmentKind,
  applications,
  companies,
  type DocumentProvenance,
  documents,
  sentAttachments,
} from "../db/schema";
import { sanitizeFilename, sha256Buffer, storeBinaryFile } from "../files";
import { normalizeCompanyName, stripDiacritics } from "../normalize";
import { classifyDocumentFilename } from "./email-import";

const IGNORED_OS_FILES = new Set([".ds_store", "thumbs.db", "desktop.ini"]);

export interface OriginalFileMatchPlan {
  subfolder: string;
  applicationId: number;
  applicationLegacyId: number | null;
  companyName: string;
  position: string;
  filename: string;
  sourcePath: string;
  kind: AttachmentKind;
  sizeBytes: number;
  sha256: string;
  originalFileMtime: string;
  action: "attach" | "already_attached";
  targetDocument: {
    operation: "create_version" | "none";
    version: number | null;
    existingDocumentIds: number[];
    existingProvenances: DocumentProvenance[];
  };
  targetAttachment: {
    operation: "replace_missing" | "insert" | "noop";
    attachmentId: number | null;
    existingProvenances: DocumentProvenance[];
  };
  provenanceBefore: DocumentProvenance | "none";
  provenanceAfter: DocumentProvenance;
  replacesMissingPlaceholder: boolean;
}

export interface UnmatchedOriginalFolder {
  subfolder: string;
  reason: string;
}

export interface OriginalsImportReport {
  dryRun: boolean;
  originalsDir: string;
  sourceLabel: string;
  matched: OriginalFileMatchPlan[];
  unmatchedFolders: UnmatchedOriginalFolder[];
  attachedCount: number;
  skippedAlreadyAttached: number;
  missingPlaceholdersCleared: number;
}

type ResolvedApplicationTarget =
  | {
      ok: true;
      app: {
        id: number;
        legacyId: number | null;
        companyName: string;
        position: string;
        date: string;
        language: "fr" | "en";
      };
    }
  | { ok: false; reason: string };

function resolveApplicationForFolder(
  ctx: HubContext,
  folderName: string,
): ResolvedApplicationTarget {
  const companyMap = new Map(
    ctx.db
      .select()
      .from(companies)
      .where(isNull(companies.deletedAt))
      .all()
      .map((c) => [c.id, c]),
  );
  const allApps = ctx.db
    .select()
    .from(applications)
    .where(isNull(applications.deletedAt))
    .all();

  const toTarget = (app: (typeof allApps)[number]) => ({
    id: app.id,
    legacyId: app.legacyId,
    companyName: companyMap.get(app.companyId)?.name ?? "",
    position: app.position,
    date: app.date,
    language: app.language,
  });

  // 1. Numeric prefix match (`02-easi`, `10-nn`, `14-leonardo` → matches legacyId or id).
  const numMatch = folderName.match(/^0*(\d+)(?:[-_\s]|$)/);
  if (numMatch) {
    const num = Number(numMatch[1]);
    const byLegacy = allApps.find((a) => a.legacyId === num);
    const byId = byLegacy ?? allApps.find((a) => a.id === num);
    if (byId) {
      return { ok: true, app: toTarget(byId) };
    }
  }

  // 2. Fallback: unique company slug match (`easi`, `metech`, `rtbf`, `nn`, `leonardo`).
  const slugKey = normalizeCompanyName(folderName.replace(/^0*\d+[-_\s]*/, ""));
  if (slugKey) {
    const matches = allApps.filter((a) => {
      const co = companyMap.get(a.companyId);
      if (!co) return false;
      return (
        co.normalizedName === slugKey ||
        co.normalizedName.includes(slugKey) ||
        slugKey.includes(co.normalizedName)
      );
    });
    if (matches.length === 1) {
      return { ok: true, app: toTarget(matches[0]) };
    }
    if (matches.length > 1) {
      const candidates = matches
        .map(
          (m) =>
            `#${m.legacyId ?? m.id} ${companyMap.get(m.companyId)?.name ?? ""}`,
        )
        .join(", ");
      return {
        ok: false,
        reason: `Ambiguous match (${candidates}) — prefix folder with the application ID (e.g. \`${String(matches[0].legacyId ?? matches[0].id).padStart(2, "0")}-${folderName}\`)`,
      };
    }
  }

  return {
    ok: false,
    reason:
      "Could not uniquely match subfolder name to an application (use `<id>-<company>` like `02-easi`)",
  };
}

function detectLanguageFromFilename(
  filename: string,
  fallback: "fr" | "en",
): "fr" | "en" {
  const base = stripDiacritics(filename.replace(/\.[^.]+$/, ""));
  const tokens = base
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  if (
    tokens.includes("en") ||
    tokens.includes("english") ||
    tokens.includes("anglais")
  ) {
    return "en";
  }
  if (
    tokens.includes("fr") ||
    tokens.includes("french") ||
    tokens.includes("francais")
  ) {
    return "fr";
  }
  return fallback;
}

function summarizeProvenanceBefore(
  replacesMissing: boolean,
  existingProvenances: DocumentProvenance[],
): DocumentProvenance | "none" {
  if (replacesMissing) return "missing";
  if (existingProvenances.includes("original")) return "original";
  if (existingProvenances.includes("reconstructed")) return "reconstructed";
  if (existingProvenances.includes("missing")) return "missing";
  return "none";
}

/**
 * Format an `OriginalsImportReport` into a concise, reviewer-friendly CLI summary
 * showing every `file → application → document/attachment`, provenance transition,
 * and SHA-256 digest.
 */
export function formatOriginalsImportReport(
  report: OriginalsImportReport,
): string {
  const lines: string[] = [
    `=== Originals Import (${report.dryRun ? "DRY RUN — no writes" : "COMMITTED"}) ===`,
    `Directory: ${report.originalsDir}`,
    `Source:    ${report.sourceLabel}`,
    `Summary:   matched=${report.matched.length}, attach=${report.attachedCount}, skipped=${report.skippedAlreadyAttached}, missingCleared=${report.missingPlaceholdersCleared}, unmatchedFolders=${report.unmatchedFolders.length}`,
  ];

  for (const item of report.matched) {
    const marker = item.action === "attach" ? "+" : "=";
    const appLabel = `#${item.applicationLegacyId ?? item.applicationId} ${item.companyName}${item.position ? ` (${item.position})` : ""}`;
    const docPart =
      item.targetDocument.operation === "create_version"
        ? `document:${item.kind} v${item.targetDocument.version} (create)`
        : "document:none";
    const attPart =
      item.targetAttachment.operation === "replace_missing"
        ? `sent_attachment:#${item.targetAttachment.attachmentId} (replace missing)`
        : item.targetAttachment.operation === "insert"
          ? "sent_attachment (insert)"
          : `sent_attachment:#${item.targetAttachment.attachmentId ?? "?"} (already attached)`;
    const provPart =
      item.action === "already_attached"
        ? `${item.provenanceBefore} (unchanged)`
        : `${item.provenanceBefore} → ${item.provenanceAfter}${item.provenanceBefore === "reconstructed" ? " (keeps reconstructed version alongside)" : ""}`;

    lines.push(
      `  ${marker} ${item.subfolder}/${item.filename} → App ${appLabel}`,
      `      Target:     ${docPart} | ${attPart}`,
      `      Provenance: ${provPart}`,
      `      SHA-256:    ${item.sha256} (${item.sizeBytes} B)`,
    );
  }

  for (const bad of report.unmatchedFolders) {
    lines.push(`  ⚠ unmatched folder ${bad.subfolder}: ${bad.reason}`);
  }

  return lines.join("\n");
}

/**
 * Scan `<originalsDir>/<app-subfolder>/*` and attach authentic original files
 * to their matching applications. Keeps any existing `reconstructed` versions
 * intact as separate, clearly labeled records.
 */
export function importOriginalsFromDir(
  ctx: HubContext,
  originalsDir: string,
  options?: { dryRun?: boolean; sourceLabel?: string; note?: string },
): OriginalsImportReport {
  const dryRun = options?.dryRun ?? false;
  const resolvedRoot = path.resolve(originalsDir);
  if (!existsSync(resolvedRoot)) {
    throw new Error(`Originals directory not found: ${resolvedRoot}`);
  }
  const sourceLabel =
    options?.sourceLabel ?? `Originals folder (${path.basename(resolvedRoot)})`;
  const note = options?.note ?? "Verified byte-for-byte original sent file.";

  const matched: OriginalFileMatchPlan[] = [];
  const unmatchedFolders: UnmatchedOriginalFolder[] = [];
  let attachedCount = 0;
  let skippedAlreadyAttached = 0;
  let missingPlaceholdersCleared = 0;

  const entries = readdirSync(resolvedRoot, { withFileTypes: true }).sort(
    (a, b) => a.name.localeCompare(b.name),
  );

  const now = nowIso();

  // In-memory trackers keep `--dry-run` 100% faithful to real execution even when
  // one subfolder contains multiple files of the same kind or duplicate SHA-256s.
  const consumedPlaceholderIds = new Set<number>();
  const plannedDigestsByApp = new Map<number, Set<string>>();
  const plannedDocVersionByAppKind = new Map<string, number>();

  const applyAll = () => {
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const resolved = resolveApplicationForFolder(ctx, entry.name);
      if (!resolved.ok) {
        unmatchedFolders.push({
          subfolder: entry.name,
          reason: resolved.reason,
        });
        continue;
      }
      const app = resolved.app;

      const subPath = path.join(resolvedRoot, entry.name);
      const files = readdirSync(subPath, { withFileTypes: true })
        .filter(
          (f) => f.isFile() && !IGNORED_OS_FILES.has(f.name.toLowerCase()),
        )
        .sort((a, b) => a.name.localeCompare(b.name));

      let seenDigests = plannedDigestsByApp.get(app.id);
      if (!seenDigests) {
        const existingOriginals = ctx.db
          .select({ sha: sentAttachments.fileSha256 })
          .from(sentAttachments)
          .where(
            and(
              eq(sentAttachments.applicationId, app.id),
              eq(sentAttachments.provenance, "original"),
            ),
          )
          .all();
        seenDigests = new Set(
          existingOriginals
            .map((r) => r.sha)
            .filter((s): s is string => Boolean(s)),
        );
        plannedDigestsByApp.set(app.id, seenDigests);
      }

      for (const file of files) {
        const filePath = path.join(subPath, file.name);
        const safeDisplayName = sanitizeFilename(file.name);
        const buf = readFileSync(filePath);
        const st = statSync(filePath);
        const digest = sha256Buffer(buf);
        const kind = classifyDocumentFilename(safeDisplayName);
        const mtimeIso = st.mtime.toISOString();

        const existingKindAtts = ctx.db
          .select({
            id: sentAttachments.id,
            documentId: sentAttachments.documentId,
            provenance: sentAttachments.provenance,
            fileSha256: sentAttachments.fileSha256,
          })
          .from(sentAttachments)
          .where(
            and(
              eq(sentAttachments.applicationId, app.id),
              eq(sentAttachments.kind, kind),
            ),
          )
          .all();

        const existingKindDocs =
          kind === "cv" || kind === "letter"
            ? ctx.db
                .select({
                  id: documents.id,
                  version: documents.version,
                  provenance: documents.provenance,
                })
                .from(documents)
                .where(
                  and(
                    eq(documents.applicationId, app.id),
                    eq(documents.kind, kind),
                    isNull(documents.deletedAt),
                  ),
                )
                .all()
            : [];

        const existingAttProvenances = Array.from(
          new Set(existingKindAtts.map((a) => a.provenance)),
        );
        const existingDocProvenances = Array.from(
          new Set(existingKindDocs.map((d) => d.provenance)),
        );

        // Idempotency check (both DB and earlier files in this same run).
        if (seenDigests.has(digest)) {
          const existingSame = existingKindAtts.find(
            (a) => a.provenance === "original" && a.fileSha256 === digest,
          );
          skippedAlreadyAttached++;
          matched.push({
            subfolder: entry.name,
            applicationId: app.id,
            applicationLegacyId: app.legacyId,
            companyName: app.companyName,
            position: app.position,
            filename: safeDisplayName,
            sourcePath: filePath,
            kind,
            sizeBytes: st.size,
            sha256: digest,
            originalFileMtime: mtimeIso,
            action: "already_attached",
            targetDocument: {
              operation: "none",
              version: null,
              existingDocumentIds: existingKindDocs.map((d) => d.id),
              existingProvenances: existingDocProvenances,
            },
            targetAttachment: {
              operation: "noop",
              attachmentId: existingSame?.id ?? null,
              existingProvenances: existingAttProvenances,
            },
            provenanceBefore: "original",
            provenanceAfter: "original",
            replacesMissingPlaceholder: false,
          });
          continue;
        }

        // Find an unconsumed `missing` placeholder of this kind (if any) to replace.
        const missingPlaceholder = existingKindAtts.find(
          (a) =>
            a.provenance === "missing" && !consumedPlaceholderIds.has(a.id),
        );
        if (missingPlaceholder) {
          consumedPlaceholderIds.add(missingPlaceholder.id);
          missingPlaceholdersCleared++;
        }

        seenDigests.add(digest);
        attachedCount++;

        let plannedVersion: number | null = null;
        if (kind === "cv" || kind === "letter") {
          const versionKey = `${app.id}:${kind}`;
          const baseMax =
            plannedDocVersionByAppKind.get(versionKey) ??
            existingKindDocs.reduce((m, r) => Math.max(m, r.version), 0);
          plannedVersion = baseMax + 1;
          plannedDocVersionByAppKind.set(versionKey, plannedVersion);
        }

        const allExistingProvenances = Array.from(
          new Set([...existingAttProvenances, ...existingDocProvenances]),
        );
        const provenanceBefore = summarizeProvenanceBefore(
          Boolean(missingPlaceholder),
          allExistingProvenances,
        );

        matched.push({
          subfolder: entry.name,
          applicationId: app.id,
          applicationLegacyId: app.legacyId,
          companyName: app.companyName,
          position: app.position,
          filename: safeDisplayName,
          sourcePath: filePath,
          kind,
          sizeBytes: st.size,
          sha256: digest,
          originalFileMtime: mtimeIso,
          action: "attach",
          targetDocument:
            plannedVersion !== null
              ? {
                  operation: "create_version",
                  version: plannedVersion,
                  existingDocumentIds: existingKindDocs.map((d) => d.id),
                  existingProvenances: existingDocProvenances,
                }
              : {
                  operation: "none",
                  version: null,
                  existingDocumentIds: [],
                  existingProvenances: [],
                },
          targetAttachment: missingPlaceholder
            ? {
                operation: "replace_missing",
                attachmentId: missingPlaceholder.id,
                existingProvenances: existingAttProvenances,
              }
            : {
                operation: "insert",
                attachmentId: null,
                existingProvenances: existingAttProvenances,
              },
          provenanceBefore,
          provenanceAfter: "original",
          replacesMissingPlaceholder: Boolean(missingPlaceholder),
        });

        if (!dryRun) {
          const stored = storeBinaryFile(
            ctx.dataDir,
            "sent",
            safeDisplayName,
            buf,
          );
          let linkedDocId: number | null = null;

          // For CV or Cover Letter, create a new locked `original` document version
          // while preserving any existing `reconstructed` render as a separate version.
          if ((kind === "cv" || kind === "letter") && plannedVersion !== null) {
            const docLang = detectLanguageFromFilename(
              safeDisplayName,
              app.language,
            );
            const insertedDoc = ctx.db
              .insert(documents)
              .values({
                applicationId: app.id,
                kind,
                version: plannedVersion,
                lang: docLang,
                title: safeDisplayName.replace(/\.[^.]+$/, ""),
                slug: null,
                contentJson: JSON.stringify({
                  source: "originals-import",
                  originalFilename: safeDisplayName,
                  subfolder: entry.name,
                }),
                locked: true,
                provenance: "original",
                provenanceSource: `${sourceLabel} (${entry.name}/${safeDisplayName})`,
                provenanceNote: note,
                sentAt: app.date,
                pdfRelPath: stored.relPath,
                pdfSha256: stored.sha256,
                pdfSizeBytes: stored.sizeBytes,
                originalFileMtime: mtimeIso,
                createdAt: now,
                updatedAt: now,
              })
              .returning()
              .get();
            linkedDocId = insertedDoc.id;
          }

          if (missingPlaceholder) {
            ctx.db
              .update(sentAttachments)
              .set({
                documentId: linkedDocId ?? missingPlaceholder.documentId,
                label: safeDisplayName,
                fileRelPath: stored.relPath,
                fileSha256: stored.sha256,
                sizeBytes: stored.sizeBytes,
                originalFileMtime: mtimeIso,
                provenance: "original",
                provenanceSource: `${sourceLabel} (${entry.name}/${safeDisplayName})`,
                provenanceNote: note,
              })
              .where(eq(sentAttachments.id, missingPlaceholder.id))
              .run();
          } else {
            ctx.db
              .insert(sentAttachments)
              .values({
                applicationId: app.id,
                documentId: linkedDocId,
                label: safeDisplayName,
                kind,
                fileRelPath: stored.relPath,
                fileSha256: stored.sha256,
                sizeBytes: stored.sizeBytes,
                originalFileMtime: mtimeIso,
                provenance: "original",
                provenanceSource: `${sourceLabel} (${entry.name}/${safeDisplayName})`,
                provenanceNote: note,
                sentAt: app.date,
                createdAt: now,
              })
              .run();
          }
        }
      }
    }
  };

  if (dryRun) {
    applyAll();
  } else {
    ctx.sqlite.transaction(applyAll)();
  }

  return {
    dryRun,
    originalsDir: resolvedRoot,
    sourceLabel,
    matched,
    unmatchedFolders,
    attachedCount,
    skippedAlreadyAttached,
    missingPlaceholdersCleared,
  };
}
