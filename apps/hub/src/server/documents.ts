/**
 * CVs and cover letters made in the hub. A document is editable until the
 * application is marked as sent; then its exact PDF is frozen in `files`
 * (provenance `original`, made by the hub) and the document is locked.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { type CvSpec, cloneCvSpec } from "@portfolio/content";
import { loadCvVariants, loadProfile } from "@portfolio/content/master";
import { and, desc, eq, isNull } from "drizzle-orm";
import {
  renderCvFromProfile,
  renderLetter,
  resolveCvForLocale,
} from "../documents";
import type { Letter, LocalizedProfile } from "../documents/engine/types";
import {
  type CvDocumentContent,
  type LetterContent,
  parseCvContent,
  parseLetterContent,
} from "../lib/document-types";
import { REPO_ROOT } from "../paths";
import { formatDate, nowIso, todayBrussels } from "./dates";
import type { HubContext } from "./db";
import { addFile } from "./files";
import {
  applications,
  type DocumentRow,
  documents,
  files,
  type Language,
  snippets,
} from "./schema";
import {
  documentPatch,
  snippetInput,
  validateDocumentContent,
} from "./validation";

/** The phone number lives only in `.env.local` (never in the repository). */
export function privateDetails() {
  const envFile = path.join(REPO_ROOT, ".env.local");
  if (!process.env.CV_PHONE && existsSync(envFile)) {
    try {
      process.loadEnvFile(envFile);
    } catch {
      // unreadable: no phone
    }
  }
  return { phone: process.env.CV_PHONE?.trim() || undefined };
}

const fileStem = () => loadProfile().name.replace(/\s+/g, "_");

/** "Société générale" → "Societe_generale" (safe in a file name). */
export function fileWord(text: string) {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
}

export function listDocuments(ctx: HubContext) {
  return ctx.db
    .select({
      id: documents.id,
      applicationId: documents.applicationId,
      kind: documents.kind,
      title: documents.title,
      lang: documents.lang,
      lockedAt: documents.lockedAt,
      updatedAt: documents.updatedAt,
      company: applications.company,
      position: applications.position,
    })
    .from(documents)
    .leftJoin(applications, eq(applications.id, documents.applicationId))
    .where(isNull(documents.deletedAt))
    .orderBy(desc(documents.updatedAt))
    .all();
}

export function getDocument(ctx: HubContext, id: number) {
  const row = ctx.db.select().from(documents).where(eq(documents.id, id)).get();
  return row && !row.deletedAt ? row : null;
}

function insertDocument(
  ctx: HubContext,
  values: {
    applicationId: number | null;
    kind: "cv" | "letter";
    title: string;
    lang: Language;
    content: CvDocumentContent | LetterContent;
  },
) {
  const now = nowIso();
  return ctx.db
    .insert(documents)
    .values({
      ...values,
      content: JSON.stringify(values.content),
      createdAt: now,
      updatedAt: now,
    })
    .returning({ id: documents.id })
    .get();
}

export function createCv(
  ctx: HubContext,
  {
    applicationId,
    variantId,
    lang,
  }: { applicationId: number | null; variantId: string; lang: Language },
) {
  const variant = loadCvVariants().find((v) => v.id === variantId);
  if (!variant) throw new Error(`Variante de CV inconnue : ${variantId}`);
  const { id, name, fileName, publish, ...spec } = cloneCvSpec(variant);
  void [id, name, publish];
  return insertDocument(ctx, {
    applicationId,
    kind: "cv",
    title: `${fileName}_${lang.toUpperCase()}`,
    lang,
    content: { baseVariant: variantId, spec: spec as CvSpec },
  });
}

const LETTER_DEFAULTS = {
  fr: {
    subject: (role?: string | null) =>
      role ? `Candidature au poste de ${role}` : "Candidature spontanée",
    greeting: (contact?: string | null) => {
      const m = contact?.match(/^(Madame|Monsieur|Mme|M\.)\s+(.+)$/i);
      if (!m) return "Madame, Monsieur,";
      const title = /^(madame|mme)$/i.test(m[1]) ? "Madame" : "Monsieur";
      return `${title} ${m[2].replace(/\s*\(.*\)$/, "")},`;
    },
    closing: "Bien à vous,",
  },
  en: {
    subject: (role?: string | null) =>
      role ? `Application for the ${role} position` : "Open application",
    greeting: () => "Dear Sir or Madam,",
    closing: "Kind regards,",
  },
} as const;

