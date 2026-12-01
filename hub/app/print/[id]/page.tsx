import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CvPaper, LetterPaper } from "~/components/paper";
import { resolveCv } from "~/lib/cv";
import { profileFor } from "~/lib/docs";
import { resolveLetter } from "~/lib/letter";
import { readProfile } from "~/lib/profile";
import { readStore } from "~/lib/store";
import type { Lang } from "~/lib/types";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ lang?: string; public?: string }>;
};

async function load({ params, searchParams }: Props) {
  const { id } = await params;
  const query = await searchParams;
  const store = readStore();
  const doc = store.documents.find((d) => d.id === id);
  if (!doc) notFound();
  const lang: Lang =
    query.lang === "en" || query.lang === "fr" ? query.lang : doc.lang;
  const profile = profileFor(doc, readProfile());
  const phone = query.public ? "" : store.settings.phone;
  return { doc, lang, profile, phone };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { doc, profile, lang } = await load(props);
  const what =
    doc.kind === "cv"
      ? "CV"
      : lang === "fr"
        ? "Lettre de motivation"
        : "Cover letter";
  return { title: { absolute: `${profile.name} – ${what}` } };
}

/** A bare document, printed to PDF by Chrome (see lib/pdf.ts). */
export default async function PrintPage(props: Props) {
  const { doc, lang, profile, phone } = await load(props);
  return doc.kind === "cv" ? (
    <CvPaper view={resolveCv(doc, profile, lang, phone)} />
  ) : (
    <LetterPaper view={resolveLetter({ ...doc, lang }, profile, phone)} />
  );
}
