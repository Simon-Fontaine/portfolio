"use client";
/**
 * The letter's panel: place and date, the paragraphs in order (drag to
 * reorder), and every paragraph of earlier letters, ready to reuse.
 */
import { useMemo, useState } from "react";
import { cn } from "@/lib/cn";
import { DateField } from "~/components/date-field";
import { focusField } from "~/components/editable";
import { Icon } from "~/components/icons";
import { toast } from "~/components/overlays";
import { type HandleProps, SortableList } from "~/components/sortable";
import {
  Button,
  Checkbox,
  Field,
  IconButton,
  Input,
  Segmented,
} from "~/components/ui";
import { move } from "~/lib/cv";
import { short } from "~/lib/dates";
import { newId } from "~/lib/ids";
import { letterFromApplication } from "~/lib/letter";
import type { Application, LetterDoc } from "~/lib/types";
import type { ReusableParagraph } from "./editor";

type Update = (
  change: (doc: LetterDoc) => LetterDoc,
  coalesce?: string,
) => void;

export function insertParagraph(
  doc: LetterDoc,
  text: string,
  afterId?: string | null,
): LetterDoc {
  const paragraphs = [...doc.paragraphs];
  // Replace a single empty paragraph rather than adding after it.
  if (paragraphs.length === 1 && !paragraphs[0].text.trim())
    return { ...doc, paragraphs: [{ id: paragraphs[0].id, text }] };
  const at = afterId
    ? paragraphs.findIndex((p) => p.id === afterId) + 1
    : paragraphs.length;
  paragraphs.splice(at > 0 ? at : paragraphs.length, 0, { id: newId(), text });
  return { ...doc, paragraphs };
}

function ParagraphRow({
  index,
  text,
  handle,
  readOnly,
  onOpen,
  onRemove,
  active,
}: {
  index: number;
  text: string;
  handle: HandleProps;
  readOnly: boolean;
  onOpen: () => void;
  onRemove: () => void;
  active: boolean;
}) {
  return (
    <div
      className={cn(
        "group/row flex items-start gap-1.5 rounded-md px-1 py-1.5 transition-colors",
        active ? "bg-accent-soft" : "hover:bg-hover",
      )}
    >
      {readOnly ? (
        <span className="w-4" />
      ) : (
        <span
          {...handle}
          title="Glisser pour déplacer"
          className="mt-0.5 flex h-5 w-4 shrink-0 cursor-grab touch-none items-center justify-center text-ink-3 opacity-0 group-hover/row:opacity-100"
        >
          <Icon name="grip" size="sm" />
        </span>
      )}
      <span className="mt-px w-4 shrink-0 text-right text-xs text-ink-3 tabular-nums">
        {index + 1}
      </span>
      <button
        type="button"
        onClick={onOpen}
        className="line-clamp-2 min-w-0 flex-1 text-left text-sm text-ink-2"
      >
        {text || <em className="text-ink-3">Paragraphe vide</em>}
      </button>
      {!readOnly && (
        <IconButton
          icon="x"
          label="Retirer ce paragraphe"
          size="sm"
          className="-my-1 opacity-0 group-hover/row:opacity-100"
          onClick={onRemove}
        />
      )}
    </div>
  );
}

