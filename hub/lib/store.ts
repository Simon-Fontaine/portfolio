/**
 * The private data: one JSON file read on every request (it is small) and
 * written atomically under a lock. Before the first change of each day, a
 * backup of the previous state is written (see backup.ts).
 */
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { dailyBackup } from "./backup";
import { today } from "./dates";
import { newId } from "./ids";
import { storeFile } from "./paths";
import {
  type Activity,
  type Application,
  type CvDoc,
  type Doc,
  defaultSettings,
  type FileRecord,
  type LetterDoc,
  type Status,
  type Store,
  statuses,
} from "./types";

export { newId };

export function now() {
  return new Date().toISOString();
}

// ── Normalisation: forgiving reads, so a hand edit never breaks the app ──────

const str = (value: unknown) => (typeof value === "string" ? value : "");

function normalizeApplication(raw: Partial<Application>): Application {
  return {
    id: str(raw.id) || newId(),
    company: str(raw.company),
    position: str(raw.position),
    location: str(raw.location),
    contact: str(raw.contact),
    kind: raw.kind ?? "offer",
    channel: str(raw.channel),
    lang: raw.lang === "en" ? "en" : "fr",
    offerUrl: str(raw.offerUrl),
    reference: str(raw.reference),
    description: str(raw.description),
    status: statuses.includes(raw.status as Status)
      ? (raw.status as Status)
      : // "Sans réponse" used to be set by hand: it is now computed.
        (raw.status as string) === "no_response"
        ? "sent"
        : "preparing",
    appliedOn: str(raw.appliedOn),
    next: raw.next?.date || raw.next?.note ? raw.next : null,
    notes: str(raw.notes),
    events: (raw.events ?? []).map((event) => ({
      id: str(event.id) || newId(),
      date: str(event.date),
      time: str(event.time),
      place: str(event.place),
      kind: event.kind ?? "note",
      note: str(event.note),
    })),
    createdAt: str(raw.createdAt) || now(),
    updatedAt: str(raw.updatedAt) || now(),
  };
}

function normalizeActivity(raw: Partial<Activity>): Activity {
  return {
    id: str(raw.id) || newId(),
    date: str(raw.date),
    time: str(raw.time),
    place: str(raw.place),
    kind: raw.kind ?? "other",
    organisation: str(raw.organisation),
    title: str(raw.title),
    detail: str(raw.detail),
    outcome: str(raw.outcome),
    createdAt: str(raw.createdAt) || now(),
    updatedAt: str(raw.updatedAt) || now(),
  };
}

function normalizeDoc(raw: Doc): Doc {
  const base = {
    id: str(raw.id) || newId(),
    title: str(raw.title),
    lang: raw.lang === "en" ? ("en" as const) : ("fr" as const),
    applicationId: raw.applicationId ?? null,
    showPhone: raw.showPhone ?? true,
    sentAt: str(raw.sentAt),
    frozenProfile: raw.frozenProfile ?? null,
    lastExport: raw.lastExport ?? null,
    createdAt: str(raw.createdAt) || now(),
    updatedAt: str(raw.updatedAt) || now(),
  };
  if (raw.kind === "cv") {
    const cv = raw as CvDoc;
    return {
      ...base,
      kind: "cv",
      isPublic: Boolean(cv.isPublic),
      sections: cv.sections ?? [],
      text: cv.text ?? {},
    };
  }
  const letter = raw as LetterDoc;
  return {
    ...base,
    kind: "letter",
    headline: letter.headline ?? {},
    recipient: str(letter.recipient),
    place: str(letter.place),
    date: str(letter.date),
    subject: str(letter.subject),
    greeting: str(letter.greeting),
    paragraphs: (letter.paragraphs ?? []).map((p) => ({
      id: str(p.id) || newId(),
      text: str(p.text),
    })),
    closing: str(letter.closing),
    signature: str(letter.signature),
  };
}

function normalizeFile(raw: Partial<FileRecord>): FileRecord {
  return {
    id: str(raw.id) || newId(),
    applicationId: raw.applicationId ?? null,
    activityId: raw.activityId ?? null,
    documentId: raw.documentId ?? null,
    role: raw.role ?? "sent",
    label: str(raw.label),
    name: str(raw.name),
    sha: str(raw.sha),
    size: raw.size ?? 0,
    mime: str(raw.mime),
    date: str(raw.date),
    createdAt: str(raw.createdAt) || now(),
  };
}

export function normalizeStore(raw: Partial<Store>): Store {
  return {
    version: 1,
    settings: { ...defaultSettings, ...(raw.settings ?? {}) },
    applications: (raw.applications ?? []).map(normalizeApplication),
    activities: (raw.activities ?? []).map(normalizeActivity),
    documents: (raw.documents ?? []).map(normalizeDoc),
    files: (raw.files ?? []).map(normalizeFile),
  };
}

// ── Read and write ───────────────────────────────────────────────────────────

export function readStore(): Store {
  if (!existsSync(storeFile)) return normalizeStore({});
  const text = readFileSync(storeFile, "utf8");
  return normalizeStore(JSON.parse(text) as Partial<Store>);
}

/** Write atomically: a temporary file, then a rename (retried on Windows locks). */
export function writeJson(file: string, value: unknown) {
  mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  for (let attempt = 0; ; attempt++) {
    try {
      renameSync(temp, file);
      return;
    } catch (error) {
      if (attempt >= 10) throw error;
      // Another program (antivirus, indexer) holds the file: wait a little.
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 40);
    }
  }
}

type Global = typeof globalThis & {
  carnetLock?: Promise<unknown>;
  carnetBackupDay?: string;
};
const g = globalThis as Global;

/**
 * Change the data: `change` receives a fresh copy and mutates it. Calls are
 * queued, so two changes never overwrite each other.
 */
export function mutate<T>(change: (store: Store) => T): Promise<T> {
  const run = async () => {
    const store = readStore();
    if (g.carnetBackupDay !== today() && existsSync(storeFile)) {
      try {
        dailyBackup();
        g.carnetBackupDay = today();
      } catch (error) {
        console.error("[carnet] daily backup failed", error);
      }
    }
    const result = change(store);
    writeJson(storeFile, store);
    return result;
  };
  const next = (g.carnetLock ?? Promise.resolve()).then(run, run);
  g.carnetLock = next.catch(() => undefined);
  return next;
}

export function findApplication(store: Store, id: string) {
  const application = store.applications.find((a) => a.id === id);
  if (!application) throw new Error("Candidature introuvable.");
  return application;
}

export function findDoc(store: Store, id: string) {
  const doc = store.documents.find((d) => d.id === id);
  if (!doc) throw new Error("Document introuvable.");
  return doc;
}
