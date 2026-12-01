/**
 * The data lives in one JSON file, `private/job-search.json` (git-ignored).
 * It is read and validated on every request, so it can also be edited by
 * hand: a mistake is reported with the record and field instead of being
 * silently "fixed". Writes are atomic (temporary file, then rename) and the
 * file is copied to `private/backups/` before the first change of each day.
 */
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { today } from "./dates";
import { DataError, emptyJobSearch, type JobSearch, validate } from "./model";

export const DEFAULT_FILE = path.join(
  process.cwd(),
  "private",
  "job-search.json",
);
/** Daily backups kept. */
const KEEP_BACKUPS = 60;

export class Store {
  constructor(readonly file = DEFAULT_FILE) {}

  get backupDir() {
    return path.join(path.dirname(this.file), "backups");
  }

  read(): JobSearch {
    if (!existsSync(this.file)) return emptyJobSearch();
    let raw: unknown;
    try {
      raw = JSON.parse(readFileSync(this.file, "utf8"));
    } catch (error) {
      throw new DataError(
        `${this.file} is not valid JSON: ${(error as Error).message}`,
      );
    }
    try {
      return validate(raw);
    } catch (error) {
      if (error instanceof DataError)
        throw new DataError(`${this.file}, ${error.message}`);
      throw error;
    }
  }

  /** Change the data: `change` edits a fresh copy, which is validated and saved. */
  update(change: (data: JobSearch) => void) {
    const data = this.read();
    change(data);
    this.write(data);
    return data;
  }

  write(data: JobSearch) {
    validate(data);
    mkdirSync(path.dirname(this.file), { recursive: true });
    this.backup();
    const temporary = `${this.file}.tmp`;
    writeFileSync(temporary, `${JSON.stringify(clean(data), null, 2)}\n`);
    renameSync(temporary, this.file);
  }

  /** Keep a copy of the file as it was before today's first change. */
  private backup() {
    if (!existsSync(this.file)) return;
    const name = path.basename(this.file, ".json");
    const target = path.join(this.backupDir, `${name}-${today()}.json`);
    if (existsSync(target)) return;
    mkdirSync(this.backupDir, { recursive: true });
    copyFileSync(this.file, target);
    const old = readdirSync(this.backupDir)
      .filter((f) => f.startsWith(`${name}-`) && f.endsWith(".json"))
      .sort()
      .slice(0, -KEEP_BACKUPS);
    for (const file of old) rmSync(path.join(this.backupDir, file));
  }
}

/** Drop empty optional fields and trim text, so the file stays short and readable. */
function clean<T>(value: T): T {
  if (Array.isArray(value)) return value.map(clean) as T;
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .map(([k, v]) => [k, typeof v === "string" ? v.trim() : clean(v)])
        .filter(([k, v]) => v !== undefined && (v !== "" || k === "name")),
    ) as T;
  return value;
}
