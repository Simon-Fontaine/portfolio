/** Creating, printing and freezing documents (server side). */
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Profile } from "@/content/types";
import { PUBLISHED_CV_NAME } from "@/lib/cv";
import { defaultSections } from "./cv";
import { today } from "./dates";
import { readBlob, saveBlob } from "./files";
import { docTitle, letterFromApplication, pdfName } from "./letter";
import { publicCvDir } from "./paths";
import { contentHash, printPdf } from "./pdf";
import { readProfile } from "./profile";
import { mutate, newId, now, readStore } from "./store";
import type {
  Application,
  CvDoc,
  Doc,
  FileRecord,
  Lang,
  LetterDoc,
  Store,
} from "./types";

export function profileFor(doc: Doc, current: Profile) {
  return doc.frozenProfile ?? current;
}

export function newCv({
  from,
  application,
  lang,
  title,
}: {
  from?: CvDoc | null;
  application?: Application | null;
  lang?: Lang;
  title?: string;
}): CvDoc {
  const stamp = now();
  return {
    id: newId(),
    kind: "cv",
    title: title || docTitle("cv", application ?? null),
    lang: lang ?? application?.lang ?? from?.lang ?? "fr",
    applicationId: application?.id ?? null,
    showPhone: true,
    sentAt: "",
    frozenProfile: null,
    lastExport: null,
    isPublic: false,
    sections: from ? structuredClone(from.sections) : defaultSections(),
    text: from ? structuredClone(from.text) : {},
    createdAt: stamp,
    updatedAt: stamp,
  };
}

export function newLetter(
  profile: Profile,
  {
    from,
    application,
    lang,
  }: { from?: LetterDoc | null; application?: Application | null; lang?: Lang },
): LetterDoc {
  const language = lang ?? application?.lang ?? from?.lang ?? "fr";
  const prefill = letterFromApplication(application ?? null, language);
  const stamp = now();
  const sameLang = from && from.lang === language;
  return {
    id: newId(),
    kind: "letter",
    title: docTitle("letter", application ?? null),
    lang: language,
    applicationId: application?.id ?? null,
    showPhone: true,
    sentAt: "",
    frozenProfile: null,
    lastExport: null,
    headline: from ? { ...from.headline } : {},
    recipient: application ? prefill.recipient : (from?.recipient ?? ""),
    place: profile.location.city,
    date: today(),
    subject: application || !from ? prefill.subject : from.subject,
    greeting: application || !sameLang ? prefill.greeting : from.greeting,
    paragraphs: from
      ? from.paragraphs.map((p) => ({ id: newId(), text: p.text }))
      : [{ id: newId(), text: "" }],
    closing: sameLang
      ? from.closing
      : language === "fr"
        ? "Bien à vous,"
        : "Kind regards,",
    signature: profile.name,
    createdAt: stamp,
    updatedAt: stamp,
  };
}

export function printUrl(
  origin: string,
  doc: Doc,
  lang: Lang,
  isPublic = false,
) {
  const query = new URLSearchParams({ lang });
  if (isPublic) query.set("public", "1");
  return `${origin}/print/${doc.id}?${query}`;
}

/**
 * The PDF of a document. A PDF downloaded earlier is reused when nothing has
 * changed since, so what is kept is exactly what was sent.
 */
export async function documentPdf(
  origin: string,
  doc: Doc,
  lang: Lang = doc.lang,
): Promise<{ pdf: Buffer; sha: string; hash: string; reused: boolean }> {
  const store = readStore();
  const profile = profileFor(doc, readProfile());
  const phone = store.settings.phone;
  const hash = contentHash(doc, profile, phone, lang);
  if (doc.lastExport?.hash === hash) {
    try {
      const pdf = readBlob({ sha: doc.lastExport.sha, name: "export.pdf" });
      return { pdf, sha: doc.lastExport.sha, hash, reused: true };
    } catch {
      // the cached file is gone: print again
    }
  }
  const pdf = await printPdf(printUrl(origin, doc, lang), { lang });
  const { sha } = saveBlob(pdf, "export.pdf");
  return { pdf, sha, hash, reused: false };
}

/** Freeze a document as sent and record its PDF with the application. */
export async function freezeDocument(
  origin: string,
  docId: string,
  application: Application,
  date: string,
): Promise<FileRecord> {
  const store = readStore();
  const doc = store.documents.find((d) => d.id === docId);
  if (!doc) throw new Error("Document introuvable.");
  const profile = readProfile();
  const { pdf, sha } = await documentPdf(origin, doc);
  const name = pdfName(doc, profile, application);
  return mutate((s) => {
    const target = s.documents.find((d) => d.id === docId);
    if (target) {
      target.sentAt = date;
      target.frozenProfile = target.frozenProfile ?? profile;
      target.applicationId = application.id;
      target.updatedAt = now();
    }
    const record: FileRecord = {
      id: newId(),
      applicationId: application.id,
      activityId: null,
      documentId: docId,
      role: "sent",
      label:
        doc.kind === "cv"
          ? `CV (${doc.lang.toUpperCase()})`
          : "Lettre de motivation",
      name,
      sha,
      size: pdf.length,
      mime: "application/pdf",
      provenance: "original",
      note: "",
      date,
      createdAt: now(),
    };
    s.files.push(record);
    return record;
  });
}

// ── Public CVs (the portfolio) ───────────────────────────────────────────────

export function publicCvHash(profile: Profile, doc: CvDoc | undefined) {
  return createHash("sha256")
    .update(
      JSON.stringify({ profile, sections: doc?.sections, text: doc?.text }),
    )
    .digest("hex");
}

export function publicCvState(store: Store, profile: Profile) {
  const doc = store.documents.find(
    (d): d is CvDoc => d.kind === "cv" && d.isPublic,
  );
  return {
    doc,
    upToDate:
      Boolean(doc) &&
      store.settings.publicCvHash === publicCvHash(profile, doc),
  };
}

/** Print the public CV in both languages into public/cv (never the phone). */
export async function writePublicCvs(origin: string) {
  const store = readStore();
  const profile = readProfile();
  const { doc } = publicCvState(store, profile);
  if (!doc) throw new Error("Aucun CV n'est choisi pour le portfolio.");
  mkdirSync(publicCvDir, { recursive: true });
  for (const lang of ["fr", "en"] as const) {
    const pdf = await printPdf(printUrl(origin, doc, lang, true), { lang });
    writeFileSync(
      path.join(publicCvDir, `${PUBLISHED_CV_NAME}_${lang.toUpperCase()}.pdf`),
      pdf,
    );
  }
  const hash = publicCvHash(profile, doc);
  await mutate((s) => {
    s.settings.publicCvHash = hash;
  });
}
