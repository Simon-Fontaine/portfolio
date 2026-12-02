"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useState, useTransition } from "react";
import { cn } from "@/lib/cn";
import { DateField } from "~/components/date-field";
import { AddFileButton, FileList, fileUrl } from "~/components/file-list";
import { Icon } from "~/components/icons";
import {
  InlineDate,
  InlineField,
  InlineSelect,
} from "~/components/inline-field";
import {
  MenuItem,
  MenuLabel,
  MenuSeparator,
  Popover,
  toast,
  toastError,
} from "~/components/overlays";
import { Page } from "~/components/shell";
import {
  Badge,
  Button,
  Card,
  dotTones,
  IconButton,
  Input,
} from "~/components/ui";
import {
  createCv,
  createLetter,
  deleteApplication,
  restoreApplication,
  setNextStep,
  setStatus,
  updateApplication,
} from "~/lib/actions";
import { addDays, compact, describe, relative, today } from "~/lib/dates";
import type {
  Application,
  FileRecord,
  Lang,
  NextStep,
  ShownStatus,
} from "~/lib/types";
import { statuses } from "~/lib/types";
import { channels, kindInfo, statusInfo } from "~/lib/vocab";
import { SendDialog } from "./send-dialog";
import { Timeline } from "./timeline";

export interface DocCard {
  id: string;
  kind: "cv" | "letter";
  title: string;
  lang: Lang;
  sentAt: string;
  updatedAt: string;
  thumb: ReactNode;
  /** The frozen PDF, once sent. */
  pdf: { id: string; name: string } | null;
}

export interface Attachment {
  label: string;
  sha: string;
  name: string;
  size: number;
  mime: string;
}

export interface Shown {
  status: ShownStatus;
  /** Days without an answer from the employer. */
  days: number;
  /** The delay after which a sent application reads "Sans réponse". */
  limit: number;
}

function StatusMenu({
  application,
  shown,
}: {
  application: Application;
  shown: Shown;
}) {
  const info = statusInfo[shown.status];
  return (
    <Popover
      button={(props) => (
        <button
          type="button"
          {...props}
          className="flex h-8 items-center gap-2 rounded-md border border-line bg-surface px-2.5 shadow-sm transition-colors hover:border-line-strong"
        >
          <span className={cn("size-2 rounded-full", dotTones[info.tone])} />
          <span className="font-medium">{info.label}</span>
          <Icon name="chevronDown" size="sm" className="text-ink-3" />
        </button>
      )}
    >
      {(close) => (
        <>
          <MenuLabel>Statut</MenuLabel>
          {shown.status === "no_response" && (
            <p className="max-w-64 px-2.5 pb-2 text-sm text-ink-2">
              Envoyée, sans réponse depuis {shown.days} jours : affichée « Sans
              réponse » automatiquement.
            </p>
          )}
          {statuses.map((status) => (
            <MenuItem
              key={status}
              hint={statusInfo[status].hint}
              onSelect={() => {
                close();
                const before = application.status;
                setStatus(application.id, status)
                  .then(() =>
                    toast(`Statut : ${statusInfo[status].label}`, {
                      action: {
                        label: "Annuler",
                        run: () => setStatus(application.id, before),
                      },
                    }),
                  )
                  .catch(toastError);
              }}
            >
              <span className="flex items-center gap-2">
                <span
                  className={cn(
                    "size-2 rounded-full",
                    dotTones[statusInfo[status].tone],
                  )}
                />
                {statusInfo[status].label}
                {status === application.status && (
                  <Icon
                    name="check"
                    size="sm"
                    className="ml-auto text-accent"
                  />
                )}
              </span>
            </MenuItem>
          ))}
        </>
      )}
    </Popover>
  );
}

