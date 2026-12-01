"use client";
/** What happened, in order, and a composer to add the next thing. */
import { useState, useTransition } from "react";
import { DateField, TimeField } from "~/components/date-field";
import { Icon } from "~/components/icons";
import { toast, toastError } from "~/components/overlays";
import { Button, cn, dotTones, IconButton, Input } from "~/components/ui";
import {
  addEvent,
  deleteEvent,
  restoreEvent,
  updateEvent,
} from "~/lib/actions";
import { compact, describe, sortKey, startOf, today } from "~/lib/dates";
import type { AppEvent, Application, EventKind } from "~/lib/types";
import { eventInfo, statusInfo } from "~/lib/vocab";

const order: EventKind[] = [
  "acknowledged",
  "reply",
  "invitation",
  "interview",
  "test",
  "followup",
  "message",
  "rejection",
  "offer",
  "undelivered",
  "note",
];

type Draft = Omit<AppEvent, "id">;

function EventForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
  autoFocus,
}: {
  initial: Draft;
  submitLabel: string;
  onSubmit: (draft: Draft) => Promise<void>;
  onCancel?: () => void;
  autoFocus?: boolean;
}) {
  const [draft, setDraft] = useState(initial);
  const [pending, start] = useTransition();
  const info = eventInfo[draft.kind];
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const scheduled = info.scheduled || draft.kind === "invitation";
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          try {
            await onSubmit(draft);
          } catch (error) {
            toastError(error);
          }
        });
      }}
    >
      <div className="flex flex-wrap gap-1.5">
        {order.map((kind) => (
          <button
            key={kind}
            type="button"
            onClick={() => set({ kind })}
            className={cn(
              "flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-sm transition-colors",
              draft.kind === kind
                ? "border-accent bg-accent-soft font-medium text-ink"
                : "border-line bg-surface text-ink-2 hover:border-line-strong hover:text-ink",
            )}
          >
            <span
              className={cn(
                "size-1.5 rounded-full",
                dotTones[eventInfo[kind].tone],
              )}
            />
            {eventInfo[kind].label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-start gap-2">
        <DateField
          value={draft.date}
          onChange={(date) => set({ date })}
          prefer={scheduled ? "near" : "past"}
          className="w-36"
        />
        {scheduled && (
          <>
            <TimeField
              value={draft.time}
              onChange={(time) => set({ time })}
              className="w-20"
            />
            <Input
              value={draft.place}
              onChange={(e) => set({ place: e.target.value })}
              placeholder="Lieu ou visio"
              className="w-44"
            />
          </>
        )}
        <Input
          autoFocus={autoFocus}
          value={draft.note}
          onChange={(e) => set({ note: e.target.value })}
          placeholder={info.placeholder}
          className="min-w-48 flex-1"
        />
      </div>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-ink-3">
          {info.status
            ? `Le statut passera à « ${statusInfo[info.status].label} ».`
            : ""}
        </p>
        <div className="flex gap-2">
          {onCancel && (
            <Button variant="ghost" size="sm" onClick={onCancel}>
              Annuler
            </Button>
          )}
          <Button type="submit" variant="primary" size="sm" busy={pending}>
            {submitLabel}
          </Button>
        </div>
      </div>
    </form>
  );
}

function EventRow({
  application,
  event,
}: {
  application: Application;
  event: AppEvent;
}) {
  const [editing, setEditing] = useState(false);
  const info = eventInfo[event.kind];
  const upcoming = startOf(event.date) > today();
  if (editing)
    return (
      <li className="relative pb-5 pl-7">
        <span
          className={cn(
            "absolute top-1.5 left-0 size-2.5 rounded-full ring-4 ring-surface",
            dotTones[info.tone],
          )}
        />
        <div className="rounded-lg border border-line bg-bg p-3">
          <EventForm
            initial={event}
            submitLabel="Enregistrer"
            onCancel={() => setEditing(false)}
            onSubmit={async (draft) => {
              await updateEvent(application.id, event.id, draft);
              setEditing(false);
            }}
          />
        </div>
      </li>
    );
  return (
    <li className="group relative pb-5 pl-7">
      <span
        className={cn(
          "absolute top-1.5 left-0 size-2.5 rounded-full ring-4 ring-surface",
          dotTones[info.tone],
          upcoming && "bg-surface ring-2 ring-accent",
        )}
      />
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span className="font-medium">{info.label}</span>
            <span
              className="text-sm text-ink-3 tabular"
              title={describe(event.date)}
            >
              {compact(event.date)}
              {event.time && ` à ${event.time.replace(":", " h ")}`}
            </span>
            {upcoming && (
              <span className="text-sm font-medium text-accent">à venir</span>
            )}
          </div>
          {(event.note || event.place) && (
            <p className="mt-0.5 text-ink-2">
              {event.note}
              {event.place && (
                <span className="text-ink-3">
                  {event.note ? " · " : ""}
                  <Icon
                    name="pin"
                    size={12}
                    className="mr-0.5 -mt-0.5 inline"
                  />
                  {event.place}
                </span>
              )}
            </p>
          )}
        </div>
        <div className="flex opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
          <IconButton
            icon="pen"
            label="Modifier"
            size="sm"
            onClick={() => setEditing(true)}
          />
          <IconButton
            icon="trash"
            label="Supprimer"
            size="sm"
            onClick={() =>
              deleteEvent(application.id, event.id)
                .then((removed) =>
                  toast(`« ${info.label} » supprimé`, {
                    action: {
                      label: "Annuler",
                      run: () => restoreEvent(application.id, removed),
                    },
                  }),
                )
                .catch(toastError)
            }
          />
        </div>
      </div>
    </li>
  );
}

export function Timeline({
  application,
  composerOpen,
  setComposerOpen,
}: {
  application: Application;
  composerOpen: boolean;
  setComposerOpen: (open: boolean) => void;
}) {
  const events = [...application.events].sort(
    (a, b) =>
      sortKey(a.date).localeCompare(sortKey(b.date)) ||
      a.time.localeCompare(b.time),
  );
  const [key, setKey] = useState(0);

  return (
    <div>
      <ol className="relative">
        <span
          className="absolute top-2 bottom-6 left-[4.5px] w-px bg-line"
          aria-hidden="true"
        />
        {application.appliedOn ? (
          <li className="relative pb-5 pl-7">
            <span className="absolute top-1.5 left-0 size-2.5 rounded-full bg-accent ring-4 ring-surface" />
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className="font-medium">Candidature envoyée</span>
              <span
                className="text-sm text-ink-3 tabular"
                title={describe(application.appliedOn)}
              >
                {compact(application.appliedOn)}
              </span>
            </div>
            {application.channel && (
              <p className="mt-0.5 text-ink-2">Par {application.channel}</p>
            )}
          </li>
        ) : (
          <li className="relative pb-5 pl-7">
            <span className="absolute top-1.5 left-0 size-2.5 rounded-full border-2 border-amber bg-surface ring-4 ring-surface" />
            <span className="font-medium">En préparation</span>
            <p className="mt-0.5 text-ink-2">
              Préparez le CV et la lettre, puis marquez la candidature comme
              envoyée.
            </p>
          </li>
        )}
        {events.map((event) => (
          <EventRow key={event.id} application={application} event={event} />
        ))}
      </ol>
      {composerOpen ? (
        <div className="rounded-lg border border-line bg-bg p-3">
          <EventForm
            key={key}
            autoFocus
            initial={{
              date: today(),
              time: "",
              place: "",
              kind: "reply",
              note: "",
            }}
            submitLabel="Ajouter"
            onCancel={() => setComposerOpen(false)}
            onSubmit={async (draft) => {
              const status = await addEvent(application.id, draft);
              toast(
                status
                  ? `Ajouté au suivi · statut : ${statusInfo[status].label}`
                  : "Ajouté au suivi",
              );
              setKey((k) => k + 1);
              setComposerOpen(false);
            }}
          />
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setComposerOpen(true)}
          className="flex w-full items-center gap-2 rounded-lg border border-dashed border-line-strong px-3 py-2.5 text-left text-ink-2 transition-colors hover:border-accent hover:bg-accent-soft/40 hover:text-ink"
        >
          <Icon name="plus" size={16} />
          Ajouter au suivi : une réponse, un entretien, une relance…
        </button>
      )}
    </div>
  );
}
