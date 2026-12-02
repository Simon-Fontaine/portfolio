"use server";
/**
 * Every change to the data goes through here. Each action changes the JSON
 * file under the lock (see store.ts) and refreshes the pages.
 */
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { today } from "./dates";
import { freezeDocument, newCv, newLetter, writePublicCvs } from "./docs";
import { saveBlob } from "./files";
import { readProfile } from "./profile";
import {
  findApplication,
  findDoc,
  mutate,
  newId,
  now,
  readStore,
} from "./store";
import type {
  Activity,
  AppEvent,
  Application,
  ApplicationKind,
  CvDoc,
  Doc,
  FileRecord,
  Lang,
  LetterDoc,
  NextStep,
  Provenance,
  Settings,
  Status,
} from "./types";
import { eventInfo } from "./vocab";

function refresh() {
  revalidatePath("/", "layout");
}

async function origin() {
  const host = (await headers()).get("host") ?? "127.0.0.1:4310";
  return `http://${host}`;
}

const clean = (value: unknown) =>
  typeof value === "string" ? value.trim() : "";

// ── Applications ─────────────────────────────────────────────────────────────

export async function createApplication(input: {
  company: string;
  position: string;
  offerUrl?: string;
  kind: ApplicationKind;
  location?: string;
  channel?: string;
  contact?: string;
  lang?: Lang;
  offerText?: string;
  appliedOn?: string;
}) {
  const company = clean(input.company);
  if (!company) throw new Error("Le nom de l'entreprise est nécessaire.");
  const id = await mutate((store) => {
    const stamp = now();
    const application: Application = {
      id: newId(),
      company,
      position: clean(input.position),
      location: clean(input.location),
      contact: clean(input.contact),
      kind: input.kind,
      channel: clean(input.channel),
      lang: input.lang ?? "fr",
      offerUrl: clean(input.offerUrl),
      reference: "",
      offerText: clean(input.offerText),
      status: input.appliedOn ? "sent" : "preparing",
      appliedOn: clean(input.appliedOn),
      next: null,
      notes: "",
      events: [],
      createdAt: stamp,
      updatedAt: stamp,
    };
    store.applications.push(application);
    return application.id;
  });
  refresh();
  return id;
}

type ApplicationPatch = Partial<
  Omit<Application, "id" | "events" | "createdAt" | "updatedAt">
>;

export async function updateApplication(id: string, patch: ApplicationPatch) {
  await mutate((store) => {
    const application = findApplication(store, id);
    for (const [key, value] of Object.entries(patch))
      (application as unknown as Record<string, unknown>)[key] =
        typeof value === "string" ? value.trim() : value;
    application.updatedAt = now();
  });
  refresh();
}

export async function setStatus(id: string, status: Status) {
  await updateApplication(id, { status });
}

export async function setNextStep(id: string, next: NextStep | null) {
  await updateApplication(id, {
    next:
      next && (next.date || next.note.trim())
        ? { date: next.date, note: next.note.trim() }
        : null,
  });
}

export interface ApplicationSnapshot {
  application: Application;
  documents: Doc[];
  files: FileRecord[];
}

export async function deleteApplication(
  id: string,
): Promise<ApplicationSnapshot> {
  const snapshot = await mutate((store) => {
    const application = findApplication(store, id);
    const documents = store.documents.filter((d) => d.applicationId === id);
    const files = store.files.filter((f) => f.applicationId === id);
    store.applications = store.applications.filter((a) => a.id !== id);
    store.documents = store.documents.filter((d) => d.applicationId !== id);
    store.files = store.files.filter((f) => f.applicationId !== id);
    return { application, documents, files };
  });
  refresh();
  return snapshot;
}

export async function restoreApplication(snapshot: ApplicationSnapshot) {
  await mutate((store) => {
    if (store.applications.some((a) => a.id === snapshot.application.id))
      return;
    store.applications.push(snapshot.application);
    store.documents.push(...snapshot.documents);
    store.files.push(...snapshot.files);
  });
  refresh();
}

// ── Timeline ─────────────────────────────────────────────────────────────────

