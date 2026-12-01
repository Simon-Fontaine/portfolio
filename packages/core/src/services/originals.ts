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
 * Every matched file is attached as `provenance: "original"` with exact SHA-256,
 * byte size, original file mtime, and `provenanceSource`, keeping any existing
 * `reconstructed` render as a separate, clearly labeled version.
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
  documents,
  sentAttachments,
} from "../db/schema";
import { sha256Buffer, storeBinaryFile } from "../files";
import { normalizeCompanyName } from "../normalize";
import { classifyDocumentFilename } from "./email-import";

export interface OriginalFileMatchPlan {
  subfolder: string;
  applicationId: number;
  applicationLegacyId: number | null;
  companyName: string;
  filename: string;
  sourcePath: string;
  kind: AttachmentKind;
  sizeBytes: number;
  sha256: string;
  originalFileMtime: string;
  action: "attach" | "already_attached";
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

function resolveApplicationForFolder(
  ctx: HubContext,
  folderName: string,
): {
  id: number;
  legacyId: number | null;
  companyName: string;
  date: string;
  language: "fr" | "en";
} | null {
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

  // 1. Numeric prefix match (`02-easi`, `10-nn`, `14-leonardo` → matches legacyId or id).
  const numMatch = folderName.match(/^0*(\d+)(?:[-_\s]|$)/);
  if (numMatch) {
    const num = Number(numMatch[1]);
    const byLegacy = allApps.find((a) => a.legacyId === num);
    const byId = byLegacy ?? allApps.find((a) => a.id === num);
    if (byId) {
      return {
        id: byId.id,
        legacyId: byId.legacyId,
        companyName: companyMap.get(byId.companyId)?.name ?? "",
        date: byId.date,
        language: byId.language,
      };
    }
  }

  // 2. Fallback: unique company slug match (`easi`, `metech`, `rtbf`, `nn`, `leonardo`).
  const slugKey = normalizeCompanyName(folderName.replace(/^0*\d+[-_\s]*/, ""));
  if (slugKey) {
    const matches = allApps.filter((a) => {
      const co = companyMap.get(a.companyId);
      return Boolean(co?.normalizedName.includes(slugKey));
    });
    if (matches.length === 1) {
      const app = matches[0];
      return {
        id: app.id,
        legacyId: app.legacyId,
        companyName: companyMap.get(app.companyId)?.name ?? "",
        date: app.date,
        language: app.language,
      };
    }
  }

  return null;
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

  const applyAll = () => {
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const app = resolveApplicationForFolder(ctx, entry.name);
      if (!app) {
        unmatchedFolders.push({
          subfolder: entry.name,
          reason:
            "Could not uniquely match subfolder name to an application (use `<id>-<company>` like `02-easi`)",
        });
        continue;
      }

      const subPath = path.join(resolvedRoot, entry.name);
      const files = readdirSync(subPath, { withFileTypes: true })
        .filter((f) => f.isFile())
        .sort((a, b) => a.name.localeCompare(b.name));

      for (const file of files) {
        const filePath = path.join(subPath, file.name);
        const buf = readFileSync(filePath);
        const st = statSync(filePath);
        const digest = sha256Buffer(buf);
        const kind = classifyDocumentFilename(file.name);
        const mtimeIso = st.mtime.toISOString();

        // Check idempotency: already attached as original with identical SHA-256 on this application?
        const existingSame = ctx.db
          .select()
          .from(sentAttachments)
          .where(
            and(
              eq(sentAttachments.applicationId, app.id),
              eq(sentAttachments.provenance, "original"),
              eq(sentAttachments.fileSha256, digest),
            ),
          )
          .get();

        // Check if a `missing` placeholder of this kind exists to supersede.
        const missingPlaceholder = ctx.db
          .select()
          .from(sentAttachments)
          .where(
            and(
              eq(sentAttachments.applicationId, app.id),
              eq(sentAttachments.kind, kind),
              eq(sentAttachments.provenance, "missing"),
            ),
          )
          .get();

        if (existingSame) {
          skippedAlreadyAttached++;
          matched.push({
            subfolder: entry.name,
            applicationId: app.id,
            applicationLegacyId: app.legacyId,
            companyName: app.companyName,
            filename: file.name,
            sourcePath: filePath,
            kind,
            sizeBytes: st.size,
            sha256: digest,
            originalFileMtime: mtimeIso,
            action: "already_attached",
            replacesMissingPlaceholder: false,
          });
          continue;
        }

        attachedCount++;
        if (missingPlaceholder) missingPlaceholdersCleared++;

        matched.push({
          subfolder: entry.name,
          applicationId: app.id,
          applicationLegacyId: app.legacyId,
          companyName: app.companyName,
          filename: file.name,
          sourcePath: filePath,
          kind,
          sizeBytes: st.size,
          sha256: digest,
          originalFileMtime: mtimeIso,
          action: "attach",
          replacesMissingPlaceholder: Boolean(missingPlaceholder),
        });

        if (!dryRun) {
          const stored = storeBinaryFile(ctx.dataDir, "sent", file.name, buf);
          let linkedDocId: number | null = null;

          // For CV or Cover Letter, create a new locked `original` document version
          // while preserving any existing `reconstructed` render as a separate version.
          if (kind === "cv" || kind === "letter") {
            const existingDocs = ctx.db
              .select({ version: documents.version })
              .from(documents)
              .where(
                and(
                  eq(documents.applicationId, app.id),
                  eq(documents.kind, kind),
                ),
              )
              .all();
            const nextVersion =
              existingDocs.reduce((m, r) => Math.max(m, r.version), 0) + 1;
            const docLang: "fr" | "en" = /_EN\.pdf$/i.test(file.name)
              ? "en"
              : /_FR\.pdf$/i.test(file.name)
                ? "fr"
                : app.language;

            const insertedDoc = ctx.db
              .insert(documents)
              .values({
                applicationId: app.id,
                kind,
                version: nextVersion,
                lang: docLang,
                title: file.name.replace(/\.[^.]+$/, ""),
                slug: null,
                contentJson: JSON.stringify({
                  source: "originals-import",
                  originalFilename: file.name,
                  subfolder: entry.name,
                }),
                locked: true,
                provenance: "original",
                provenanceSource: `${sourceLabel} (${entry.name}/${file.name})`,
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
                label: file.name,
                fileRelPath: stored.relPath,
                fileSha256: stored.sha256,
                sizeBytes: stored.sizeBytes,
                originalFileMtime: mtimeIso,
                provenance: "original",
                provenanceSource: `${sourceLabel} (${entry.name}/${file.name})`,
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
                label: file.name,
                kind,
                fileRelPath: stored.relPath,
                fileSha256: stored.sha256,
                sizeBytes: stored.sizeBytes,
                originalFileMtime: mtimeIso,
                provenance: "original",
                provenanceSource: `${sourceLabel} (${entry.name}/${file.name})`,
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
