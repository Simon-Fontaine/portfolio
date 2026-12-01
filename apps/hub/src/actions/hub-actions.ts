"use server";

import {
  archiveApplication,
  convertActivityToApplication,
  createActivity,
  createApplication,
  createCompany,
  createContact,
  createDailySnapshot,
  createDocument,
  createEvent,
  createWeeklyFullZipBackup,
  detectRepeatApplications,
  duplicateDocumentAsNewVersion,
  fetchOfferMetadata,
  getApplicationDetail,
  type HubLanguage,
  markApplicationAsApplied,
  restoreActivity,
  restoreApplication,
  restoreCompany,
  restoreContact,
  restoreDocument,
  restoreEvent,
  restoreEvidence,
  saveOfferHtmlSnapshot,
  searchHub,
  softDeleteActivity,
  softDeleteApplication,
  softDeleteCompany,
  softDeleteContact,
  softDeleteDocument,
  softDeleteEvent,
  softDeleteEvidence,
  todayBrussels,
  updateActivity,
  updateApplication,
  updateCompany,
  updateContact,
  updateDocument,
  updateEvent,
  updateSettings,
} from "@portfolio/core";
import { revalidatePath } from "next/cache";
import { getHub } from "../lib/db";
import { renderHubDocumentPdf } from "../lib/document-render";

export type ActionResult<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; error: string };

