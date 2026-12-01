"use client";

import { Badge, Button, cn, Dialog, useToast } from "@portfolio/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition } from "react";
import {
  addEventAction,
  attachOriginalAction,
  deleteApplicationAction,
  deleteEventAction,
  deleteFileAction,
  markAsSentAction,
  updateApplicationAction,
  updateEventAction,
  uploadFileAction,
} from "@/actions/applications";
import { createCvAction, createLetterAction } from "@/actions/documents";
import type { Result } from "@/actions/result";
import {
  EVENT_HINT,
  EVENT_LABEL,
  FILE_KIND_LABEL,
  KIND_LABEL,
  STATUS_LABEL,
} from "@/lib/labels";
import type { ApplicationDetail } from "@/server/applications";
import { formatDate, parseDateInput } from "@/server/dates";
import {
  APPLICATION_KINDS,
  APPLICATION_STATUSES,
  CHANNELS,
  EVENT_KINDS,
  type EventKind,
} from "@/server/enums";
import {
  control,
  Empty,
  Field,
  PageHeader,
  ProvenanceBadge,
  SaveIndicator,
  Section,
  StatusBadge,
  useAutosave,
} from "./ui";

type Detail = ApplicationDetail;
type Variant = { id: string; name: string };
type LetterRef = { id: number; title: string; company: string | null };

const todayFr = () => formatDate(new Date().toISOString().slice(0, 10));

function useMutate() {
  const toast = useToast();
  const router = useRouter();
  const [pending, start] = useTransition();
  const mutate = <T,>(
    fn: () => Promise<Result<T>>,
    {
      success,
      undo,
      onDone,
    }: {
      success?: string | ((data: T) => string);
      undo?: () => Promise<Result<unknown>>;
      onDone?: (data: T) => void;
    } = {},
  ) =>
    start(async () => {
      const res = await fn();
      if (!res.ok) {
        toast.push({ message: res.error, tone: "danger" });
        return;
      }
      if (success)
        toast.push({
          message: typeof success === "function" ? success(res.data) : success,
          tone: "success",
          action: undo
            ? {
                label: "Annuler",
                onClick: async () => {
                  await undo();
                  router.refresh();
                },
              }
            : undefined,
        });
      onDone?.(res.data);
      router.refresh();
    });
  return { mutate, pending, toast, router };
}

