/** Stored files: `fichiers/<sha256><ext>`, written once, never modified. */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { filesDir } from "./paths";
import type { FileRecord, Store } from "./types";

const extension = (name: string) => {
  const ext = path.extname(name).toLowerCase();
  return /^\.[a-z0-9]{1,8}$/.test(ext) ? ext : "";
};

export function blobPath(sha: string, name: string) {
  if (!/^[0-9a-f]{64}$/.test(sha)) throw new Error("Fichier invalide.");
  return path.join(filesDir, `${sha}${extension(name)}`);
}

export function saveBlob(data: Buffer, name: string) {
  const sha = createHash("sha256").update(data).digest("hex");
  const file = blobPath(sha, name);
  if (!existsSync(file)) {
    mkdirSync(filesDir, { recursive: true });
    writeFileSync(file, data);
  }
  return { sha, size: data.length };
}

export function readBlob(record: Pick<FileRecord, "sha" | "name">) {
  return readFileSync(blobPath(record.sha, record.name));
}

export function hasBlob(record: Pick<FileRecord, "sha" | "name">) {
  return Boolean(record.sha) && existsSync(blobPath(record.sha, record.name));
}

const mimes: Record<string, string> = {
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".txt": "text/plain; charset=utf-8",
  ".eml": "message/rfc822",
  ".docx":
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

export function mimeOf(name: string) {
  return mimes[extension(name)] ?? "application/octet-stream";
}

/** Files referenced by the data (by stored name), for backups. */
export function referencedBlobs(store: Store) {
  const names = new Map<string, FileRecord>();
  for (const file of store.files)
    if (file.sha) names.set(`${file.sha}${extension(file.name)}`, file);
  for (const doc of store.documents)
    if (doc.lastExport)
      names.set(`${doc.lastExport.sha}.pdf`, {
        sha: doc.lastExport.sha,
        name: "export.pdf",
      } as FileRecord);
  return names;
}
