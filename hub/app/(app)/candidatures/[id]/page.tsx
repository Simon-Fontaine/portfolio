import { notFound } from "next/navigation";
import { DocThumb } from "~/components/thumb";
import { daysWithoutAnswer, shownStatus } from "~/lib/insights";
import { readProfile } from "~/lib/profile";
import { readStore } from "~/lib/store";
import {
  ApplicationView,
  type Attachment,
  type DocCard,
} from "./application-view";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props) {
  const { id } = await params;
  const application = readStore().applications.find((a) => a.id === id);
  return { title: application?.company ?? "Candidature" };
}

export default async function ApplicationPage({ params }: Props) {
  const { id } = await params;
  const store = readStore();
  const application = store.applications.find((a) => a.id === id);
  if (!application) notFound();
  const profile = readProfile();
  const phone = store.settings.phone;

  const docs: DocCard[] = store.documents
    .filter((d) => d.applicationId === id)
    .sort((a, b) =>
      a.kind === b.kind
        ? a.createdAt.localeCompare(b.createdAt)
        : a.kind === "cv"
          ? -1
          : 1,
    )
    .map((d) => ({
      id: d.id,
      kind: d.kind,
      title: d.title,
      lang: d.lang,
      sentAt: d.sentAt,
      updatedAt: d.updatedAt,
      thumb: <DocThumb doc={d} profile={profile} phone={phone} width={72} />,
      pdf: (() => {
        const file = store.files.find(
          (f) => f.documentId === d.id && f.applicationId === id && f.sha,
        );
        return file ? { id: file.id, name: file.name } : null;
      })(),
    }));

  const files = store.files.filter((f) => f.applicationId === id);
  const waitingByLabel: Record<string, number> = {};
  for (const f of store.files)
    if (!f.sha && f.role !== "library")
      waitingByLabel[f.label] = (waitingByLabel[f.label] ?? 0) + 1;

  // Attachments already used elsewhere (the internship evaluation…), once each.
  const library = new Map<string, Attachment>();
  for (const f of store.files)
    if (
      f.sha &&
      !f.documentId &&
      (f.role === "library" || f.role === "sent") &&
      !/^(CV|Lettre)/.test(f.label)
    )
      library.set(f.sha, {
        label: f.label,
        sha: f.sha,
        name: f.name,
        size: f.size,
        mime: f.mime,
      });

  const cvTemplates = store.documents
    .filter((d) => d.kind === "cv" && !d.applicationId)
    .map((d) => ({
      id: d.id,
      title: d.title,
      lang: d.lang,
      isPublic: d.kind === "cv" && d.isPublic,
    }));
  const letters = store.documents
    .filter((d) => d.kind === "letter" && d.applicationId !== id)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map((d) => ({ id: d.id, title: d.title, lang: d.lang }));

  return (
    <ApplicationView
      application={application}
      shown={{
        status: shownStatus(application, store.settings),
        days: daysWithoutAnswer(application),
        limit: store.settings.noResponseDays,
      }}
      docs={docs}
      files={files}
      waitingByLabel={waitingByLabel}
      library={[...library.values()]}
      cvTemplates={cvTemplates}
      letters={letters}
    />
  );
}
