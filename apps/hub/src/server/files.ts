/**
 * Files attached to an application or an activity, stored inside the
 * database: what was sent (with provenance) and proofs (confirmations,
 * screenshots, e-mails). Never rendered as HTML by the hub.
 */
import { createHash } from "node:crypto";
import path from "node:path";
import { and, eq, isNull } from "drizzle-orm";
import { nowIso } from "./dates";
import type { HubContext } from "./db";
import { type FileKind, type FileRole, files, type Provenance } from "./schema";

export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

const TYPES: Record<string, string> = {
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".eml": "message/rfc822",
  ".msg": "application/vnd.ms-outlook",
  ".txt": "text/plain",
  ".docx":
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".odt": "application/vnd.oasis.opendocument.text",
};
export const ACCEPTED_EXTENSIONS = Object.keys(TYPES).join(",");

/** Types the browser may show inline (others are always downloaded). */
export const INLINE_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
  "text/plain",
]);

export function sha256(data: Buffer) {
  return createHash("sha256").update(data).digest("hex");
}

/** A safe display/download name: no path, no control characters. */
export function safeFilename(name: string, fallback = "fichier"): string {
  const base = path
    .basename(name.replace(/\\/g, "/"))
    // biome-ignore lint/suspicious/noControlCharactersInRegex: strip control characters
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]+/g, "_")
    .replace(/^\.+/, "")
    .trim()
    .slice(0, 150);
  return base || fallback;
}

export function checkUpload(filename: string, size: number) {
  const ext = path.extname(filename).toLowerCase();
  const mime = TYPES[ext];
  if (!mime)
    throw new Error(
      `Type de fichier refusé (${ext || "sans extension"}). Acceptés : ${ACCEPTED_EXTENSIONS}`,
    );
  if (size > MAX_UPLOAD_BYTES)
    throw new Error("Fichier trop lourd (25 Mo maximum).");
  if (size === 0) throw new Error("Fichier vide.");
  return { mime, filename: safeFilename(filename) };
}

export interface NewFile {
  applicationId?: number | null;
  activityId?: number | null;
  documentId?: number | null;
  role: FileRole;
  kind?: FileKind;
  label: string;
  filename: string | null;
  mime: string | null;
  data: Buffer | null;
  provenance?: Provenance | null;
  provenanceNote?: string | null;
  sentAt?: string | null;
}

export function addFile(ctx: HubContext, file: NewFile) {
  if (file.role === "sent" && !file.provenance)
    throw new Error("A sent file needs a provenance.");
  if (file.provenance === "original" && !file.data)
    throw new Error("An original needs its bytes.");
  return ctx.db
    .insert(files)
    .values({
      applicationId: file.applicationId ?? null,
      activityId: file.activityId ?? null,
      documentId: file.documentId ?? null,
      role: file.role,
      kind: file.kind ?? "other",
      label: file.label.trim() || file.filename || "Fichier",
      filename: file.filename,
      mime: file.mime,
      data: file.data,
      sha256: file.data ? sha256(file.data) : null,
      size: file.data?.length ?? null,
      provenance: file.role === "sent" ? (file.provenance ?? null) : null,
      provenanceNote: file.provenanceNote ?? null,
      sentAt: file.sentAt ?? null,
      createdAt: nowIso(),
    })
    .returning({ id: files.id })
    .get();
}

export function getFile(ctx: HubContext, id: number) {
  const row = ctx.db.select().from(files).where(eq(files.id, id)).get();
  return row && !row.deletedAt ? row : null;
}

export function listActivityFiles(ctx: HubContext) {
  return ctx.db
    .select({
      id: files.id,
      activityId: files.activityId,
      label: files.label,
      filename: files.filename,
    })
    .from(files)
    .where(and(isNull(files.deletedAt), isNull(files.applicationId)))
    .all()
    .filter((f) => f.activityId !== null);
}

export function setFileDeleted(ctx: HubContext, id: number, deleted: boolean) {
  ctx.db
    .update(files)
    .set({ deletedAt: deleted ? nowIso() : null })
    .where(eq(files.id, id))
    .run();
}

/**
 * Record the exact file that was sent, uploaded and confirmed by me.
 * A `missing` placeholder is filled in place; a `reconstructed` file is kept
 * next to the new original (both stay visible, clearly labelled).
 */
export function attachOriginal(
  ctx: HubContext,
  fileId: number,
  upload: { filename: string; data: Buffer },
  source: string,
) {
  const target = getFile(ctx, fileId);
  if (target?.role !== "sent") throw new Error("Fichier envoyé introuvable.");
  if (target.provenance === "original")
    throw new Error("Ce fichier est déjà l'original.");
  if (!source.trim())
    throw new Error("Indiquez d'où vient le fichier (ex. e-mail envoyé).");
  const { mime, filename } = checkUpload(upload.filename, upload.data.length);
  if (target.provenance === "missing") {
    ctx.db
      .update(files)
      .set({
        data: upload.data,
        sha256: sha256(upload.data),
        size: upload.data.length,
        filename,
        mime,
        provenance: "original",
        provenanceNote: source.trim(),
      })
      .where(eq(files.id, fileId))
      .run();
    return { id: fileId };
  }
  return addFile(ctx, {
    applicationId: target.applicationId,
    documentId: target.documentId,
    role: "sent",
    kind: target.kind,
    label: target.label,
    filename,
    mime,
    data: upload.data,
    provenance: "original",
    provenanceNote: source.trim(),
    sentAt: target.sentAt,
  });
}
