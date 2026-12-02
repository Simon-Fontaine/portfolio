import { notFound } from "next/navigation";
import { publicCvState } from "~/lib/docs";
import { readProfile } from "~/lib/profile";
import { readStore } from "~/lib/store";
import { Editor, type ReusableParagraph } from "./editor";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props) {
  const { id } = await params;
  const doc = readStore().documents.find((d) => d.id === id);
  return { title: doc?.title ?? "Document" };
}

export default async function EditorPage({ params }: Props) {
  const { id } = await params;
  const store = readStore();
  const doc = store.documents.find((d) => d.id === id);
  if (!doc) notFound();
  const profile = readProfile();
  const application =
    store.applications.find((a) => a.id === doc.applicationId) ?? null;

  // Paragraphs of every other letter, newest first, without duplicates.
  const seen = new Set<string>();
  const paragraphs: ReusableParagraph[] = [];
  for (const letter of store.documents
    .filter((d) => d.kind === "letter" && d.id !== id)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)))
    if (letter.kind === "letter")
      for (const p of letter.paragraphs) {
        const text = p.text.trim();
        if (text && !seen.has(text)) {
          seen.add(text);
          paragraphs.push({ text, from: letter.title, lang: letter.lang });
        }
      }

  return (
    <Editor
      initial={doc}
      profile={profile}
      phone={store.settings.phone}
      application={application}
      applications={store.applications
        .filter(
          (a) =>
            a.status === "preparing" ||
            a.id === doc.applicationId ||
            !doc.sentAt,
        )
        .map((a) => ({ id: a.id, label: `${a.company} · ${a.position}` }))}
      paragraphs={paragraphs}
      publicCvUpToDate={
        doc.kind === "cv" && doc.isPublic
          ? publicCvState(store, profile).upToDate
          : true
      }
    />
  );
}