/** Recipient fields of a letter, filled from the application. */
function recipientFrom(app: typeof applications.$inferSelect | undefined) {
  if (!app) return { address: [] as string[] };
  const contact = app.contact?.replace(/\s*\(.*\)$/, "") || undefined;
  return {
    company: app.company,
    contact,
    address: app.location ? [app.location] : [],
    role: app.position || undefined,
  };
}

export function createLetter(
  ctx: HubContext,
  {
    applicationId,
    fromDocumentId,
  }: { applicationId: number | null; fromDocumentId?: number },
) {
  const app = applicationId
    ? ctx.db
        .select()
        .from(applications)
        .where(eq(applications.id, applicationId))
        .get()
    : undefined;
  const source = fromDocumentId ? getDocument(ctx, fromDocumentId) : null;
  if (fromDocumentId && source?.kind !== "letter")
    throw new Error("Lettre source introuvable.");
  const lang: Language = source?.lang ?? app?.language ?? "fr";
  const defaults = LETTER_DEFAULTS[lang];
  const recipient = recipientFrom(app);
  const base = source ? parseLetterContent(source.content) : null;
  const content: LetterContent = {
    cv: base?.cv,
    ...recipient,
    date: todayBrussels(),
    subject: defaults.subject(recipient.role),
    greeting: defaults.greeting(recipient.contact),
    paragraphs: base?.paragraphs ?? [""],
    closing: base?.closing ?? defaults.closing,
  };
  return insertDocument(ctx, {
    applicationId,
    kind: "letter",
    title: `${fileStem()}_LM${app ? `_${fileWord(app.company)}` : ""}`,
    lang,
    content,
  });
}

function assertEditable(doc: DocumentRow | null): DocumentRow {
  if (!doc) throw new Error("Document introuvable.");
  if (doc.lockedAt)
    throw new Error(
      "Ce document a été envoyé : il ne peut plus changer. Dupliquez-le pour en faire une nouvelle version.",
    );
  return doc;
}

export function updateDocument(ctx: HubContext, id: number, patch: unknown) {
  const doc = assertEditable(getDocument(ctx, id));
  const data = documentPatch.parse(patch);
  const content =
    data.content === undefined
      ? undefined
      : JSON.stringify(validateDocumentContent(doc.kind, data.content));
  const updatedAt = nowIso();
  ctx.db
    .update(documents)
    .set({
      ...(data.title ? { title: data.title } : {}),
      ...(data.lang ? { lang: data.lang } : {}),
      ...(content ? { content } : {}),
      updatedAt,
    })
    .where(eq(documents.id, id))
    .run();
  return { updatedAt };
}

/** A new editable copy (for this or another application). */
export function duplicateDocument(
  ctx: HubContext,
  id: number,
  applicationId?: number | null,
) {
  const doc = getDocument(ctx, id);
  if (!doc) throw new Error("Document introuvable.");
  return insertDocument(ctx, {
    applicationId:
      applicationId === undefined ? doc.applicationId : applicationId,
    kind: doc.kind,
    title: doc.title,
    lang: doc.lang,
    content: JSON.parse(doc.content),
  });
}

export function setDocumentDeleted(
  ctx: HubContext,
  id: number,
  deleted: boolean,
) {
  if (deleted) assertEditable(getDocument(ctx, id));
  ctx.db
    .update(documents)
    .set({ deletedAt: deleted ? nowIso() : null })
    .where(eq(documents.id, id))
    .run();
}

// ── Rendering ────────────────────────────────────────────────────────────

/** PDF dates come from the document, so the same content gives the same bytes. */
const pdfDate = (doc: DocumentRow) =>
  new Date(Math.floor(Date.parse(doc.updatedAt) / 1000) * 1000);

export function letterFromDocument(doc: DocumentRow): Letter {
  const c = parseLetterContent(doc.content);
  return {
    name: doc.title,
    lang: doc.lang,
    cv: c.cv || undefined,
    company: c.company || undefined,
    contact: c.contact || undefined,
    address: c.address.filter((l) => l.trim()),
    role: c.role || undefined,
    date: c.date,
    place: c.place || undefined,
    subject: c.subject || undefined,
    greeting: c.greeting || undefined,
    closing: c.closing || undefined,
    paragraphs: c.paragraphs.filter((p) => p.trim()),
  };
}