/** Log an event; answers move the status forward. Returns the new status if changed. */
export async function addEvent(
  applicationId: string,
  input: Omit<AppEvent, "id">,
): Promise<Status | null> {
  const changed = await mutate((store) => {
    const application = findApplication(store, applicationId);
    application.events.push({
      id: newId(),
      date: input.date || today(),
      time: clean(input.time),
      place: clean(input.place),
      kind: input.kind,
      note: clean(input.note),
    });
    let next: Status | null = null;
    const target = eventInfo[input.kind].status;
    const isOpen = ["preparing", "sent", "on_hold", "in_process"].includes(
      application.status,
    );
    if (target && target !== application.status) {
      if (
        target === "in_process"
          ? isOpen && application.status !== "in_process"
          : true
      )
        next = target;
    }
    if (input.kind === "acknowledged" && application.status === "preparing")
      next = "sent";
    if (next) application.status = next;
    if (!application.appliedOn && application.status !== "preparing")
      application.appliedOn = input.date || today();
    if (input.kind === "followup" && application.next) application.next = null;
    application.updatedAt = now();
    return next;
  });
  refresh();
  return changed;
}

export async function updateEvent(
  applicationId: string,
  eventId: string,
  patch: Partial<Omit<AppEvent, "id">>,
) {
  await mutate((store) => {
    const application = findApplication(store, applicationId);
    const event = application.events.find((e) => e.id === eventId);
    if (!event) throw new Error("Événement introuvable.");
    Object.assign(event, patch);
    application.updatedAt = now();
  });
  refresh();
}

export async function deleteEvent(applicationId: string, eventId: string) {
  const removed = await mutate((store) => {
    const application = findApplication(store, applicationId);
    const index = application.events.findIndex((e) => e.id === eventId);
    const [event] = application.events.splice(index, 1);
    application.updatedAt = now();
    return { event, index };
  });
  refresh();
  return removed;
}

export async function restoreEvent(
  applicationId: string,
  removed: { event: AppEvent; index: number },
) {
  await mutate((store) => {
    const application = findApplication(store, applicationId);
    application.events.splice(removed.index, 0, removed.event);
  });
  refresh();
}

/** "J'ai relancé": log a follow-up today and clear the next step. */
export async function followedUp(applicationId: string, note = "") {
  return addEvent(applicationId, {
    date: today(),
    time: "",
    place: "",
    kind: "followup",
    note,
  });
}

// ── Sending ──────────────────────────────────────────────────────────────────

export async function markSent(
  applicationId: string,
  input: {
    date: string;
    channel: string;
    documentIds: string[];
    /** A CV template to copy for this application (when none is linked). */
    cvTemplateId?: string;
    attachments: {
      label: string;
      sha: string;
      name: string;
      size: number;
      mime: string;
    }[];
    remindOn: string;
  },
) {
  const date = input.date || today();
  const base = await origin();
  let application = findApplication(readStore(), applicationId);
  const documentIds = [...input.documentIds];

  if (input.cvTemplateId) {
    const id = await mutate((store) => {
      const template = findDoc(store, input.cvTemplateId as string) as CvDoc;
      const doc = newCv({
        from: template,
        application,
        lang: template.lang,
      });
      doc.title = `CV – ${application.company}`;
      store.documents.push(doc);
      return doc.id;
    });
    documentIds.push(id);
  }

  for (const docId of documentIds)
    await freezeDocument(base, docId, application, date);

  await mutate((store) => {
    application = findApplication(store, applicationId);
    for (const attachment of input.attachments)
      store.files.push({
        id: newId(),
        applicationId,
        activityId: null,
        documentId: null,
        role: "sent",
        label: attachment.label,
        name: attachment.name,
        sha: attachment.sha,
        size: attachment.size,
        mime: attachment.mime,
        provenance: "original",
        note: "",
        date,
        createdAt: now(),
      });
    application.appliedOn = date;
    if (clean(input.channel)) application.channel = clean(input.channel);
    if (application.status === "preparing") application.status = "sent";
    if (input.remindOn)
      application.next = {
        date: input.remindOn,
        note: "Relancer si pas de nouvelles",
      };
    application.updatedAt = now();
  });
  refresh();
}

// ── Activities ───────────────────────────────────────────────────────────────

export async function createActivity(input: Partial<Activity>) {
  const id = await mutate((store) => {
    const stamp = now();
    const activity: Activity = {
      id: newId(),
      date: input.date || today(),
      time: clean(input.time),
      place: clean(input.place),
      kind: input.kind ?? "appointment",
      organisation: clean(input.organisation),
      title: clean(input.title),
      detail: clean(input.detail),
      outcome: clean(input.outcome),
      createdAt: stamp,
      updatedAt: stamp,
    };
    store.activities.push(activity);
    return activity.id;
  });
  refresh();
  return id;
}