function NextStepCard({ application }: { application: Application }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<NextStep>(
    application.next ?? { date: addDays(today(), 7), note: "" },
  );
  const [pending, start] = useTransition();
  const next = application.next;
  const save = () =>
    start(async () => {
      try {
        await setNextStep(application.id, draft);
        setEditing(false);
      } catch (error) {
        toastError(error);
      }
    });

  return (
    <Card
      title="Prochaine étape"
      actions={
        next && !editing ? (
          <IconButton
            icon="pen"
            label="Modifier"
            size="sm"
            onClick={() => setEditing(true)}
          />
        ) : null
      }
    >
      {editing ? (
        <div className="flex flex-col gap-2">
          <Input
            autoFocus
            value={draft.note}
            placeholder="Relancer, préparer l'entretien…"
            onChange={(e) => setDraft({ ...draft, note: e.target.value })}
            onKeyDown={(e) => e.key === "Enter" && save()}
          />
          <DateField
            value={draft.date}
            prefer="future"
            placeholder="Quand ? « lundi », « 15/12 », « janvier »"
            onChange={(date) => setDraft({ ...draft, date })}
          />
          <div className="mt-1 flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
              Annuler
            </Button>
            <Button size="sm" variant="primary" busy={pending} onClick={save}>
              Enregistrer
            </Button>
          </div>
        </div>
      ) : next ? (
        <div>
          <p className="font-medium">{next.note || "À faire"}</p>
          {next.date && (
            <p className="mt-0.5 text-sm text-ink-2">
              {/^\d{4}-\d{2}$/.test(next.date)
                ? `En ${describe(next.date)}`
                : `Le ${describe(next.date)}`}
            </p>
          )}
          <div className="mt-3 flex gap-2">
            <Button
              size="sm"
              icon="check"
              onClick={() =>
                setNextStep(application.id, null)
                  .then(() =>
                    toast("Étape faite", {
                      action: {
                        label: "Annuler",
                        run: () => setNextStep(application.id, next),
                      },
                    }),
                  )
                  .catch(toastError)
              }
            >
              Fait
            </Button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => {
            setDraft({ date: addDays(today(), 7), note: "" });
            setEditing(true);
          }}
          className="flex w-full items-center gap-2 text-left text-ink-2 hover:text-ink"
        >
          <Icon name="plus" size="sm" />
          Prévoir quelque chose
        </button>
      )}
    </Card>
  );
}