export function LetterPanel({
  doc,
  update,
  readOnly,
  application,
  paragraphs,
  selected,
}: {
  doc: LetterDoc;
  update: Update;
  readOnly: boolean;
  application: Application | null;
  paragraphs: ReusableParagraph[];
  selected: string | null;
}) {
  const [tab, setTab] = useState<"plan" | "reuse">("plan");
  const [query, setQuery] = useState("");
  const selectedId = selected?.startsWith("p:") ? selected.slice(2) : null;

  const library = useMemo(() => {
    const q = query.trim().toLowerCase();
    return paragraphs
      .filter(
        (p) =>
          !q ||
          p.text.toLowerCase().includes(q) ||
          p.from.toLowerCase().includes(q),
      )
      .sort(
        (a, b) => Number(b.lang === doc.lang) - Number(a.lang === doc.lang),
      );
  }, [paragraphs, query, doc.lang]);

  const used = new Set(doc.paragraphs.map((p) => p.text.trim()));

  return (
    <div className="flex flex-col">
      {!readOnly && (
        <div className="sticky top-0 z-10 border-b border-line bg-surface px-3 py-2.5">
          <Segmented
            value={tab}
            onChange={setTab}
            className="w-full [&>button]:flex-1"
            options={[
              { value: "plan", label: "La lettre" },
              { value: "reuse", label: `Réutiliser · ${paragraphs.length}` },
            ]}
          />
        </div>
      )}

      {tab === "plan" || readOnly ? (
        <div className="flex flex-col gap-5 p-4">
          <div className="grid grid-cols-[1fr_9.5rem] gap-2">
            <Field label="Lieu">
              <Input
                value={doc.place}
                disabled={readOnly}
                onChange={(e) =>
                  update((d) => ({ ...d, place: e.target.value }), "place")
                }
              />
            </Field>
            <Field label="Date">
              {readOnly ? (
                <Input value={short(doc.date)} disabled />
              ) : (
                <DateField
                  value={doc.date}
                  prefer="near"
                  onChange={(date) => update((d) => ({ ...d, date }))}
                />
              )}
            </Field>
          </div>

          {application && !readOnly && (
            <div className="rounded-lg bg-sunken px-3 py-2.5 text-sm">
              <div className="text-ink-2">
                Pour{" "}
                <strong className="font-medium text-ink">
                  {application.company}
                </strong>
                {application.position && ` · ${application.position}`}
              </div>
              <button
                type="button"
                className="mt-1 inline-flex items-center gap-1 font-medium text-accent hover:underline"
                onClick={() => {
                  update((d) => ({
                    ...d,
                    ...letterFromApplication(application, d.lang),
                  }));
                  toast(
                    "Destinataire, objet et formule repris de la candidature",
                  );
                }}
              >
                <Icon name="restore" size="sm" />
                Reprendre destinataire, objet et formule
              </button>
            </div>
          )}

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-sm font-medium text-ink-2">
                Paragraphes · {doc.paragraphs.length}
              </span>
            </div>
            <SortableList
              items={doc.paragraphs}
              getId={(p) => p.id}
              disabled={readOnly}
              onMove={(from, to) =>
                update((d) => ({
                  ...d,
                  paragraphs: move(d.paragraphs, from, to),
                }))
              }
            >
              {(paragraph, handle) => (
                <ParagraphRow
                  index={doc.paragraphs.indexOf(paragraph)}
                  text={paragraph.text}
                  handle={handle}
                  readOnly={readOnly}
                  active={selectedId === paragraph.id}
                  onOpen={() => focusField(`p:${paragraph.id}`)}
                  onRemove={() =>
                    update((d) => ({
                      ...d,
                      paragraphs:
                        d.paragraphs.length > 1
                          ? d.paragraphs.filter((p) => p.id !== paragraph.id)
                          : [{ id: newId(), text: "" }],
                    }))
                  }
                />
              )}
            </SortableList>
            {!readOnly && (
              <div className="mt-1 flex gap-1">
                <Button
                  size="sm"
                  variant="ghost"
                  icon="plus"
                  onClick={() => {
                    const id = newId();
                    update((d) => ({
                      ...d,
                      paragraphs: [...d.paragraphs, { id, text: "" }],
                    }));
                    focusField(`p:${id}`);
                  }}
                >
                  Paragraphe
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  icon="copy"
                  onClick={() => setTab("reuse")}
                >
                  Réutiliser
                </Button>
              </div>
            )}
          </div>

          <Checkbox
            checked={doc.showPhone}
            disabled={readOnly}
            onChange={(showPhone) => update((d) => ({ ...d, showPhone }))}
            label="Téléphone dans l'en-tête"
          />
        </div>
      ) : (
        <div className="flex flex-col gap-3 p-4">
          <div className="relative">
            <Icon
              name="search"
              size="sm"
              className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-ink-3"
            />
            <Input
              autoFocus
              value={query}
              placeholder="Chercher : stage, Java, motivation…"
              className="w-full pl-8"
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <p className="text-sm text-ink-3">
            {selectedId
              ? "Insérés après le paragraphe sélectionné sur la page."
              : "Insérés à la fin de la lettre."}
          </p>
          {library.length === 0 && (
            <p className="py-6 text-center text-ink-3">
              {paragraphs.length
                ? "Aucun paragraphe ne correspond."
                : "Vos lettres précédentes apparaîtront ici."}
            </p>
          )}
          {library.map((p) => {
            const already = used.has(p.text);
            return (
              <div
                key={p.text}
                className="group rounded-lg border border-line bg-surface p-3 transition-colors hover:border-line-strong"
              >
                <p className="line-clamp-5 text-sm leading-relaxed text-ink-2">
                  {p.text}
                </p>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <span className="truncate text-xs text-ink-3">
                    {p.from}
                    {p.lang !== doc.lang &&
                      ` · ${p.lang === "fr" ? "français" : "anglais"}`}
                  </span>
                  <Button
                    size="sm"
                    variant={already ? "ghost" : "secondary"}
                    icon={already ? "check" : "plus"}
                    disabled={already}
                    onClick={() => {
                      update((d) => insertParagraph(d, p.text, selectedId));
                      toast("Paragraphe ajouté : adaptez-le à cette offre");
                    }}
                  >
                    {already ? "Déjà dans la lettre" : "Insérer"}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