export async function updateActivity(
  id: string,
  patch: Partial<Omit<Activity, "id" | "createdAt" | "updatedAt">>,
) {
  await mutate((store) => {
    const activity = store.activities.find((a) => a.id === id);
    if (!activity) throw new Error("Démarche introuvable.");
    for (const [key, value] of Object.entries(patch))
      (activity as unknown as Record<string, unknown>)[key] =
        typeof value === "string" ? value.trim() : value;
    activity.updatedAt = now();
  });
  refresh();
}

export async function deleteActivity(id: string) {
  const snapshot = await mutate((store) => {
    const activity = store.activities.find((a) => a.id === id);
    if (!activity) throw new Error("Démarche introuvable.");
    const files = store.files.filter((f) => f.activityId === id);
    store.activities = store.activities.filter((a) => a.id !== id);
    store.files = store.files.filter((f) => f.activityId !== id);
    return { activity, files };
  });
  refresh();
  return snapshot;
}

export async function restoreActivity(snapshot: {
  activity: Activity;
  files: FileRecord[];
}) {
  await mutate((store) => {
    store.activities.push(snapshot.activity);
    store.files.push(...snapshot.files);
  });
  refresh();
}

// ── Documents ────────────────────────────────────────────────────────────────

export async function createCv(input: {
  fromId?: string | null;
  applicationId?: string | null;
  lang?: Lang;
  title?: string;
}) {
  const id = await mutate((store) => {
    const from = input.fromId ? (findDoc(store, input.fromId) as CvDoc) : null;
    const application = input.applicationId
      ? findApplication(store, input.applicationId)
      : null;
    const doc = newCv({
      from,
      application,
      lang: input.lang,
      title: input.title,
    });
    store.documents.push(doc);
    return doc.id;
  });
  refresh();
  return id;
}

export async function createLetter(input: {
  fromId?: string | null;
  applicationId?: string | null;
  lang?: Lang;
}) {
  const profile = readProfile();
  const id = await mutate((store) => {
    const from = input.fromId
      ? (findDoc(store, input.fromId) as LetterDoc)
      : null;
    const application = input.applicationId
      ? findApplication(store, input.applicationId)
      : null;
    const doc = newLetter(profile, { from, application, lang: input.lang });
    store.documents.push(doc);
    return doc.id;
  });
  refresh();
  return id;
}

/** A fresh, editable copy (not linked, not sent). */
export async function duplicateDoc(id: string) {
  const copyId = await mutate((store) => {
    const doc = findDoc(store, id);
    const stamp = now();
    const copy: Doc = {
      ...structuredClone(doc),
      id: newId(),
      title: `${doc.title} (copie)`,
      applicationId: doc.sentAt ? null : doc.applicationId,
      sentAt: "",
      frozenProfile: null,
      lastExport: null,
      createdAt: stamp,
      updatedAt: stamp,
      ...(doc.kind === "cv" ? { isPublic: false } : {}),
    } as Doc;
    store.documents.push(copy);
    return copy.id;
  });
  refresh();
  return copyId;
}

export async function deleteDoc(id: string) {
  const snapshot = await mutate((store) => {
    const doc = findDoc(store, id);
    if (doc.kind === "cv" && doc.isPublic)
      throw new Error(
        "Le CV du portfolio ne peut pas être supprimé. Choisissez d'abord un autre CV pour le portfolio.",
      );
    store.documents = store.documents.filter((d) => d.id !== id);
    return doc;
  });
  refresh();
  return snapshot;
}

export async function restoreDoc(doc: Doc) {
  await mutate((store) => {
    if (!store.documents.some((d) => d.id === doc.id))
      store.documents.push(doc);
  });
  refresh();
}

export async function linkDoc(id: string, applicationId: string | null) {
  await mutate((store) => {
    const doc = findDoc(store, id);
    // A sent document stays where it was sent; one sent without a known
    // application (imported) can still be attached, with its PDFs.
    if (doc.sentAt && doc.applicationId)
      throw new Error("Un document envoyé reste avec sa candidature.");
    if (doc.sentAt && !applicationId)
      throw new Error("Choisissez une candidature.");
    doc.applicationId = applicationId;
    doc.updatedAt = now();
    if (doc.sentAt)
      for (const file of store.files)
        if (file.documentId === id && !file.applicationId)
          file.applicationId = applicationId;
  });
  refresh();
}

export async function renameDoc(id: string, title: string) {
  await mutate((store) => {
    const doc = findDoc(store, id);
    doc.title = title.trim() || doc.title;
    doc.updatedAt = now();
  });
  refresh();
}

export async function makePublicCv(id: string) {
  await mutate((store) => {
    for (const doc of store.documents)
      if (doc.kind === "cv") doc.isPublic = doc.id === id;
    store.settings.publicCvHash = "";
  });
  refresh();
}

