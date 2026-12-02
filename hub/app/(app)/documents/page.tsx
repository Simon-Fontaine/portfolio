import Link from "next/link";
import { Icon } from "~/components/icons";
import { Page } from "~/components/shell";
import { DocThumb } from "~/components/thumb";
import { Badge, Empty, PageHeader } from "~/components/ui";
import { compact, relative, sortKey } from "~/lib/dates";
import { publicCvState } from "~/lib/docs";
import { readProfile } from "~/lib/profile";
import { readStore } from "~/lib/store";
import {
  DocumentsActions,
  LibrarySection,
  PublicCvStatus,
} from "./documents-actions";

export const metadata = { title: "Documents" };

export default function DocumentsPage() {
  const store = readStore();
  const profile = readProfile();
  const phone = store.settings.phone;
  const templates = store.documents
    .filter((d) => !d.applicationId)
    .sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === "cv" ? -1 : 1;
      if (a.kind === "cv" && b.kind === "cv" && a.isPublic !== b.isPublic)
        return a.isPublic ? -1 : 1;
      return b.updatedAt.localeCompare(a.updatedAt);
    });
  const byApplication = store.applications
    .map((application) => ({
      application,
      docs: store.documents
        .filter((d) => d.applicationId === application.id)
        .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "cv" ? -1 : 1)),
      sentCv: store.files.find(
        (f) =>
          f.applicationId === application.id &&
          f.role === "sent" &&
          f.label.startsWith("CV") &&
          !f.documentId,
      ),
    }))
    .filter((row) => row.docs.length > 0 || row.sentCv)
    .sort((a, b) => {
      const draftA = a.docs.some((d) => !d.sentAt);
      const draftB = b.docs.some((d) => !d.sentAt);
      if (draftA !== draftB) return draftA ? -1 : 1;
      return sortKey(b.application.appliedOn).localeCompare(
        sortKey(a.application.appliedOn),
      );
    });
  const library = store.files.filter((f) => f.role === "library");
  const { doc: publicCv, upToDate } = publicCvState(store, profile);

  return (
    <Page wide>
      <PageHeader
        title="Documents"
        description="Vos CV et lettres. Un modèle sert de point de départ ; chaque candidature reçoit sa propre copie, figée à l'envoi."
        actions={
          <DocumentsActions
            cvTemplates={templates
              .filter((d) => d.kind === "cv")
              .map((d) => ({ id: d.id, title: d.title }))}
            letters={store.documents
              .filter((d) => d.kind === "letter")
              .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
              .map((d) => ({ id: d.id, title: d.title }))}
          />
        }
      />

      <section className="mb-12">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-md font-semibold">Modèles</h2>
          {publicCv && <PublicCvStatus upToDate={upToDate} />}
        </div>
        {templates.length === 0 && (
          <Empty icon="documents" title="Pas encore de modèle">
            Créez un premier CV à partir de votre profil avec « Nouveau CV » :
            il servira de point de départ pour chaque candidature, et peut
            devenir le CV du portfolio.
          </Empty>
        )}
        <div className="grid grid-cols-[repeat(auto-fill,minmax(11.5rem,1fr))] gap-5">
          {templates.map((doc) => (
            <Link
              key={doc.id}
              href={`/editeur/${doc.id}`}
              className="group flex flex-col gap-2.5"
            >
              <div className="rounded-md transition-transform duration-200 group-hover:-translate-y-0.5">
                <DocThumb
                  doc={doc}
                  profile={profile}
                  phone={phone}
                  width={184}
                />
              </div>
              <div className="min-w-0 px-0.5">
                <div className="flex items-center gap-1.5">
                  <span className="truncate font-medium group-hover:text-accent">
                    {doc.title}
                  </span>
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-sm text-ink-3">
                  {doc.kind === "cv" && doc.isPublic && (
                    <Badge tone="accent">Portfolio</Badge>
                  )}
                  {doc.sentAt && (
                    <Badge tone="grey">Envoyée {compact(doc.sentAt)}</Badge>
                  )}
                  <span>
                    {doc.kind === "cv" ? "CV" : "Lettre"} ·{" "}
                    {doc.lang.toUpperCase()}
                  </span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section className="mb-12">
        <h2 className="mb-3 text-md font-semibold">Par candidature</h2>
        {byApplication.length === 0 ? (
          <p className="text-ink-3">
            Les CV et lettres créés depuis une candidature apparaîtront ici.
          </p>
        ) : (
          <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface shadow-sm">
            {byApplication.map(({ application, docs, sentCv }) => (
              <li
                key={application.id}
                className="flex items-center gap-4 px-4 py-3"
              >
                <Link
                  href={`/candidatures/${application.id}`}
                  className="min-w-0 flex-1"
                >
                  <div className="truncate font-medium hover:text-accent">
                    {application.company}
                  </div>
                  <div className="truncate text-sm text-ink-2">
                    {application.position}
                  </div>
                </Link>
                <div className="flex shrink-0 flex-wrap justify-end gap-2">
                  {sentCv && (
                    <a
                      href={`/api/files/${sentCv.id}`}
                      target="_blank"
                      rel="noreferrer"
                      className="flex h-7 items-center gap-1.5 rounded-md border border-line px-2.5 text-sm text-ink-2 transition-colors hover:border-line-strong hover:text-ink"
                      title={
                        sentCv.provenance === "reconstructed"
                          ? "PDF reconstitué"
                          : sentCv.name
                      }
                    >
                      <Icon name="clip" size={13} />
                      {sentCv.label}
                    </a>
                  )}
                  {docs.map((doc) => (
                    <Link
                      key={doc.id}
                      href={`/editeur/${doc.id}`}
                      className="flex h-7 items-center gap-1.5 rounded-md border border-line px-2.5 text-sm transition-colors hover:border-line-strong hover:bg-bg"
                    >
                      <Icon
                        name={doc.sentAt ? "lock" : "pen"}
                        size={13}
                        className="text-ink-3"
                      />
                      {doc.kind === "cv" ? "CV" : "Lettre"}
                      <span className="text-ink-3">
                        {doc.lang.toUpperCase()}
                      </span>
                    </Link>
                  ))}
                </div>
                <div className="w-28 shrink-0 text-right text-sm text-ink-3">
                  {application.appliedOn
                    ? `envoyée le ${compact(application.appliedOn)}`
                    : `modifiée ${relative((docs[0]?.updatedAt ?? application.updatedAt).slice(0, 10))}`}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <LibrarySection files={library} />
    </Page>
  );
}
