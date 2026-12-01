import { createHash } from "node:crypto";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

export type FileBucket = "sent" | "evidence" | "snapshots" | "documents";

export interface StoredFileMeta {
  relPath: string;
  sha256: string;
  sizeBytes: number;
}

export const DEFAULT_MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MiB

export function getMaxUploadBytes(): number {
  const raw = process.env.HUB_MAX_UPLOAD_BYTES?.trim();
  if (raw) {
    const parsed = Number.parseInt(raw, 10);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return DEFAULT_MAX_UPLOAD_BYTES;
}

export const ALLOWED_EVIDENCE_EXTENSIONS = new Set([
  ".pdf",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".gif",
  ".txt",
  ".md",
  ".csv",
  ".eml",
  ".msg",
  ".html",
  ".htm",
  ".docx",
  ".xlsx",
  ".json",
  ".zip",
]);

export const ALLOWED_EMAIL_EXTENSIONS = new Set([".eml", ".msg"]);
export const ALLOWED_BACKUP_EXTENSIONS = new Set([".json", ".zip"]);

export const ALLOWED_EVIDENCE_MIMES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "text/plain",
  "text/markdown",
  "text/csv",
  "text/html",
  "message/rfc822",
  "application/vnd.ms-outlook",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/json",
  "application/zip",
  "application/x-zip-compressed",
  "application/octet-stream",
  "",
]);

export class UploadValidationError extends Error {
  readonly statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "UploadValidationError";
    this.statusCode = statusCode;
  }
}

export function sha256Buffer(data: Buffer): string {
  return createHash("sha256").update(data).digest("hex");
}

/**
 * Strip path traversal, directory separators, drive letters, and control characters
 * from any untrusted filename. Never trust the returned name as a path directly.
 */
export function sanitizeFilename(filename: string): string {
  const withoutNull = filename.replaceAll("\0", "").trim();
  // Split across both POSIX and Windows separators and take the final segment.
  const segments = withoutNull
    .replace(/^[A-Za-z]:/, "")
    .split(/[\\/]+/)
    .filter((seg) => seg.length > 0 && seg !== "." && seg !== "..");
  const last = segments[segments.length - 1] ?? "";
  const cleaned = last
    .replace(/^[A-Za-z]:/, "")
    .replace(/\.\.+/g, ".")
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/^[._]+|[._]+$/g, "")
    .slice(0, 120);
  return cleaned || "file.bin";
}

/** Extract a safe lowercase extension (`.pdf`, `.png`, etc.) or `.bin`. */
export function safeFileExtension(filename: string): string {
  const safe = sanitizeFilename(filename);
  const ext = path.posix.extname(safe).toLowerCase();
  if (/^\.[a-z0-9]{1,10}$/.test(ext)) return ext;
  return ".bin";
}

export function validateUploadFile(options: {
  filename: string;
  mimeType?: string;
  sizeBytes: number;
  maxBytes?: number;
  mode?: "evidence" | "email" | "backup";
}): { sanitizedFilename: string; extension: string } {
  const maxBytes = options.maxBytes ?? getMaxUploadBytes();
  if (options.sizeBytes > maxBytes) {
    const limitMb = (maxBytes / (1024 * 1024)).toFixed(1);
    throw new UploadValidationError(
      `File "${sanitizeFilename(options.filename)}" exceeds maximum upload size of ${limitMb} MB.`,
      413,
    );
  }

  const sanitizedFilename = sanitizeFilename(options.filename);
  const ext = path.posix.extname(sanitizedFilename).toLowerCase();
  const mode = options.mode ?? "evidence";

  if (mode === "email") {
    if (!ALLOWED_EMAIL_EXTENSIONS.has(ext)) {
      throw new UploadValidationError(
        `Unsupported email file extension "${ext || "(none)"}". Allowed: .eml, .msg.`,
        400,
      );
    }
    return { sanitizedFilename, extension: ext };
  }

  if (mode === "backup") {
    if (!ALLOWED_BACKUP_EXTENSIONS.has(ext)) {
      throw new UploadValidationError(
        `Unsupported backup file extension "${ext || "(none)"}". Allowed: .json, .zip.`,
        400,
      );
    }
    return { sanitizedFilename, extension: ext };
  }

  if (!ALLOWED_EVIDENCE_EXTENSIONS.has(ext)) {
    throw new UploadValidationError(
      `File type "${ext || "(none)"}" is not allowed for upload.`,
      400,
    );
  }

  const normalizedMime = (options.mimeType ?? "")
    .split(";")[0]
    .trim()
    .toLowerCase();
  if (normalizedMime && !ALLOWED_EVIDENCE_MIMES.has(normalizedMime)) {
    throw new UploadValidationError(
      `MIME type "${normalizedMime}" is not allowed for upload.`,
      400,
    );
  }

  return { sanitizedFilename, extension: ext };
}

/**
 * Resolve a relative file path inside `dataDir` while blocking directory traversal,
 * absolute paths, drive letters, backslashes, null bytes, and symlinks.
 */
export function resolveSafeDataPath(dataDir: string, relPath: string): string {
  if (
    !relPath ||
    relPath.includes("\0") ||
    relPath.includes("\\") ||
    relPath.startsWith("/") ||
    /^[A-Za-z]:/.test(relPath)
  ) {
    throw new Error(`Unsafe file path rejected: ${relPath}`);
  }
  const parts = relPath.split("/");
  if (parts.some((p) => p === ".." || p === ".")) {
    throw new Error(`Path traversal rejected: ${relPath}`);
  }

  const root = path.resolve(dataDir);
  const target = path.resolve(root, relPath);
  const relative = path.relative(root, target);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error(`Unsafe file path outside HUB_DATA_DIR: ${relPath}`);
  }

  // Reject any existing symlink (including dangling symlinks) along the target path inside dataDir.
  let current = root;
  for (const part of parts) {
    current = path.join(current, part);
    let stat: ReturnType<typeof lstatSync> | null = null;
    try {
      stat = lstatSync(current);
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code !== "ENOENT") {
        throw err;
      }
    }
    if (stat?.isSymbolicLink()) {
      throw new Error(`Symlink path rejected inside HUB_DATA_DIR: ${relPath}`);
    }
  }

  return target;
}

/**
 * Write a binary buffer to `<dataDir>/files/<bucket>/<sha256><safeExt>`.
 * Uses strictly hash-generated filenames on disk so untrusted user filenames
 * never appear in filesystem paths; original names live only in SQLite metadata.
 */
export function storeBinaryFile(
  dataDir: string,
  bucket: FileBucket,
  originalFilename: string,
  data: Buffer,
  options?: { maxBytes?: number },
): StoredFileMeta {
  const maxBytes = options?.maxBytes ?? getMaxUploadBytes();
  if (data.length > maxBytes) {
    throw new UploadValidationError(
      `File exceeds maximum size of ${(maxBytes / (1024 * 1024)).toFixed(1)} MB.`,
      413,
    );
  }
  const digest = sha256Buffer(data);
  const ext = safeFileExtension(originalFilename);
  const relPath = path.posix.join("files", bucket, `${digest}${ext}`);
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
