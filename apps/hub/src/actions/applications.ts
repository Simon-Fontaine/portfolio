"use server";

import { getHub } from "@/lib/hub";
import {
  addEvent,
  attachOriginal,
  checkUpload,
  createActivity,
  createApplication,
  findRepeats,
  markAsSent,
  setActivityDeleted,
  setApplicationDeleted,
  setEventDeleted,
  setFileDeleted,
  updateActivity,
  updateApplication,
  updateEvent,
} from "@/server";
import type { FileKind } from "@/server/enums";
import { addFile } from "@/server/files";
import type { ApplicationInput } from "@/server/validation";
import { fileFrom, num, run } from "./result";

export async function createApplicationAction(input: ApplicationInput) {
  return run(() => createApplication(getHub(), input));
}

export async function repeatsAction(company: string) {
  return run(() => findRepeats(getHub(), company));
}

export async function updateApplicationAction(id: number, patch: unknown) {
  return run(() => updateApplication(getHub(), id, patch));
}

export async function deleteApplicationAction(id: number, deleted = true) {
  return run(() => setApplicationDeleted(getHub(), id, deleted));
}

export async function addEventAction(input: unknown) {
  return run(() => addEvent(getHub(), input));
}

export async function updateEventAction(id: number, patch: unknown) {
  return run(() => updateEvent(getHub(), id, patch));
}

export async function deleteEventAction(id: number, deleted = true) {
  return run(() => setEventDeleted(getHub(), id, deleted));
}

export async function markAsSentAction(
  applicationId: number,
  input: { date: string; documentIds: number[] },
) {
  return run(() => markAsSent(getHub(), applicationId, input));
}

/**
 * Upload a file to an application or an activity.
 * `role=sent` records a file I sent outside the hub: it is `original` only when
 * I confirm it is the exact file sent and say where it comes from.
 */
export async function uploadFileAction(form: FormData) {
  return run(async () => {
    const file = fileFrom(form);
    const { mime, filename } = checkUpload(file.name, file.size);
    const role = form.get("role") === "sent" ? "sent" : "proof";
    const source = String(form.get("source") ?? "").trim();
    if (role === "sent" && form.get("exact") !== "on")
      throw new Error(
        "Confirmez qu'il s'agit du fichier exact envoyé (sinon, ajoutez-le comme preuve).",
      );
    if (role === "sent" && !source)
      throw new Error("Indiquez d'où vient le fichier (ex. e-mail envoyé).");
    const kind = String(form.get("kind") ?? "other") as FileKind;
    return addFile(getHub(), {
      applicationId: num(form.get("applicationId")),
      activityId: num(form.get("activityId")),
      role,
      kind: ["cv", "letter", "other"].includes(kind) ? kind : "other",
      label: String(form.get("label") ?? "").trim() || filename,
      filename,
      mime,
      data: Buffer.from(await file.arrayBuffer()),
      provenance: role === "sent" ? "original" : null,
      provenanceNote: role === "sent" ? source : null,
      sentAt: role === "sent" ? String(form.get("sentAt") ?? "") || null : null,
    });
  });
}

export async function attachOriginalAction(form: FormData) {
  return run(async () => {
    const file = fileFrom(form);
    if (form.get("exact") !== "on")
      throw new Error("Confirmez qu'il s'agit du fichier exact envoyé.");
    return attachOriginal(
      getHub(),
      Number(form.get("fileId")),
      { filename: file.name, data: Buffer.from(await file.arrayBuffer()) },
      String(form.get("source") ?? ""),
    );
  });
}

export async function deleteFileAction(id: number, deleted = true) {
  return run(() => setFileDeleted(getHub(), id, deleted));
}

export async function createActivityAction(input: unknown) {
  return run(() => createActivity(getHub(), input));
}

export async function updateActivityAction(id: number, patch: unknown) {
  return run(() => updateActivity(getHub(), id, patch));
}

export async function deleteActivityAction(id: number, deleted = true) {
  return run(() => setActivityDeleted(getHub(), id, deleted));
}
