"use client";

import { Badge, Button, useToast } from "@portfolio/ui";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  createActivityAction,
  deleteActivityAction,
  deleteFileAction,
  updateActivityAction,
  uploadFileAction,
} from "@/actions/applications";
import type { Result } from "@/actions/result";
import { ACTIVITY_LABEL } from "@/lib/labels";
import { formatDate } from "@/server/dates";
import { ACTIVITY_KINDS, type ActivityKind } from "@/server/enums";
import type { ActivityRow } from "@/server/schema";
import { control, Field, PageHeader } from "./ui";

type ActivityFile = { id: number; activityId: number | null; label: string };

const EMPTY = {
  date: "",
  kind: "forem" as ActivityKind,
  organisation: "",
  title: "",
  detail: "",
  outcome: "",
  notes: "",
};
type Values = typeof EMPTY;

function ActivityForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
  pending,
}: {
  initial: Values;
  submitLabel: string;
  onSubmit: (v: Values) => void;
  onCancel?: () => void;
  pending: boolean;
}) {
  const [v, setV] = useState(initial);
  const set = (k: keyof Values) => (e: { target: { value: string } }) =>
    setV({ ...v, [k]: e.target.value });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(v);
      }}
      className="grid gap-3 sm:grid-cols-[9rem_14rem_1fr]"
    >
      <Field label="Date">
        {(id) => (
          <input
            id={id}
            required
            value={v.date}
            onChange={set("date")}
            placeholder="JJ/MM/AAAA"
            className={control}
          />
        )}
      </Field>
      <Field label="Type">
        {(id) => (
          <select
            id={id}
            value={v.kind}
            onChange={set("kind")}
            className={control}
          >
            {ACTIVITY_KINDS.map((k) => (
              <option key={k} value={k}>
                {ACTIVITY_LABEL[k]}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field
        label="Organisme"
        hint="Qui : « Le Forem », un centre de formation, une entreprise."
      >
        {(id) => (
          <input
            id={id}
            required
            value={v.organisation}
            onChange={set("organisation")}
            className={control}
          />
        )}
      </Field>
      <Field
        label="Démarche"
        hint="Ce que j'ai fait, en quelques mots."
        className="sm:col-span-3"
      >
        {(id) => (
          <input
            id={id}
            required
            value={v.title}
            onChange={set("title")}
            className={control}
          />
        )}
      </Field>
      <Field
        label="Détail"
        hint="Les faits utiles (lieu, référence). Pas de date déjà donnée."
        className="sm:col-span-3"
      >
        {(id) => (
          <input
            id={id}
            value={v.detail}
            onChange={set("detail")}
            className={control}
          />
        )}
      </Field>
      <Field
        label="Suite / résultat"
        hint="Ce qui en est sorti. Vide tant que ce n'est pas connu."
        className="sm:col-span-3"
      >
        {(id) => (
          <input
            id={id}
            value={v.outcome}
            onChange={set("outcome")}
            className={control}
          />
        )}
      </Field>
      <Field
        label="Notes privées"
        hint="Jamais dans le relevé Forem."
        className="sm:col-span-3"
      >
        {(id) => (
          <input
            id={id}
            value={v.notes}
            onChange={set("notes")}
            className={control}
          />
        )}
      </Field>
      <div className="flex justify-end gap-2 sm:col-span-3">
        {onCancel && (
          <Button size="sm" variant="ghost" onClick={onCancel}>
            Annuler
          </Button>
        )}
        <Button type="submit" size="sm" variant="primary" disabled={pending}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}

export function ActivitiesView({
  activities,
  files,
}: {
  activities: ActivityRow[];
  files: ActivityFile[];
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);

  const mutate = (
    fn: () => Promise<Result<unknown>>,
    success: string,
    then?: () => void,
    undo?: () => Promise<Result<unknown>>,
  ) =>
    start(async () => {
      const res = await fn();
      if (!res.ok) return toast.push({ message: res.error, tone: "danger" });
      toast.push({
        message: success,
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
      then?.();
      router.refresh();
    });

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title="Démarches"
        description="Tout ce qui n'est pas une candidature : Forem, séances, tests, formations, contacts. Repris dans le relevé Forem."
        actions={
          <Button variant="primary" size="sm" onClick={() => setAdding(true)}>
            Nouvelle démarche
          </Button>
        }
      />
      {adding && (
        <div className="mb-5 rounded-tile border border-border p-4">
          <ActivityForm
            initial={{
              ...EMPTY,
              date: formatDate(new Date().toISOString().slice(0, 10)),
            }}
            submitLabel="Ajouter"
            pending={pending}
            onCancel={() => setAdding(false)}
            onSubmit={(v) =>
              mutate(
                () => createActivityAction(v),
                "Démarche ajoutée",
                () => setAdding(false),
              )
            }
          />
        </div>
      )}
      <ul className="divide-y divide-border rounded-tile border border-border">
        {activities.map((a) => (
          <li
            key={a.id}
            id={`activity-${a.id}`}
            className="scroll-mt-6 px-4 py-3"
          >
            {editing === a.id ? (
              <ActivityForm
                initial={{
                  date: formatDate(a.date),
                  kind: a.kind,
                  organisation: a.organisation,
                  title: a.title,
                  detail: a.detail ?? "",
                  outcome: a.outcome ?? "",
                  notes: a.notes ?? "",
                }}
                submitLabel="Enregistrer"
                pending={pending}
                onCancel={() => setEditing(null)}
                onSubmit={(v) =>
                  mutate(
                    () => updateActivityAction(a.id, v),
                    "Enregistré",
                    () => setEditing(null),
                  )
                }
              />
            ) : (
              <div className="group grid grid-cols-[6.5rem_1fr_auto] gap-4">
                <span className="text-xs text-muted-foreground tabular-nums">
                  {formatDate(a.date)}
                </span>
                <div className="min-w-0 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semi">{a.title}</span>
                    <Badge tone="outline">{ACTIVITY_LABEL[a.kind]}</Badge>
                  </div>
                  <div className="text-muted-foreground">{a.organisation}</div>
                  {a.detail && <div className="mt-1">{a.detail}</div>}
                  {a.outcome ? (
                    <div className="mt-1">
                      <span className="text-muted-foreground">Suite : </span>
                      {a.outcome}
                    </div>
                  ) : null}
                  {a.notes && (
                    <div className="mt-1 text-xs text-muted-foreground">
                      Note privée : {a.notes}
                    </div>
                  )}
                  <ActivityFiles
                    activityId={a.id}
                    files={files.filter((f) => f.activityId === a.id)}
                    mutate={mutate}
                    pending={pending}
                  />
                </div>
                <div className="flex gap-2 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100">
                  <button
                    type="button"
                    className="text-xs text-muted-foreground hover:text-foreground"
                    onClick={() => setEditing(a.id)}
                  >
                    Modifier
                  </button>
                  <button
                    type="button"
                    className="text-xs text-muted-foreground hover:text-danger"
                    onClick={() =>
                      mutate(
                        () => deleteActivityAction(a.id),
                        "Démarche supprimée",
                        undefined,
                        () => deleteActivityAction(a.id, false),
                      )
                    }
                  >
                    Supprimer
                  </button>
                </div>
              </div>
            )}
          </li>
        ))}
        {activities.length === 0 && (
          <li className="px-4 py-8 text-center text-sm text-muted-foreground">
            Aucune démarche.
          </li>
        )}
      </ul>
    </div>
  );
}

function ActivityFiles({
  activityId,
  files,
  mutate,
  pending,
}: {
  activityId: number;
  files: ActivityFile[];
  mutate: (
    fn: () => Promise<Result<unknown>>,
    success: string,
    then?: () => void,
    undo?: () => Promise<Result<unknown>>,
  ) => void;
  pending: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
      {files.map((f) => (
        <span
          key={f.id}
          className="inline-flex items-center gap-1 rounded-md bg-surface px-2 py-0.5"
        >
          <a
            href={`/api/files/${f.id}`}
            target="_blank"
            rel="noopener noreferrer"
            className="hover:underline"
          >
            {f.label}
          </a>
          <button
            type="button"
            aria-label={`Supprimer ${f.label}`}
            className="text-muted-foreground hover:text-danger"
            onClick={() =>
              mutate(
                () => deleteFileAction(f.id),
                "Preuve supprimée",
                undefined,
                () => deleteFileAction(f.id, false),
              )
            }
          >
            ×
          </button>
        </span>
      ))}
      {open ? (
        <form
          action={(form) =>
            mutate(
              () => uploadFileAction(form),
              "Preuve ajoutée",
              () => setOpen(false),
            )
          }
          className="flex items-center gap-2"
        >
          <input type="hidden" name="activityId" value={activityId} />
          <input type="hidden" name="role" value="proof" />
          <input name="file" type="file" required aria-label="Preuve" />
          <Button type="submit" size="sm" disabled={pending}>
            Ajouter
          </Button>
        </form>
      ) : (
        <button
          type="button"
          className="text-muted-foreground hover:text-foreground"
          onClick={() => setOpen(true)}
        >
          + Preuve
        </button>
      )}
    </div>
  );
}