function wrap<T>(fn: () => T): ActionResult<T> {
  try {
    return { ok: true, data: fn() };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

async function wrapAsync<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

function revalidateAll(applicationId?: number) {
  revalidatePath("/");
  revalidatePath("/applications");
  revalidatePath("/companies");
  revalidatePath("/activities");
  revalidatePath("/documents");
  revalidatePath("/forem");
  revalidatePath("/settings");
  if (applicationId) {
    revalidatePath(`/applications/${applicationId}`);
  }
}

// ── Search & Lookup ──────────────────────────────────────────────────────────

export async function searchHubAction(query: string) {
  return wrap(() => searchHub(getHub(), query, 25));
}

export async function checkDuplicateAction(
  companyName: string,
  position?: string,
  date?: string,
) {
  return wrap(() =>
    detectRepeatApplications(getHub(), companyName, position, date),
  );
}

export async function fetchOfferUrlAction(url: string) {
  return wrapAsync(async () => {
    const meta = await fetchOfferMetadata(url);
    return meta;
  });
}

export async function captureOfferSnapshotAction(
  applicationId: number,
  url: string,
) {
  return wrapAsync(async () => {
    const meta = await fetchOfferMetadata(url);
    if (!meta) {
      throw new Error(
        "Unable to fetch HTML from this URL (blocked, offline, or non-HTML).",
      );
    }
    const ctx = getHub();
    const res = saveOfferHtmlSnapshot(ctx, applicationId, meta.html);
    if (meta.description) {
      const existing = getApplicationDetail(ctx, applicationId);
      if (existing && !existing.offerText) {
        updateApplication(ctx, applicationId, { offerText: meta.description });
      }
    }
    revalidateAll(applicationId);
    return res.stored;
  });
}

// ── Applications ─────────────────────────────────────────────────────────────

export async function createApplicationAction(input: {
  companyName: string;
  position: string;
  date: string;
  location?: string;
  kind?: string;
  language?: string;
  channel?: string;
  offerUrl?: string;
  reference?: string;
  offerText?: string;
  status?: string;
  contactName?: string;
  nextActionAt?: string;
  nextActionNote?: string;
  notes?: string;
  verify?: string;
  offerSnapshotHtml?: string;
}) {
  return wrap(() => {
    const ctx = getHub();
    const { offerSnapshotHtml, ...rest } = input;
    const created = createApplication(ctx, rest);
    if (offerSnapshotHtml) {
      saveOfferHtmlSnapshot(ctx, created.id, offerSnapshotHtml);
    }
    revalidateAll(created.id);
    return created;
  });
}

export async function updateApplicationAction(
  id: number,
  input: Record<string, unknown>,
) {
  return wrap(() => {
    const updated = updateApplication(getHub(), id, input);
    revalidateAll(id);
    return updated;
  });
}

export async function archiveApplicationAction(id: number) {
  return wrap(() => {
    const res = archiveApplication(getHub(), id);
    revalidateAll(id);
    return res;
  });
}

export async function softDeleteApplicationAction(id: number) {
  return wrap(() => {
    const res = softDeleteApplication(getHub(), id);
    revalidateAll(id);
    return res;
  });
}

export async function restoreApplicationAction(id: number) {
  return wrap(() => {
    const res = restoreApplication(getHub(), id);
    revalidateAll(id);
    return res;
  });
}

// ── Events ───────────────────────────────────────────────────────────────────

export async function createEventAction(input: {
  applicationId: number;
  date: string;
  time?: string;
  location?: string;
  kind: string;
  note?: string;
}) {
  return wrap(() => {
    const res = createEvent(getHub(), input);
    revalidateAll(input.applicationId);
    return res;
  });
}

export async function updateEventAction(
  id: number,
  applicationId: number,
  input: Record<string, unknown>,
) {
  return wrap(() => {
    const res = updateEvent(getHub(), id, input);
    revalidateAll(applicationId);
    return res;
  });
}

export async function softDeleteEventAction(id: number, applicationId: number) {
  return wrap(() => {
    const res = softDeleteEvent(getHub(), id);
    revalidateAll(applicationId);
    return res;
  });
}

export async function restoreEventAction(id: number, applicationId: number) {
  return wrap(() => {
    const res = restoreEvent(getHub(), id);
    revalidateAll(applicationId);
    return res;
  });
}

// ── Documents & Atomic Mark as Applied ───────────────────────────────────────

export async function createDocumentAction(input: {
  applicationId?: number | null;
  kind: "cv" | "letter";
  lang: "fr" | "en";
  title: string;
  slug?: string | null;
  contentJson: string;
}) {
  return wrap(() => {
    const res = createDocument(getHub(), {
      ...input,
      provenance: "reconstructed",
      provenanceSource: "Hub Document Studio draft",
    });
    revalidateAll(input.applicationId ?? undefined);
    return res;
  });
}

export async function updateDocumentAction(
  id: number,
  applicationId: number | null,
  input: { title?: string; lang?: "fr" | "en"; contentJson?: string },
) {
  return wrap(() => {
    const res = updateDocument(getHub(), id, input);
    revalidateAll(applicationId ?? undefined);
    return res;
  });
}

export async function duplicateDocumentAction(
  id: number,
  applicationId: number | null,
) {
  return wrap(() => {
    const res = duplicateDocumentAsNewVersion(getHub(), id);
    revalidateAll(applicationId ?? undefined);
    return res;
  });
}

export async function softDeleteDocumentAction(
  id: number,
  applicationId: number | null,
) {
  return wrap(() => {
    const res = softDeleteDocument(getHub(), id);
    revalidateAll(applicationId ?? undefined);
    return res;
  });
}

export async function restoreDocumentAction(
  id: number,
  applicationId: number | null,
) {
  return wrap(() => {
    const res = restoreDocument(getHub(), id);
    revalidateAll(applicationId ?? undefined);
    return res;
  });
}

export async function markAsAppliedAction(input: {
  applicationId: number;
  sentDate?: string;
  channel?: string;
  documentIds: number[];
  note?: string;
}) {
  return wrapAsync(async () => {
    const ctx = getHub();
    const detail = getApplicationDetail(ctx, input.applicationId);
    if (!detail)
      throw new Error(`Application #${input.applicationId} not found`);

    const artifacts = [];
    for (const docId of input.documentIds) {
      const doc = detail.documents.find((d) => d.id === docId);
      if (!doc) continue;
      const rendered = await renderHubDocumentPdf({
        kind: doc.kind,
        lang: doc.lang,
        title: doc.title,
        contentJson: doc.contentJson,
        frozenProfileJson: doc.frozenProfileJson,
        sentAt: input.sentDate ?? todayBrussels(),
      });
      artifacts.push({
        documentId: doc.id,
        pdfBuffer: rendered.pdf,
        filename: rendered.filename,
        frozenProfileJson: rendered.frozenProfileJson,
      });
    }

    const updated = markApplicationAsApplied(
      ctx,
      {
        applicationId: input.applicationId,
        sentDate: input.sentDate ?? todayBrussels(),
        channel: input.channel,
        documentIds: input.documentIds,
        note: input.note,
      },
      artifacts,
    );
    revalidateAll(input.applicationId);
    return updated;
  });
}

// ── Companies & Contacts ─────────────────────────────────────────────────────

export async function createCompanyAction(input: {
  name: string;
  aliases?: string[];
  website?: string;
  notes?: string;
}) {
  return wrap(() => {
    const res = createCompany(getHub(), input);
    revalidateAll();
    return res;
  });
}

export async function updateCompanyAction(
  id: number,
  input: {
    name?: string;
    aliases?: string[];
    website?: string;
    notes?: string;
  },
) {
  return wrap(() => {
    const res = updateCompany(getHub(), id, input);
    revalidateAll();
    return res;
  });
}

export async function softDeleteCompanyAction(id: number) {
  return wrap(() => {
    const res = softDeleteCompany(getHub(), id);
    revalidateAll();
    return res;
  });
}

export async function restoreCompanyAction(id: number) {
  return wrap(() => {
    const res = restoreCompany(getHub(), id);
    revalidateAll();
    return res;
  });
}

export async function createContactAction(input: {
  companyId?: number | null;
  name: string;
  role?: string;
  email?: string;
  phone?: string;
  notes?: string;
}) {
  return wrap(() => {
    const res = createContact(getHub(), input);
    revalidateAll();
    return res;
  });
}

export async function updateContactAction(
  id: number,
  input: Record<string, unknown>,
) {
  return wrap(() => {
    const res = updateContact(getHub(), id, input);
    revalidateAll();
    return res;
  });
}

export async function softDeleteContactAction(id: number) {
  return wrap(() => {
    const res = softDeleteContact(getHub(), id);
    revalidateAll();
    return res;
  });
}

export async function restoreContactAction(id: number) {
  return wrap(() => {
    const res = restoreContact(getHub(), id);
    revalidateAll();
    return res;
  });
}

// ── Activities & Evidence ────────────────────────────────────────────────────

export async function createActivityAction(input: {
  date: string;
  kind: string;
  organisation: string;
  title: string;
  detail?: string;
  outcome?: string;
  verify?: string;
}) {
  return wrap(() => {
    const res = createActivity(getHub(), input);
    revalidateAll();
    return res;
  });
}

export async function updateActivityAction(
  id: number,
  input: Record<string, unknown>,
) {
  return wrap(() => {
    const res = updateActivity(getHub(), id, input);
    revalidateAll();
    return res;
  });
}

export async function softDeleteActivityAction(id: number) {
  return wrap(() => {
    const res = softDeleteActivity(getHub(), id);
    revalidateAll();
    return res;
  });
}

export async function restoreActivityAction(id: number) {
  return wrap(() => {
    const res = restoreActivity(getHub(), id);
    revalidateAll();
    return res;
  });
}

export async function convertActivityAction(activityId: number) {
  return wrap(() => {
    const app = convertActivityToApplication(getHub(), activityId);
    revalidateAll(app.id);
    return app;
  });
}

export async function softDeleteEvidenceAction(
  id: number,
  applicationId?: number,
) {
  return wrap(() => {
    const res = softDeleteEvidence(getHub(), id);
    revalidateAll(applicationId);
    return res;
  });
}

export async function restoreEvidenceAction(
  id: number,
  applicationId?: number,
) {
  return wrap(() => {
    const res = restoreEvidence(getHub(), id);
    revalidateAll(applicationId);
    return res;
  });
}

// ── Settings & Backups ───────────────────────────────────────────────────────

export async function updateSettingsAction(input: {
  ownerName?: string;
  ownerIntro?: string;
  ownerSince?: string | null;
  staleAfterDays?: number;
  defaultLanguage?: HubLanguage;
  backupMirrorDir?: string | null;
}) {
  return wrap(() => {
    const res = updateSettings(getHub(), input);
    revalidateAll();
    return res;
  });
}

export async function switchLanguageAction(lang: HubLanguage) {
  return wrap(() => {
    const res = updateSettings(getHub(), { defaultLanguage: lang });
    revalidateAll();
    return res;
  });
}

export async function runDailyBackupAction() {
  return wrap(() => {
    const res = createDailySnapshot(getHub(), { force: true });
    revalidatePath("/settings");
    return res;
  });
}

export async function runWeeklyBackupAction() {
  return wrap(() => {
    const res = createWeeklyFullZipBackup(getHub(), { force: true });
    revalidatePath("/settings");
    return res;
  });
}
