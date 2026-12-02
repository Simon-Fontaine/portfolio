"use client";
import { useEffect, useState, useTransition } from "react";
import { cn } from "@/lib/cn";
import { DateField, TimeField } from "~/components/date-field";
import { AddFileButton, FileList } from "~/components/file-list";
import { Icon } from "~/components/icons";
import {
  InlineDate,
  InlineField,
  InlineSelect,
} from "~/components/inline-field";
import { toast, toastError } from "~/components/overlays";
import { Badge, Button, dotTones, Empty, Input } from "~/components/ui";
import {
  createActivity,
  deleteActivity,
  restoreActivity,
  updateActivity,
} from "~/lib/actions";
import { compact, monthTitle, startOf, today } from "~/lib/dates";
import { needsOutcome } from "~/lib/insights";
import {
  type Activity,
  type ActivityKind,
  activityKinds,
  type FileRecord,
} from "~/lib/types";
import { activityInfo } from "~/lib/vocab";

function NewActivity({
  organisations,
  onCreated,
}: {
  organisations: string[];
  onCreated: (id: string) => void;
}) {
  const [kind, setKind] = useState<ActivityKind>("appointment");
  const [date, setDate] = useState(today());
  const [organisation, setOrganisation] = useState("");
  const [title, setTitle] = useState("");
  const [pending, start] = useTransition();
  const submit = () =>
    start(async () => {
      try {
        const id = await createActivity({ kind, date, organisation, title });
        setTitle("");
        setOrganisation("");
        toast("Démarche ajoutée");
        onCreated(id);
      } catch (error) {
        toastError(error);
      }
    });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (title.trim()) submit();
      }}
      className="mb-8 rounded-lg border border-line bg-surface p-4 shadow-sm"
    >
      <div className="mb-3 flex flex-wrap gap-1.5">
        {activityKinds.map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setKind(k)}
            className={cn(
              "flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-sm transition-colors",
              kind === k
                ? "border-accent bg-accent-soft font-medium"
                : "border-line text-ink-2 hover:border-line-strong hover:text-ink",
            )}
          >
            <span
              className={cn(
                "size-1.5 rounded-full",
                dotTones[activityInfo[k].tone],
              )}
            />
            {activityInfo[k].label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-start gap-2">
        <DateField value={date} onChange={setDate} className="w-36" />
        <Input
          value={organisation}
          list="known-organisations"
          placeholder="Organisme (Le Forem, Actiris…)"
          onChange={(e) => setOrganisation(e.target.value)}
          className="w-56"
        />
        <datalist id="known-organisations">
          {organisations.map((o) => (
            <option key={o} value={o} />
          ))}
        </datalist>
        <Input
          value={title}
          placeholder="Ce que j'ai fait, en quelques mots"
          onChange={(e) => setTitle(e.target.value)}
          className="min-w-56 flex-1"
        />
        <Button
          type="submit"
          variant="primary"
          icon="plus"
          busy={pending}
          disabled={!title.trim()}
        >
          Ajouter
        </Button>
      </div>
    </form>
  );
}