export function ApplicationView({
  app,
  variants,
  letters,
}: {
  app: Detail;
  variants: Variant[];
  letters: LetterRef[];
}) {
  const { mutate, router } = useMutate();
  const [sending, setSending] = useState(false);
  const timelineRef = useRef<HTMLSelectElement>(null);
  const isDraft = app.status === "draft";

  const documents = (
    <DocumentsSection app={app} variants={variants} letters={letters} />
  );
  const timeline = <Timeline app={app} kindRef={timelineRef} />;

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        back={{ href: "/applications", label: "Candidatures" }}
        title={app.company}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge status={app.status} />
            {[
              app.position,
              app.location,
              !isDraft && `envoyée le ${formatDate(app.date)}`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        }
        actions={
          <>
            <select
              aria-label="Statut"
              value={app.status}
              onChange={(e) =>
                mutate(
                  () =>
                    updateApplicationAction(app.id, { status: e.target.value }),
                  {
                    success: `Statut : ${STATUS_LABEL[e.target.value as keyof typeof STATUS_LABEL]}`,
                  },
                )
              }
              className={cn(control, "w-auto")}
            >
              {APPLICATION_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </select>
            {isDraft ? (
              <Button
                variant="primary"
                size="sm"
                onClick={() => setSending(true)}
              >
                Marquer comme envoyée
              </Button>
            ) : (
              <Button size="sm" onClick={() => timelineRef.current?.focus()}>
                Ajouter au suivi
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                mutate(() => deleteApplicationAction(app.id), {
                  success: "Candidature supprimée",
                  undo: () => deleteApplicationAction(app.id, false),
                  onDone: () => router.push("/applications"),
                })
              }
            >
              Supprimer
            </Button>
          </>
        }
      />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-w-0 flex-col gap-5">
          {isDraft ? (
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
          <FilesSection app={app} />
        </div>
        <aside className="flex flex-col gap-5">
          <DetailsForm app={app} />
        </aside>
      </div>
      <SendDialog app={app} open={sending} onClose={() => setSending(false)} />
    </div>
  );
}

// ── Details (autosave) ──────────────────────────────────────────────────

const FIELDS = [
  "company",
  "position",
  "location",
  "contact",
  "kind",
  "channel",
  "language",
  "date",
  "offerUrl",
  "reference",
  "offerText",
  "nextActionAt",
  "nextActionNote",
  "notes",
] as const;
type FieldName = (typeof FIELDS)[number];

function DetailsForm({ app }: { app: Detail }) {
  const initial = useMemo(() => {
    const v = {} as Record<FieldName, string>;
    for (const f of FIELDS) {
      const raw = (app as Record<string, unknown>)[f];
      v[f] =
        f === "date" || f === "nextActionAt"
          ? formatDate(raw as string | null)
          : String(raw ?? "");
    }
    return v;
  }, [app]);
  const [values, setValues] = useState(initial);
  // Every field is sent (so reverting a field is saved too), except an old
  // free-text channel that has not been replaced by one of the fixed choices.
  const payload = useMemo(() => {
    const patch: Partial<Record<FieldName, string | null>> = {};
    for (const f of FIELDS) patch[f] = values[f] || null;
    if (
      patch.channel &&
      !(CHANNELS as readonly string[]).includes(patch.channel)
    )
      delete patch.channel;
    return patch;
  }, [values]);
  const dateInvalid =
    (values.date && !parseDateInput(values.date)) ||
    (values.nextActionAt && !parseDateInput(values.nextActionAt));
  const { state } = useAutosave(payload, async (patch) =>
    dateInvalid
      ? { ok: false as const, error: "date invalide" }
      : updateApplicationAction(app.id, patch),
  );
  const set = (f: FieldName) => (e: { target: { value: string } }) =>
    setValues((v) => ({ ...v, [f]: e.target.value }));
  const legacyChannel =
    values.channel && !(CHANNELS as readonly string[]).includes(values.channel);

  return (
    <>
      <Section
        title="Détails"
        actions={<SaveIndicator state={dateInvalid ? "error" : state} />}
      >
        <div className="grid gap-3">
          <Field label="Entreprise" hint="Nom usuel, sans forme juridique.">
            {(id) => (
              <input
                id={id}
                value={values.company}
                onChange={set("company")}
                className={control}
              />
            )}
          </Field>
          <Field label="Poste" hint="Intitulé exact de l'offre.">
            {(id) => (
              <input
                id={id}
                value={values.position}
                onChange={set("position")}
                className={control}
              />
            )}
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Type">
              {(id) => (
                <select
                  id={id}
                  value={values.kind}
                  onChange={set("kind")}
                  className={control}
                >
                  {APPLICATION_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {KIND_LABEL[k]}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label="Canal">
              {(id) => (
                <select
                  id={id}
                  value={values.channel}
                  onChange={set("channel")}
                  className={control}
                >
                  <option value="">—</option>
                  {legacyChannel && (
                    <option value={values.channel}>
                      {values.channel} (à choisir)
                    </option>
                  )}
                  {CHANNELS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label="Lieu" hint="Ville seulement.">
              {(id) => (
                <input
                  id={id}
                  value={values.location}
                  onChange={set("location")}
                  className={control}
                />
              )}
            </Field>
            <Field label="Langue">
              {(id) => (
                <select
                  id={id}
                  value={values.language}
                  onChange={set("language")}
                  className={control}
                >
                  <option value="fr">Français</option>
                  <option value="en">Anglais</option>
                </select>
              )}
            </Field>
            <Field
              label={
                app.status === "draft" ? "Date (création)" : "Date d'envoi"
              }
            >
              {(id) => (
                <input
                  id={id}
                  value={values.date}
                  onChange={set("date")}
                  placeholder="JJ/MM/AAAA"
                  className={control}
                  aria-invalid={Boolean(
                    values.date && !parseDateInput(values.date),
                  )}
                />
              )}
            </Field>
            <Field label="Référence" hint="Numéro de l'offre.">
              {(id) => (
                <input
                  id={id}
                  value={values.reference}
                  onChange={set("reference")}
                  className={control}
                />
              )}
            </Field>
          </div>
          <Field label="Contact" hint="Nom et rôle : « Mme Dupont (RH) ».">
            {(id) => (
              <input
                id={id}
                value={values.contact}
                onChange={set("contact")}
                className={control}
              />
            )}
          </Field>
        </div>
      </Section>
      <Section
        title="Prochaine action"
        hint="Apparaît dans « Aujourd'hui » à cette date."
      >
        <div className="grid grid-cols-[8rem_1fr] gap-2">
          <input
            aria-label="Date de la prochaine action"
            value={values.nextActionAt}
            onChange={set("nextActionAt")}
            placeholder="JJ/MM/AAAA"
            className={control}
            aria-invalid={Boolean(
              values.nextActionAt && !parseDateInput(values.nextActionAt),
            )}
          />
          <input
            aria-label="Prochaine action"
            value={values.nextActionNote}
            onChange={set("nextActionNote")}
            placeholder="ex. Relancer M. Dupont"
            className={control}
          />
        </div>
      </Section>
      <Section title="Offre">
        <div className="grid gap-2">
          <div className="flex gap-2">
            <input
              aria-label="Lien de l'offre"
              value={values.offerUrl}
              onChange={set("offerUrl")}
              placeholder="https://"
              className={control}
            />
            {initial.offerUrl && (
              <a
                href={initial.offerUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="shrink-0 self-center text-sm text-accent hover:underline"
              >
                Ouvrir
              </a>
            )}
          </div>
          <textarea
            aria-label="Texte de l'offre"
            value={values.offerText}
            onChange={set("offerText")}
            rows={values.offerText ? 6 : 2}
            placeholder="Texte de l'annonce (référence pour adapter le CV)."
            className={control}
          />
        </div>
      </Section>
      <Section title="Notes privées" hint="Jamais dans le relevé Forem.">
        <textarea
          aria-label="Notes privées"
          value={values.notes}
          onChange={set("notes")}
          rows={4}
          className={control}
          placeholder="Une idée par ligne. Ce qui ne rentre dans aucun autre champ."
        />
      </Section>
    </>
  );
}

// ── Timeline ─────────────────────────────────────────────────────────────

function EventForm({
  initial,
  onSubmit,
  onCancel,
  kindRef,
  submitLabel,
  pending,
}: {
  initial: {
    kind: EventKind;
    date: string;
    time: string;
    location: string;
    note: string;
  };
  onSubmit: (v: typeof initial) => void;
  onCancel?: () => void;
  kindRef?: React.Ref<HTMLSelectElement>;
  submitLabel: string;
  pending: boolean;
}) {
  const [v, setV] = useState(initial);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(v);
        if (!onCancel) setV({ ...initial, kind: v.kind });
      }}
      className="grid gap-2 sm:grid-cols-[11rem_8rem_6rem_1fr]"
    >
      <select
        ref={kindRef}
        aria-label="Type d'événement"
        value={v.kind}
        onChange={(e) => setV({ ...v, kind: e.target.value as EventKind })}
        className={control}
      >
        {EVENT_KINDS.map((k) => (
          <option key={k} value={k}>
            {EVENT_LABEL[k]}
          </option>
        ))}
      </select>
      <input
        aria-label="Date"
        value={v.date}
        onChange={(e) => setV({ ...v, date: e.target.value })}
        placeholder="JJ/MM/AAAA"
        className={control}
      />
      <input
        aria-label="Heure"
        value={v.time}
        onChange={(e) => setV({ ...v, time: e.target.value })}
        placeholder="Heure"
        className={control}
      />
      <input
        aria-label="Lieu ou lien"
        value={v.location}
        onChange={(e) => setV({ ...v, location: e.target.value })}
        placeholder="Lieu ou visio"
        className={control}
      />
      <input
        aria-label="Note"
        value={v.note}
        onChange={(e) => setV({ ...v, note: e.target.value })}
        placeholder={
          EVENT_HINT[v.kind] ?? "Une phrase, sans répéter la date ni le lieu"
        }
        className={cn(control, "sm:col-span-3")}
      />
      <div className="flex gap-1.5">
        <Button
          type="submit"
          size="sm"
          variant="primary"
          disabled={pending}
          className="flex-1"
        >
          {submitLabel}
        </Button>
        {onCancel && (
          <Button size="sm" variant="ghost" onClick={onCancel}>
            Annuler
          </Button>
        )}
      </div>
    </form>
  );
}

function Timeline({
  app,
  kindRef,
}: {
  app: Detail;
  kindRef: React.Ref<HTMLSelectElement>;
}) {
  const { mutate, pending } = useMutate();
  const [editing, setEditing] = useState<number | null>(null);
  const defaultKind: EventKind =
    app.events.length === 0 ? "acknowledged" : "reply";
  return (
    <Section
      title="Suivi"
      hint="Ce qui s'est passé, dans l'ordre. Repris dans le relevé Forem."
    >
      <ol className="mb-4 flex flex-col">
        <li className="flex gap-3 border-l-2 border-border pb-3 pl-3 text-sm">
          <span className="w-20 shrink-0 text-xs text-muted-foreground tabular-nums">
            {formatDate(app.date)}
          </span>
          <span className="font-semi">
            {app.status === "draft"
              ? "Brouillon : pas encore envoyée"
              : "Candidature envoyée"}
          </span>
        </li>
        {app.events.map((e) =>
          editing === e.id ? (
            <li key={e.id} className="border-l-2 border-accent pb-3 pl-3">
              <EventForm
                initial={{
                  kind: e.kind,
                  date: formatDate(e.date),
                  time: e.time ?? "",
                  location: e.location ?? "",
                  note: e.note ?? "",
                }}
                submitLabel="Enregistrer"
                pending={pending}
                onCancel={() => setEditing(null)}
                onSubmit={(v) =>
                  mutate(() => updateEventAction(e.id, v), {
                    success: "Enregistré",
                    onDone: () => setEditing(null),
                  })
                }
              />
            </li>
          ) : (
            <li
              key={e.id}
              className="group flex gap-3 border-l-2 border-border pb-3 pl-3 text-sm"
            >
              <span className="w-20 shrink-0 text-xs text-muted-foreground tabular-nums">
                {formatDate(e.date)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="font-semi">{EVENT_LABEL[e.kind]}</span>
                {(e.time || e.location) && (
                  <span className="text-muted-foreground">
                    {" "}
                    · {[e.time, e.location].filter(Boolean).join(", ")}
                  </span>
                )}
                {e.note && (
                  <span className="block text-muted-foreground">{e.note}</span>
                )}
              </span>
              <span className="flex shrink-0 gap-1 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100">
                <button
                  type="button"
                  className="text-xs text-muted-foreground hover:text-foreground"
                  onClick={() => setEditing(e.id)}
                >
                  Modifier
                </button>
                <button
                  type="button"
                  className="text-xs text-muted-foreground hover:text-danger"
                  onClick={() =>
                    mutate(() => deleteEventAction(e.id), {
                      success: "Événement supprimé",
                      undo: () => deleteEventAction(e.id, false),
                    })
                  }
                >
                  Supprimer
                </button>
              </span>
            </li>
          ),
        )}
      </ol>
      <EventForm
        kindRef={kindRef}
        initial={{
          kind: defaultKind,
          date: todayFr(),
          time: "",
          location: "",
          note: "",
        }}
        submitLabel="Ajouter"
        pending={pending}
        onSubmit={(v) =>
          mutate(() => addEventAction({ applicationId: app.id, ...v }), {
            success: (d) =>
              d.status
                ? `Ajouté · statut : ${STATUS_LABEL[d.status]}`
                : "Ajouté",
          })
        }
      />
    </Section>
  );
}

// ── Documents ────────────────────────────────────────────────────────────

function DocumentsSection({
  app,
  variants,
  letters,
}: {
  app: Detail;
  variants: Variant[];
  letters: LetterRef[];
}) {
  const { mutate, pending, router } = useMutate();
  const [variant, setVariant] = useState(variants[0]?.id ?? "generic");
  const [fromLetter, setFromLetter] = useState("");
  const open = (d: { id: number }) => router.push(`/documents/${d.id}`);
  return (
    <Section
      title="CV et lettre"
      hint={
        app.status === "draft"
          ? "Préparez-les ici. Ils sont figés quand la candidature est marquée comme envoyée."
          : "Les documents envoyés ne changent plus. Dupliquez-les pour une nouvelle version."
      }
    >
      {app.documents.length === 0 ? (
        <Empty>
          Aucun document préparé dans le hub pour cette candidature.
        </Empty>
      ) : (
        <ul className="mb-3 divide-y divide-border rounded-lg border border-border">
          {app.documents.map((d) => (
            <li
              key={d.id}
              className="flex items-center gap-3 px-3 py-2 text-sm"
            >
              <Badge tone="outline">{d.kind === "cv" ? "CV" : "Lettre"}</Badge>
              <Link
                href={`/documents/${d.id}`}
                className="min-w-0 flex-1 truncate font-semi hover:underline"
              >
                {d.title}
              </Link>
              <span className="text-xs text-muted-foreground">
                {d.lang.toUpperCase()}
              </span>
              {d.lockedAt ? (
                <Badge tone="success">Envoyé</Badge>
              ) : (
                <Badge tone="accent">Brouillon</Badge>
              )}
              <a
                href={`/api/documents/${d.id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-accent hover:underline"
              >
                PDF
              </a>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Variante de CV"
          value={variant}
          onChange={(e) => setVariant(e.target.value)}
          className={cn(control, "w-auto")}
        >
          {variants.map((v) => (
            <option key={v.id} value={v.id}>
              CV {v.name}
            </option>
          ))}
        </select>
        <Button
          size="sm"
          disabled={pending}
          onClick={() =>
            mutate(() => createCvAction(app.id, variant, app.language), {
              onDone: open,
            })
          }
        >
          Préparer le CV
        </Button>
        <span className="mx-1 h-5 w-px bg-border" />
        <select
          aria-label="Partir d'une lettre"
          value={fromLetter}
          onChange={(e) => setFromLetter(e.target.value)}
          className={cn(control, "w-auto max-w-56")}
        >
          <option value="">Lettre vierge</option>
          {letters.map((l) => (
            <option key={l.id} value={l.id}>
              Partir de : {l.company ? `${l.company} – ` : ""}
              {l.title}
            </option>
          ))}
        </select>
        <Button
          size="sm"
          disabled={pending}
          onClick={() =>
            mutate(
              () =>
                createLetterAction(
                  app.id,
                  fromLetter ? Number(fromLetter) : undefined,
                ),
              { onDone: open },
            )
          }
        >
          Préparer la lettre
        </Button>
      </div>
    </Section>
  );
}

function SendDialog({
  app,
  open,
  onClose,
}: {
  app: Detail;
  open: boolean;
  onClose: () => void;
}) {
  const { mutate, pending } = useMutate();
  const drafts = app.documents.filter((d) => !d.lockedAt);
  const [date, setDate] = useState(todayFr());
  const [chosen, setChosen] = useState<number[]>(drafts.map((d) => d.id));
  const iso = parseDateInput(date);
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Marquer comme envoyée"
      description="Les PDF cochés sont enregistrés tels quels : c'est la version envoyée, marquée « original ». Ils ne pourront plus être modifiés."
    >
      <form
        className="grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (iso?.length !== 10) return;
          mutate(
            () => markAsSentAction(app.id, { date: iso, documentIds: chosen }),
            {
              success: (d) => `Envoyée · ${d.frozen} document(s) figé(s)`,
              onDone: onClose,
            },
          );
        }}
      >
        <Field label="Date d'envoi">
          {(id) => (
            <input
              id={id}
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className={cn(control, "w-40")}
              aria-invalid={iso?.length !== 10}
            />
          )}
        </Field>
        {drafts.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Aucun document préparé dans le hub. Si vous avez envoyé des
            fichiers, ajoutez-les ensuite dans « Fichiers ».
          </p>
        ) : (
          <fieldset className="grid gap-1.5">
            <legend className="mb-1 text-xs font-semi text-muted-foreground">
              Documents envoyés
            </legend>
            {drafts.map((d) => (
              <label key={d.id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={chosen.includes(d.id)}
                  onChange={(e) =>
                    setChosen((c) =>
                      e.target.checked
                        ? [...c, d.id]
                        : c.filter((x) => x !== d.id),
                    )
                  }
                />
                {d.kind === "cv" ? "CV" : "Lettre"} · {d.title}.pdf
              </label>
            ))}
          </fieldset>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={onClose}>
            Annuler
          </Button>
          <Button
            type="submit"
            variant="primary"
            size="sm"
            disabled={pending || !iso || iso.length !== 10}
          >
            {pending ? "Génération des PDF…" : "Confirmer l'envoi"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

// ── Files ────────────────────────────────────────────────────────────────

function FilesSection({ app }: { app: Detail }) {
  const { mutate, pending } = useMutate();
  const [adding, setAdding] = useState<"proof" | "sent" | null>(null);
  const [original, setOriginal] = useState<number | null>(null);
  const sent = app.files.filter((f) => f.role === "sent");
  const proofs = app.files.filter((f) => f.role === "proof");
  const upload =
    (action: (f: FormData) => Promise<Result<unknown>>, done: () => void) =>
    (form: FormData) =>
      mutate(() => action(form), { success: "Fichier ajouté", onDone: done });

  return (
    <Section
      title="Fichiers"
      hint="Ce qui a été envoyé (avec sa provenance) et les preuves (confirmations, captures)."
      actions={
        <>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setAdding(adding === "proof" ? null : "proof")}
          >
            + Preuve
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setAdding(adding === "sent" ? null : "sent")}
          >
            + Fichier envoyé
          </Button>
        </>
      }
    >
      {adding && (
        <form
          action={upload(uploadFileAction, () => setAdding(null))}
          className="mb-4 grid gap-2 rounded-lg bg-surface p-3 sm:grid-cols-2"
        >
          <input type="hidden" name="applicationId" value={app.id} />
          <input type="hidden" name="role" value={adding} />
          <input
            name="file"
            type="file"
            required
            aria-label="Fichier"
            className="text-sm sm:col-span-2"
          />
          <input
            name="label"
            placeholder={
              adding === "proof"
                ? "ex. Accusé de réception (e-mail)"
                : "ex. Évaluation de stage"
            }
            aria-label="Libellé"
            className={control}
          />
          {adding === "sent" && (
            <>
              <select
                name="kind"
                aria-label="Type"
                className={control}
                defaultValue="other"
              >
                <option value="cv">CV</option>
                <option value="letter">Lettre</option>
                <option value="other">Autre</option>
              </select>
              <input type="hidden" name="sentAt" value={app.date} />
              <input
                name="source"
                required
                placeholder="D'où vient le fichier (ex. e-mail envoyé le 12/11)"
                aria-label="Source"
                className={cn(control, "sm:col-span-2")}
              />
              <label className="flex items-center gap-2 text-sm sm:col-span-2">
                <input type="checkbox" name="exact" /> C'est exactement le
                fichier envoyé (sinon, ajoutez-le comme preuve).
              </label>
            </>
          )}
          <div className="flex justify-end gap-2 sm:col-span-2">
            <Button size="sm" variant="ghost" onClick={() => setAdding(null)}>
              Annuler
            </Button>
            <Button
              type="submit"
              size="sm"
              variant="primary"
              disabled={pending}
            >
              Ajouter
            </Button>
          </div>
        </form>
      )}
      {sent.length + proofs.length === 0 && !adding && (
        <Empty>Aucun fichier.</Empty>
      )}
      {sent.length > 0 && (
        <ul className="mb-3 divide-y divide-border rounded-lg border border-border">
          {sent.map((f) => (
            <li key={f.id} className="px-3 py-2 text-sm">
              <div className="flex items-center gap-2">
                <Badge tone="outline">{FILE_KIND_LABEL[f.kind]}</Badge>
                <span className="min-w-0 flex-1 truncate">{f.label}</span>
                {f.provenance && (
                  <ProvenanceBadge
                    provenance={f.provenance}
                    title={f.provenanceNote}
                  />
                )}
                {f.hasData && (
                  <a
                    href={`/api/files/${f.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-accent hover:underline"
                  >
                    Voir
                  </a>
                )}
                {f.provenance !== "original" && (
                  <button
                    type="button"
                    className="text-xs text-muted-foreground hover:text-foreground"
                    onClick={() => setOriginal(original === f.id ? null : f.id)}
                  >
                    Ajouter l'original
                  </button>
                )}
              </div>
              {f.provenanceNote && (
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {f.provenanceNote}
                </p>
              )}
              {original === f.id && (
                <form
                  action={upload(attachOriginalAction, () => setOriginal(null))}
                  className="mt-2 grid gap-2 rounded-lg bg-surface p-3"
                >
                  <input type="hidden" name="fileId" value={f.id} />
                  <input
                    name="file"
                    type="file"
                    required
                    aria-label="Fichier original"
                    className="text-sm"
                  />
                  <input
                    name="source"
                    required
                    placeholder="D'où vient le fichier (ex. e-mail envoyé le 26/09)"
                    aria-label="Source"
                    className={control}
                  />
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name="exact" required /> C'est
                    exactement le fichier envoyé.
                  </label>
                  <div className="flex justify-end">
                    <Button
                      type="submit"
                      size="sm"
                      variant="primary"
                      disabled={pending}
                    >
                      Enregistrer l'original
                    </Button>
                  </div>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
      {proofs.length > 0 && (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {proofs.map((f) => (
            <li
              key={f.id}
              className="flex items-center gap-2 px-3 py-2 text-sm"
            >
              <Badge tone="neutral">Preuve</Badge>
              <span className="min-w-0 flex-1 truncate">{f.label}</span>
              <a
                href={`/api/files/${f.id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-accent hover:underline"
              >
                Voir
              </a>
              <button
                type="button"
                className="text-xs text-muted-foreground hover:text-danger"
                onClick={() =>
                  mutate(() => deleteFileAction(f.id), {
                    success: "Preuve supprimée",
                    undo: () => deleteFileAction(f.id, false),
                  })
                }
              >
                Supprimer
              </button>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