/** Print the portfolio's CVs (FR and EN) into public/cv. */
export async function publishPublicCvs() {
  await writePublicCvs(await origin());
  refresh();
}

// ── Files ────────────────────────────────────────────────────────────────────

/**
 * Store an uploaded file. With `fillId`, the file completes a record marked
 * "missing" (and every other missing record with the same label, when asked).
 */
export async function uploadFile(form: FormData) {
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0)
    throw new Error("Aucun fichier.");
  const data = Buffer.from(await file.arrayBuffer());
  const { sha, size } = saveBlob(data, file.name);
  const role = (form.get("role") as FileRecord["role"]) || "sent";
  const label = clean(form.get("label")) || file.name.replace(/\.[^.]+$/, "");
  const provenance = (form.get("provenance") as Provenance) || "original";
  const fillId = clean(form.get("fillId"));
  const fillAll = form.get("fillAll") === "1";
  const filled = await mutate((store) => {
    const patch = {
      name: file.name,
      sha,
      size,
      mime: file.type || "application/octet-stream",
      provenance,
    };
    if (fillId) {
      const target = store.files.find((f) => f.id === fillId);
      if (!target) throw new Error("Fichier introuvable.");
      const targets = fillAll
        ? store.files.filter(
            (f) => f.provenance === "missing" && f.label === target.label,
          )
        : [target];
      for (const t of targets) Object.assign(t, patch);
      // Uploaded once, offered at every future send.
      if (!store.files.some((f) => f.role === "library" && f.sha === sha))
        store.files.push({
          ...target,
          ...patch,
          id: newId(),
          applicationId: null,
          activityId: null,
          documentId: null,
          role: "library",
          note: "",
          createdAt: now(),
        });
      return targets.length;
    }
    store.files.push({
      id: newId(),
      applicationId: clean(form.get("applicationId")) || null,
      activityId: clean(form.get("activityId")) || null,
      documentId: null,
      role,
      label,
      ...patch,
      note: clean(form.get("note")),
      date: clean(form.get("date")) || today(),
      createdAt: now(),
    });
    return 1;
  });
  refresh();
  return filled;
}

export async function updateFile(
  id: string,
  patch: Partial<Pick<FileRecord, "label" | "note" | "provenance" | "date">>,
) {
  await mutate((store) => {
    const file = store.files.find((f) => f.id === id);
    if (!file) throw new Error("Fichier introuvable.");
    Object.assign(file, patch);
  });
  refresh();
}

export async function deleteFile(id: string) {
  const removed = await mutate((store) => {
    const file = store.files.find((f) => f.id === id);
    if (!file) throw new Error("Fichier introuvable.");
    store.files = store.files.filter((f) => f.id !== id);
    return file;
  });
  refresh();
  return removed;
}

export async function restoreFile(file: FileRecord) {
  await mutate((store) => {
    store.files.push(file);
  });
  refresh();
}

/** Record a sent attachment without its file (to add it later). */
export async function addMissingAttachment(
  applicationId: string,
  label: string,
  date: string,
) {
  await mutate((store) => {
    store.files.push({
      id: newId(),
      applicationId,
      activityId: null,
      documentId: null,
      role: "sent",
      label: label.trim(),
      name: "",
      sha: "",
      size: 0,
      mime: "",
      provenance: "missing",
      note: "",
      date: date || today(),
      createdAt: now(),
    });
  });
  refresh();
}

// ── Settings ─────────────────────────────────────────────────────────────────

export async function updateSettings(patch: Partial<Settings>) {
  await mutate((store) => {
    Object.assign(store.settings, patch);
  });
  refresh();
}

/** Show the data folder in the file explorer. */
export async function openDataFolder() {
  const { spawn } = await import("node:child_process");
  const { dataDir } = await import("./paths");
  const command =
    process.platform === "win32"
      ? "explorer"
      : process.platform === "darwin"
        ? "open"
        : "xdg-open";
  spawn(command, [dataDir], { detached: true, stdio: "ignore" }).unref();
}

/** Write today's backup now (and copy it to the second folder, if set). */
export async function backupNow() {
  const { dailyBackup, backupName } = await import("./backup");
  const { existsSync, unlinkSync } = await import("node:fs");
  const path = await import("node:path");
  const { backupsDir } = await import("./paths");
  const file = path.join(backupsDir, backupName());
  if (existsSync(file)) unlinkSync(file);
  dailyBackup();
  refresh();
  return backupName();
}