export function resolveCvDocument(doc: DocumentRow): {
  profile: LocalizedProfile;
  sections: CvSpec["sections"][number]["id"][];
} {
  const { spec } = parseCvContent(doc.content);
  if (doc.frozenProfile)
    return {
      profile: JSON.parse(doc.frozenProfile) as LocalizedProfile,
      sections: spec.sections.map((s) => s.id),
    };
  return resolveCvForLocale(spec, doc.lang);
}

export async function renderDocumentPdf(doc: DocumentRow) {
  const details = privateDetails();
  if (doc.kind === "cv") {
    const { profile, sections } = resolveCvDocument(doc);
    const pdf = await renderCvFromProfile(profile, doc.lang, details, {
      sections,
      sourceDate: pdfDate(doc),
    });
    return { pdf, frozenProfile: JSON.stringify(profile) };
  }
  const pdf = await renderLetter(letterFromDocument(doc), details);
  return { pdf, frozenProfile: null };
}

/** The bytes to download: the frozen original when sent, else a fresh render. */
export async function documentPdf(ctx: HubContext, doc: DocumentRow) {
  if (doc.lockedAt) {
    const frozen = ctx.db
      .select()
      .from(files)
      .where(
        and(
          eq(files.documentId, doc.id),
          eq(files.role, "sent"),
          isNull(files.deletedAt),
        ),
      )
      .orderBy(desc(files.id))
      .get();
    if (frozen?.data) return frozen.data;
  }
  return (await renderDocumentPdf(doc)).pdf;
}

/**
 * Mark an application as sent on `date` with these documents: their PDFs
 * are rendered once, stored as the exact files sent, and locked.
 */
export async function markAsSent(
  ctx: HubContext,
  applicationId: number,
  { date, documentIds }: { date: string; documentIds: number[] },
) {
  const app = ctx.db
    .select()
    .from(applications)
    .where(eq(applications.id, applicationId))
    .get();
  if (!app || app.deletedAt) throw new Error("Candidature introuvable.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Date invalide.");
  const docs = documentIds.map((id) => {
    const doc = assertEditable(getDocument(ctx, id));
    if (doc.applicationId !== applicationId)
      throw new Error("Ce document appartient à une autre candidature.");
    return doc;
  });
  const rendered: {
    doc: DocumentRow;
    pdf: Buffer;
    frozenProfile: string | null;
  }[] = [];
  for (const doc of docs)
    rendered.push({ doc, ...(await renderDocumentPdf(doc)) });

  const now = nowIso();
  ctx.sqlite.transaction(() => {
    for (const { doc, pdf, frozenProfile } of rendered) {
      addFile(ctx, {
        applicationId,
        documentId: doc.id,
        role: "sent",
        kind: doc.kind,
        label: `${doc.title}.pdf`,
        filename: `${doc.title}.pdf`,
        mime: "application/pdf",
        data: pdf,
        provenance: "original",
        provenanceNote: `Généré par le hub, figé au moment de l'envoi (${formatDate(date)}).`,
        sentAt: date,
      });
      ctx.db
        .update(documents)
        .set({ lockedAt: now, frozenProfile, updatedAt: now })
        .where(eq(documents.id, doc.id))
        .run();
    }
    ctx.db
      .update(applications)
      .set({
        status: app.status === "draft" ? "sent" : app.status,
        date,
        updatedAt: now,
      })
      .where(eq(applications.id, applicationId))
      .run();
  })();
  return { frozen: rendered.length };
}

// ── Paragraph library ────────────────────────────────────────────────────

export function listSnippets(ctx: HubContext) {
  return ctx.db.select().from(snippets).orderBy(snippets.title).all();
}

export function saveSnippet(
  ctx: HubContext,
  id: number | null,
  input: unknown,
) {
  const data = snippetInput.parse(input);
  const now = nowIso();
  if (id) {
    ctx.db
      .update(snippets)
      .set({ ...data, updatedAt: now })
      .where(eq(snippets.id, id))
      .run();
    return { id };
  }
  return ctx.db
    .insert(snippets)
    .values({ ...data, createdAt: now, updatedAt: now })
    .returning({ id: snippets.id })
    .get();
}

export function deleteSnippet(ctx: HubContext, id: number) {
  ctx.db.delete(snippets).where(eq(snippets.id, id)).run();
}
