import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

export type FileBucket = "sent" | "evidence" | "snapshots" | "documents";

export interface StoredFileMeta {
  relPath: string;
  sha256: string;
  sizeBytes: number;
}

export function sha256Buffer(data: Buffer): string {
  return createHash("sha256").update(data).digest("hex");
}

export function sanitizeFilename(filename: string): string {
  const base = path.basename(filename).replace(/[^a-zA-Z0-9._-]+/g, "_");
  const trimmed = base.replace(/^_+|_+$/g, "").slice(0, 120);
  return trimmed || "file.bin";
}

/**
 * Resolve a relative file path inside `dataDir` while blocking directory traversal.
 */
export function resolveSafeDataPath(dataDir: string, relPath: string): string {
  const root = path.resolve(dataDir);
  const target = path.resolve(root, relPath);
  const relative = path.relative(root, target);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error(`Unsafe file path outside HUB_DATA_DIR: ${relPath}`);
  }
  return target;
}

/**
 * Write a binary buffer to `<dataDir>/files/<bucket>/<sha12>-<safeFilename>`.
 * Content-addressed prefix avoids collisions and deduplicates identical copies.
 */
export function storeBinaryFile(
  dataDir: string,
  bucket: FileBucket,
  originalFilename: string,
  data: Buffer,
): StoredFileMeta {
  const digest = sha256Buffer(data);
  const safe = sanitizeFilename(originalFilename);
  const relPath = path.posix.join(
    "files",
    bucket,
    `${digest.slice(0, 12)}-${safe}`,
  );
  const fullPath = resolveSafeDataPath(dataDir, relPath);
  mkdirSync(path.dirname(fullPath), { recursive: true });
  if (!existsSync(fullPath)) {
    writeFileSync(fullPath, data);
  }
  return {
    relPath,
    sha256: digest,
    sizeBytes: data.length,
  };
}

export function readStoredBinaryFile(dataDir: string, relPath: string): Buffer {
  const fullPath = resolveSafeDataPath(dataDir, relPath);
  return readFileSync(fullPath);
}

export function verifyStoredFile(
  dataDir: string,
  relPath: string,
  expectedSha256: string,
): { ok: boolean; reason?: string } {
  try {
    const fullPath = resolveSafeDataPath(dataDir, relPath);
    if (!existsSync(fullPath)) return { ok: false, reason: "file missing" };
    const actual = sha256Buffer(readFileSync(fullPath));
    if (actual !== expectedSha256) {
      return { ok: false, reason: "sha256 mismatch" };
    }
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      reason: error instanceof Error ? error.message : String(error),
    };
  }
}