function ActivityRow({
  activity,
  files,
  waitingByLabel,
  open,
  onToggle,
}: {
  activity: Activity;
  files: FileRecord[];
  waitingByLabel: Record<string, number>;
  open: boolean;
  onToggle: () => void;
}) {
  const info = activityInfo[activity.kind];
  const pendingOutcome = needsOutcome(activity);
  const future = startOf(activity.date) > today();
  const save = (field: keyof Activity) => (value: string) =>
    updateActivity(activity.id, { [field]: value });

  return (
    <li
      id={activity.id}
      className={cn("scroll-mt-24 transition-colors", open && "bg-bg")}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center gap-4 px-4 py-3 text-left transition-colors hover:bg-bg"
      >
        <div className="w-14 shrink-0 text-sm tabular-nums text-ink-2">
          {compact(activity.date)}
        </div>
        <span
          className={cn("size-2 shrink-0 rounded-full", dotTones[info.tone])}
        />
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium">
            {activity.title || "Sans titre"}
          </div>
          <div className="truncate text-sm text-ink-2">
            {info.label}
            {activity.organisation && ` · ${activity.organisation}`}
          </div>
        </div>
        <div className="hidden max-w-64 min-w-0 shrink text-right text-sm md:block">
          {pendingOutcome ? (
            <Badge tone="amber">Suite à noter</Badge>
          ) : future ? (
            <Badge tone="blue">À venir</Badge>
          ) : (
            <span className="line-clamp-1 text-ink-2">{activity.outcome}</span>
          )}
        </div>
        {files.length > 0 && (
          <span
            className="flex items-center gap-0.5 text-sm text-ink-3"
            title="Fichiers"
          >
            <Icon name="link" size="sm" />
            {files.length}
          </span>
        )}
        <Icon
          name={open ? "chevronDown" : "chevronRight"}
          size="sm"
          className="text-ink-3"
        />
      </button>
      {open && (
        <div className="grid grid-cols-1 gap-x-6 gap-y-3 px-4 pt-1 pb-5 pl-26 md:grid-cols-2">
          <div className="grid grid-cols-[1fr_5.5rem] gap-3">
            <InlineDate
              label="Date"
              value={activity.date}
              onSave={save("date")}
              prefer="near"
            />
            <div>
              <div className="mb-0.5 text-sm text-ink-3">Heure</div>
              <TimeField
                value={activity.time}
                onChange={save("time")}
                className="w-full"
              />
            </div>
          </div>
          <InlineSelect
            label="Type"
            value={activity.kind}
            options={activityKinds.map((k) => ({
              value: k,
              label: activityInfo[k].label,
            }))}
            onSave={(kind) => updateActivity(activity.id, { kind })}
          />
          <InlineField
            label="Démarche"
            value={activity.title}
            onSave={save("title")}
          />
          <InlineField
            label="Organisme"
            value={activity.organisation}
            onSave={save("organisation")}
          />
          <InlineField
            label="Lieu"
            value={activity.place}
            onSave={save("place")}
            placeholder="Adresse, ville ou visio"
          />
          <div className="md:col-span-2">
            <InlineField
              label="Détail"
              multiline
              value={activity.detail}
              onSave={save("detail")}
              placeholder="Les faits utiles : référence, programme…"
            />
          </div>
          <div className="md:col-span-2">
            <InlineField
              label="Suite, résultat"
              multiline
              value={activity.outcome}
              onSave={save("outcome")}
              placeholder={
                pendingOutcome
                  ? "Qu'est-ce que ça a donné ?"
                  : "Ajouter quand vous le savez"
              }
            />
          </div>
          <div className="md:col-span-2">
            <div className="mb-1 flex items-center justify-between">
              <span className="text-sm text-ink-3">Preuves</span>
              <AddFileButton
                activityId={activity.id}
                date={activity.date}
                label="Ajouter une preuve"
              />
            </div>
            {files.length ? (
              <FileList files={files} waitingByLabel={waitingByLabel} />
            ) : (
              <p className="text-sm text-ink-3">
                Convocation, attestation, e-mail : ajoutez-les ici.
              </p>
            )}
          </div>
          <div className="flex justify-end md:col-span-2">
            <Button
              size="sm"
              variant="danger"
              icon="trash"
              onClick={() =>
                deleteActivity(activity.id)
                  .then((snapshot) =>
                    toast("Démarche supprimée", {
                      action: {
                        label: "Annuler",
                        run: () => restoreActivity(snapshot),
                      },
                    }),
                  )
                  .catch(toastError)
              }
            >
              Supprimer
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}

export function ActivitiesView({
  activities,
  files,
  waitingByLabel,
  organisations,
}: {
  activities: Activity[];
  files: FileRecord[];
  waitingByLabel: Record<string, number>;
  organisations: string[];
}) {
  const [open, setOpen] = useState<string | null>(null);

  // /demarches#id opens that activity (links from Aujourd'hui).
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (id) {
      setOpen(id);
      setTimeout(
        () =>
          document
            .getElementById(id)
            ?.scrollIntoView({ block: "center", behavior: "smooth" }),
        50,
      );
    }
  }, []);

  const months = new Map<string, Activity[]>();
  for (const activity of activities) {
    const key = activity.date.replace("~", "").slice(0, 7);
    months.set(key, [...(months.get(key) ?? []), activity]);
  }

  return (
    <>
      <NewActivity
        organisations={organisations}
        onCreated={(id) => setOpen(id)}
      />
      {activities.length === 0 ? (
        <Empty icon="activities" title="Aucune démarche pour l'instant">
          Un rendez-vous au Forem, une séance d'information, un test, un
          recruteur qui vous contacte : notez-les ici, ils iront dans le relevé.
        </Empty>
      ) : (
        [...months.entries()].map(([month, items]) => (
          <section key={month} className="mb-6">
            <h2 className="mb-2 px-1 text-sm font-semibold text-ink-2">
              {monthTitle(month)}
            </h2>
            <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface shadow-sm">
              {items.map((activity) => (
                <ActivityRow
                  key={activity.id}
                  activity={activity}
                  files={files.filter((f) => f.activityId === activity.id)}
                  waitingByLabel={waitingByLabel}
                  open={open === activity.id}
                  onToggle={() =>
                    setOpen(open === activity.id ? null : activity.id)
                  }
                />
              ))}
            </ul>
          </section>
        ))
      )}
      <p className="mt-4 text-center text-sm text-ink-3">
        {activities.length} démarche{activities.length > 1 ? "s" : ""} au total
      </p>
    </>
  );
}
