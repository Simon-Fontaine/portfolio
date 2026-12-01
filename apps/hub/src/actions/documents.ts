"use server";

import { publishPublicCvs } from "@/documents/cli";
import { forgetHub, getHub } from "@/lib/hub";
import {
  createCv,
  createLetter,
  deleteSnippet,
  duplicateDocument,
  exportBackup,
  restoreBackup,
  saveSnippet,
  setDocumentDeleted,
  updateDocument,
  updateSettings,
} from "@/server";
import { saveProfile, saveVariants } from "@/server/content-repo";
import type { Language } from "@/server/enums";
import { fileFrom, run } from "./result";

export async function createCvAction(
  applicationId: number | null,
  variantId: string,
  lang: Language,
) {
  return run(() => createCv(getHub(), { applicationId, variantId, lang }));
}

export async function createLetterAction(
  applicationId: number | null,
  fromDocumentId?: number,
) {
  return run(() => createLetter(getHub(), { applicationId, fromDocumentId }));
}

export async function saveDocumentAction(id: number, patch: unknown) {
  return run(() => updateDocument(getHub(), id, patch));
}

export async function duplicateDocumentAction(
  id: number,
  applicationId?: number | null,
) {
  return run(() => duplicateDocument(getHub(), id, applicationId));
}

export async function deleteDocumentAction(id: number, deleted = true) {
  return run(() => setDocumentDeleted(getHub(), id, deleted));
}

export async function saveSnippetAction(id: number | null, input: unknown) {
  return run(() => saveSnippet(getHub(), id, input));
}

export async function deleteSnippetAction(id: number) {
  return run(() => deleteSnippet(getHub(), id));
}

/** Writes packages/content/data/profile.json (git-tracked). */
export async function saveProfileAction(profile: unknown) {
  return run(() => {
    saveProfile(profile);
    return null;
  });
}

/** Writes packages/content/data/cv-variants.json (git-tracked). */
export async function saveVariantsAction(variants: unknown) {
  return run(() => {
    saveVariants(variants);
    return null;
  });
}

export async function publishPublicCvsAction() {
  return run(() => publishPublicCvs());
}

export async function updateSettingsAction(input: unknown) {
  return run(() => updateSettings(getHub(), input));
}

export async function backupNowAction() {
  return run(() => exportBackup(getHub()).length);
}

export async function restoreBackupAction(form: FormData) {
  return run(async () => {
    const file = fileFrom(form);
    if (!file.name.endsWith(".sqlite"))
      throw new Error("Choisissez un fichier de sauvegarde .sqlite.");
    const bytes = Buffer.from(await file.arrayBuffer());
    const result = restoreBackup(getHub(), bytes);
    forgetHub();
    getHub(); // reopen (migrates an older backup)
    return result;
  });
}
