import { loadCvVariants, loadProfile } from "@portfolio/content/master";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CvEditor } from "@/editor/cv-editor";
import { LetterEditor } from "@/editor/letter-editor";
import { parseCvContent, parseLetterContent } from "@/lib/document-types";
import { getHub } from "@/lib/hub";
import {
  getApplication,
  getDocument,
  listDocuments,
  listSnippets,
  privateDetails,
} from "@/server";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const doc = getDocument(getHub(), Number((await params).id));
  return { title: doc?.title ?? "Document" };
}

export default async function DocumentPage({ params }: Props) {
  const ctx = getHub();
  const doc = getDocument(ctx, Number((await params).id));
  if (!doc) notFound();
  const app = doc.applicationId ? getApplication(ctx, doc.applicationId) : null;
  const master = loadProfile();
  const variants = loadCvVariants(master);
  const details = privateDetails();

  if (doc.kind === "cv") {
    const content = parseCvContent(doc.content);
    const base = variants.find((v) => v.id === content.baseVariant);
    return (
      <CvEditor
        key={doc.id}
        mode="document"
        docId={doc.id}
        applicationId={doc.applicationId}
        company={app?.company ?? null}
        title={doc.title}
        lang={doc.lang}
        spec={content.spec}
        baseVariant={content.baseVariant}
        base={base ? { name: base.name, spec: base } : null}
        lockedAt={doc.lockedAt}
        master={master}
        details={details}
      />
    );
  }

  const otherLetters = listDocuments(ctx)
    .filter((d) => d.kind === "letter" && d.id !== doc.id)
    .map((d) => {
      const full = getDocument(ctx, d.id);
      return {
        id: d.id,
        title: d.title,
        company: d.company,
        paragraphs: full ? parseLetterContent(full.content).paragraphs : [],
      };
    })
    .filter((l) => l.paragraphs.some((p) => p.trim()));

  return (
    <LetterEditor
      key={doc.id}
      docId={doc.id}
      applicationId={doc.applicationId}
      company={app?.company ?? null}
      title={doc.title}
      lang={doc.lang}
      content={parseLetterContent(doc.content)}
      lockedAt={doc.lockedAt}
      master={master}
      variants={variants}
      details={details}
      snippets={listSnippets(ctx)}
      otherLetters={otherLetters}
    />
  );
}