function DocumentsCard({
  application,
  docs,
  files,
  waitingByLabel,
  cvTemplates,
  letters,
}: {
  application: Application;
  docs: DocCard[];
  files: FileRecord[];
  waitingByLabel: Record<string, number>;
  cvTemplates: { id: string; title: string; lang: string; isPublic: boolean }[];
  letters: { id: string; title: string; lang: string }[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const hasCv = docs.some((d) => d.kind === "cv");
  const hasLetter = docs.some((d) => d.kind === "letter");
  // PDFs of the documents above are shown on their card, not twice.
  const sentFiles = files.filter(
    (f) => f.role === "sent" && !docs.some((d) => d.id === f.documentId),
  );
  const proofs = files.filter((f) => f.role === "evidence");
  const open = (create: () => Promise<string>) =>
    start(async () => {
      try {
        const id = await create();
        router.push(`/editeur/${id}`);
      } catch (error) {
        toastError(error);
      }
    });

  return (
    <Card
      title="Documents"
      description={
        application.appliedOn
          ? "Ce qui a été envoyé, et les preuves."
          : "Le CV et la lettre de cette candidature."
      }
      actions={
        <AddFileButton
          applicationId={application.id}
          date={application.appliedOn || today()}
        />
      }
    >
      {docs.length > 0 && (
        <ul className="mb-4 flex flex-col gap-2">
          {docs.map((doc) => (
            <li
              key={doc.id}
              className="group relative flex items-center gap-4 rounded-lg border border-line p-2.5 pr-3 transition-colors hover:border-line-strong hover:bg-bg"
            >
              {doc.thumb}
              <div className="min-w-0 flex-1">
                <Link
                  href={`/editeur/${doc.id}`}
                  className="block truncate font-medium after:absolute after:inset-0 after:content-['']"
                >
                  {doc.title}
                </Link>
                <div className="mt-0.5 flex items-center gap-2 text-sm text-ink-2">
                  {doc.sentAt ? (
                    <>
                      <Icon name="lock" size="sm" className="text-ink-3" />
                      Envoyé le {compact(doc.sentAt)}
                    </>
                  ) : (
                    <>
                      Brouillon · modifié {relative(doc.updatedAt.slice(0, 10))}
                    </>
                  )}
                  <span className="text-ink-3">· {doc.lang.toUpperCase()}</span>
                </div>
              </div>
              {doc.pdf && (
                <a
                  href={fileUrl(doc.pdf)}
                  target="_blank"
                  rel="noreferrer"
                  title={doc.pdf.name}
                  className="relative z-10 flex h-7 items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 text-sm font-medium text-ink-2 transition-colors hover:border-line-strong hover:text-ink"
                >
                  <Icon name="external" size="sm" />
                  PDF envoyé
                </a>
              )}
              <span className="flex items-center gap-1 text-sm font-medium text-ink-2 group-hover:text-accent">
                {doc.sentAt ? "Voir" : "Ouvrir"}
                <Icon name="arrowRight" size="sm" />
              </span>
            </li>
          ))}
        </ul>
      )}

      {!application.appliedOn && (!hasCv || !hasLetter) && (
        <div className="mb-4 flex flex-wrap gap-2">
          {!hasCv && (
            <Popover
              button={(props) => (
                <Button icon="plus" busy={pending} {...props}>
                  Créer le CV
                </Button>
              )}
            >
              {(close) => (
                <>
                  <MenuLabel>À partir de</MenuLabel>
                  {cvTemplates.map((t) => (
                    <MenuItem
                      key={t.id}
                      hint={t.isPublic ? "Le CV du portfolio" : undefined}
                      onSelect={() => {
                        close();
                        open(() =>
                          createCv({
                            fromId: t.id,
                            applicationId: application.id,
                            lang: application.lang,
                          }),
                        );
                      }}
                    >
                      {t.title}
                    </MenuItem>
                  ))}
                  <MenuSeparator />
                  <MenuItem
                    hint="Tout le profil, à trier"
                    onSelect={() => {
                      close();
                      open(() =>
                        createCv({
                          applicationId: application.id,
                          lang: application.lang,
                        }),
                      );
                    }}
                  >
                    Mon profil complet
                  </MenuItem>
                </>
              )}
            </Popover>
          )}
          {!hasLetter && (
            <Popover
              button={(props) => (
                <Button icon="plus" busy={pending} {...props}>
                  Écrire la lettre
                </Button>
              )}
            >
              {(close) => (
                <div className="max-h-80 overflow-y-auto">
                  <MenuItem
                    hint="Destinataire, objet et formule déjà remplis"
                    onSelect={() => {
                      close();
                      open(() =>
                        createLetter({
                          applicationId: application.id,
                          lang: application.lang,
                        }),
                      );
                    }}
                  >
                    Nouvelle lettre
                  </MenuItem>
                  {letters.length > 0 && (
                    <>
                      <MenuSeparator />
                      <MenuLabel>Repartir d'une lettre</MenuLabel>
                      {letters.map((l) => (
                        <MenuItem
                          key={l.id}
                          hint={
                            l.lang === application.lang
                              ? undefined
                              : `En ${l.lang === "fr" ? "français" : "anglais"}`
                          }
                          onSelect={() => {
                            close();
                            open(() =>
                              createLetter({
                                fromId: l.id,
                                applicationId: application.id,
                                lang: application.lang,
                              }),
                            );
                          }}
                        >
                          {l.title}
                        </MenuItem>
                      ))}
                    </>
                  )}
                </div>
              )}
            </Popover>
          )}
        </div>
      )}

      {sentFiles.length > 0 && (
        <div>
          <div className="mb-1 text-sm font-medium text-ink-3">
            Envoyé
            {application.appliedOn
              ? ` le ${compact(application.appliedOn)}`
              : ""}
          </div>
          <FileList files={sentFiles} waitingByLabel={waitingByLabel} />
        </div>
      )}
      {proofs.length > 0 && (
        <div className="mt-3">
          <div className="mb-1 text-sm font-medium text-ink-3">Preuves</div>
          <FileList files={proofs} waitingByLabel={waitingByLabel} />
        </div>
      )}
      {docs.length === 0 && sentFiles.length === 0 && application.appliedOn && (
        <p className="text-ink-3">
          Aucun fichier gardé pour cette candidature.
        </p>
      )}
    </Card>
  );
}

function DetailsCard({ application }: { application: Application }) {
  const save = (field: keyof Application) => (value: string) =>
    updateApplication(application.id, { [field]: value });
  return (
    <Card title="Détails" bodyClassName="flex flex-col gap-3 px-5 pt-3 pb-5">
      <InlineField
        label="Entreprise"
        value={application.company}
        onSave={save("company")}
      />
      <InlineField
        label="Poste"
        value={application.position}
        onSave={save("position")}
        placeholder="Intitulé exact de l'offre"
      />
      <div className="grid grid-cols-2 gap-3">
        <InlineField
          label="Lieu"
          value={application.location}
          onSave={save("location")}
          placeholder="Ville"
        />
        <InlineSelect
          label="Langue"
          value={application.lang}
          options={[
            { value: "fr", label: "Français" },
            { value: "en", label: "Anglais" },
          ]}
          onSave={(lang) => updateApplication(application.id, { lang })}
        />
      </div>
      <InlineSelect
        label="Type"
        value={application.kind}
        options={(Object.keys(kindInfo) as Application["kind"][]).map((k) => ({
          value: k,
          label: kindInfo[k].label,
        }))}
        onSave={(kind) => updateApplication(application.id, { kind })}
      />
      <InlineSelect
        label="Canal"
        value={application.channel}
        options={[
          ...(application.channel && !channels.includes(application.channel)
            ? [application.channel]
            : []),
          ...channels,
        ].map((c) => ({ value: c, label: c }))}
        onSave={(channel) => updateApplication(application.id, { channel })}
      />
      <InlineField
        label="Contact"
        value={application.contact}
        onSave={save("contact")}
        placeholder="Mme Dupont (RH)"
      />
      <InlineField
        label="Référence"
        value={application.reference}
        onSave={save("reference")}
        placeholder="Numéro de l'offre"
      />
      <InlineField
        label="Lien de l'offre"
        type="url"
        value={application.offerUrl}
        onSave={save("offerUrl")}
        placeholder="https://…"
        display={
          <span className="block truncate text-accent">
            {application.offerUrl.replace(/^https?:\/\/(www\.)?/, "")}
          </span>
        }
      />
      {application.appliedOn && (
        <InlineDate
          label="Envoyée le"
          value={application.appliedOn}
          onSave={save("appliedOn")}
        />
      )}
    </Card>
  );
}

export function ApplicationView({
  application,
  shown,
  docs,
  files,
  waitingByLabel,
  library,
  cvTemplates,
  letters,
}: {
  application: Application;
  /** The status shown (see `shownStatus`), with the days without an answer. */
  shown: Shown;
  docs: DocCard[];
  files: FileRecord[];
  waitingByLabel: Record<string, number>;
  library: Attachment[];
  cvTemplates: { id: string; title: string; lang: string; isPublic: boolean }[];
  letters: { id: string; title: string; lang: string }[];
}) {
  const router = useRouter();
  const [sending, setSending] = useState(false);
  const [composer, setComposer] = useState(false);
  const preparing = application.status === "preparing";
  const info = statusInfo[shown.status];

  const documents = (
    <DocumentsCard
      application={application}
      docs={docs}
      files={files}
      waitingByLabel={waitingByLabel}
      cvTemplates={cvTemplates}
      letters={letters}
    />
  );
  const timeline = (
    <Card
      title="Suivi"
      description="Tout ce qui s'est passé, dans l'ordre. Repris dans le relevé Forem."
    >
      <Timeline
        application={application}
        composerOpen={composer}
        setComposerOpen={setComposer}
      />
    </Card>
  );

  return (
    <Page wide>
      <Link
        href="/candidatures"
        className="mb-3 inline-flex items-center gap-1 text-sm text-ink-2 transition-colors hover:text-ink"
      >
        <Icon name="arrowLeft" size="sm" />
        Candidatures
      </Link>
      <header className="mb-8 flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-semibold tracking-tight">
            {application.company}
          </h1>
          <p className="mt-1 text-md text-ink-2">
            {[
              application.position,
              application.location,
              // "Candidature spontanée – …" already says it.
              application.position.startsWith(kindInfo[application.kind].label)
                ? ""
                : kindInfo[application.kind].label,
            ]
              .filter(Boolean)
              .join(" · ")}
            {application.offerUrl && (
              <a
                href={application.offerUrl}
                target="_blank"
                rel="noreferrer"
                className="ml-3 inline-flex items-center gap-1 text-sm text-accent hover:underline"
              >
                Voir l'annonce
                <Icon name="external" size="xs" />
              </a>
            )}
          </p>
          <div className="mt-3 max-w-2xl text-ink-2">
            <InlineField
              label=""
              multiline
              value={application.description}
              placeholder="Décrire le poste en une ou deux phrases"
              onSave={(description) =>
                updateApplication(application.id, { description })
              }
            />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <StatusMenu application={application} shown={shown} />
          {preparing ? (
            <Button
              variant="primary"
              icon="send"
              onClick={() => setSending(true)}
            >
              Marquer comme envoyée
            </Button>
          ) : (
            <Button
              variant="primary"
              icon="plus"
              onClick={() => setComposer(true)}
            >
              Ajouter au suivi
            </Button>
          )}
          <Popover
            align="end"
            button={(props) => (
              <IconButton icon="more" label="Plus d'actions" {...props} />
            )}
          >
            {(close) => (
              <>
                {application.offerUrl && (
                  <MenuItem
                    icon="external"
                    onSelect={() => {
                      close();
                      window.open(application.offerUrl, "_blank", "noreferrer");
                    }}
                  >
                    Ouvrir l'offre
                  </MenuItem>
                )}
                {!preparing && (
                  <MenuItem
                    icon="send"
                    hint="Figer d'autres documents envoyés"
                    onSelect={() => {
                      close();
                      setSending(true);
                    }}
                  >
                    Joindre des documents envoyés
                  </MenuItem>
                )}
                <MenuSeparator />
                <MenuItem
                  icon="trash"
                  danger
                  onSelect={() => {
                    close();
                    deleteApplication(application.id)
                      .then((snapshot) => {
                        router.push("/candidatures");
                        toast(`Candidature ${application.company} supprimée`, {
                          action: {
                            label: "Annuler",
                            run: () => restoreApplication(snapshot),
                          },
                        });
                      })
                      .catch(toastError);
                  }}
                >
                  Supprimer la candidature
                </MenuItem>
              </>
            )}
          </Popover>
        </div>
      </header>

      {shown.status === "no_response" ? (
        <div className="mb-6 flex items-center gap-2 rounded-lg bg-sunken px-4 py-2.5 text-ink-2">
          <Badge tone={info.tone}>{info.label}</Badge>
          Aucune réponse depuis {shown.days} jours (délai de {shown.limit}{" "}
          jours, dans Réglages). Une réponse de l'employeur la remettra en
          cours.
        </div>
      ) : info.tone === "red" || info.tone === "grey" ? (
        <div className="mb-6 flex items-center gap-2 rounded-lg bg-sunken px-4 py-2.5 text-ink-2">
          <Badge tone={info.tone}>{info.label}</Badge>
          Cette candidature est clôturée. Elle reste dans le relevé Forem.
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-6">
          {preparing ? (
            <>
              {documents}
              {timeline}
            </>
          ) : (
            <>
              {timeline}
              {documents}
            </>
          )}
        </div>
        <aside className="flex flex-col gap-6">
          <NextStepCard
            key={JSON.stringify(application.next)}
            application={application}
          />
          <DetailsCard application={application} />
          <Card title="Notes" description="Pour moi seulement, jamais imprimé.">
            <InlineField
              label=""
              multiline
              value={application.notes}
              placeholder="Ajouter une note"
              onSave={(notes) => updateApplication(application.id, { notes })}
            />
          </Card>
        </aside>
      </div>

      <SendDialog
        key={sending ? "open" : "closed"}
        open={sending}
        onClose={() => setSending(false)}
        application={application}
        docs={docs}
        library={library}
        cvTemplates={cvTemplates}
      />
    </Page>
  );
}
