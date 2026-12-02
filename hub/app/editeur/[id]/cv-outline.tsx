"use client";
/**
 * The CV's plan: what is on the page and in which order. Tick to include,
 * drag the handle to reorder. Entries the CV does not use are listed,
 * unticked, under the others.
 */
import { useEffect, useState } from "react";
import type { Profile } from "@/content/types";
import { cn } from "@/lib/cn";
import { focusField } from "~/components/editable";
import { Icon } from "~/components/icons";
import { type HandleProps, SortableList } from "~/components/sortable";
import { Checkbox } from "~/components/ui";
import {
  bulletKey,
  cvEdit,
  type OutlineEntry,
  type OutlineSection,
  outline,
} from "~/lib/cv";
import { newId } from "~/lib/ids";
import { sectionNames } from "~/lib/labels";
import type { CvDoc, Lang } from "~/lib/types";

type Update = (change: (doc: CvDoc) => CvDoc, coalesce?: string) => void;

function Handle({
  handle,
  disabled,
}: {
  handle: HandleProps;
  disabled?: boolean;
}) {
  if (disabled) return <span className="w-4 shrink-0" />;
  return (
    <span
      {...handle}
      title="Glisser pour déplacer"
      className="flex h-6 w-4 shrink-0 cursor-grab touch-none items-center justify-center rounded text-ink-3 opacity-0 transition-opacity group-hover/row:opacity-100 hover:text-ink active:cursor-grabbing"
    >
      <Icon name="grip" size="sm" />
    </span>
  );
}

function scrollToBlock(block: string) {
  document
    .querySelector(`.paper [data-block="${CSS.escape(block)}"]`)
    ?.scrollIntoView({ behavior: "smooth", block: "center" });
}

export function CvOutline({
  doc,
  profile,
  lang,
  update,
  readOnly,
  selected,
  setHighlight,
  overflowing,
}: {
  doc: CvDoc;
  profile: Profile;
  lang: Lang;
  update: Update;
  readOnly: boolean;
  selected: string | null;
  setHighlight: (block: string | null) => void;
  overflowing: string[];
}) {
  const sections = outline(doc, profile, lang);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const toggleOpen = (key: string) =>
    setOpen((s) => {
      const next = new Set(s);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  // The entry being edited on the page opens in the plan.
  useEffect(() => {
    if (!selected?.includes(":") || selected.startsWith("section:")) return;
    setOpen((s) => (s.has(selected) ? s : new Set(s).add(selected)));
    const row = document.querySelector(`[data-row="${CSS.escape(selected)}"]`);
    row?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [selected]);

  return (
    <div className="flex flex-col gap-1 p-3">
      <SortableList
        items={sections}
        getId={(s) => s.kind}
        disabled={readOnly}
        onMove={(from, to) => update((d) => cvEdit.moveSection(d, from, to))}
      >
        {(section, handle) => (
          <SectionRow
            section={section}
            handle={handle}
            profile={profile}
            lang={lang}
            update={update}
            readOnly={readOnly}
            open={open}
            toggleOpen={toggleOpen}
            selected={selected}
            setHighlight={setHighlight}
            overflowing={overflowing}
          />
        )}
      </SortableList>
    </div>
  );
}

function SectionRow({
  section,
  handle,
  profile,
  lang,
  update,
  readOnly,
  open,
  toggleOpen,
  selected,
  setHighlight,
  overflowing,
}: {
  section: OutlineSection;
  handle: HandleProps;
  profile: Profile;
  lang: Lang;
  update: Update;
  readOnly: boolean;
  open: Set<string>;
  toggleOpen: (key: string) => void;
  selected: string | null;
  setHighlight: (block: string | null) => void;
  overflowing: string[];
}) {
  const kind = section.kind;
  const key = `section:${kind}`;
  const collapsed = open.has(key);
  const included = section.entries.filter((e) => e.included);
  const others = section.entries.filter((e) => !e.included);
  return (
    <div className={cn("rounded-lg", section.on ? "" : "opacity-70")}>
      <div className="group/row flex h-9 items-center gap-1.5 rounded-md px-1 hover:bg-hover">
        <Handle handle={handle} disabled={readOnly} />
        <Checkbox
          checked={section.on}
          disabled={readOnly}
          onChange={() => update((d) => cvEdit.toggleSection(d, kind))}
        />
        <button
          type="button"
          onClick={() => (section.on ? toggleOpen(key) : undefined)}
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left font-semibold"
        >
          <span className="truncate">{sectionNames[kind]}</span>
          {section.entries.length > 0 && (
            <span className="text-xs font-normal text-ink-3 tabular-nums">
              {included.length}/{section.entries.length}
            </span>
          )}
        </button>
        {section.on && section.entries.length > 0 && (
          <button
            type="button"
            aria-label={collapsed ? "Déplier" : "Replier"}
            onClick={() => toggleOpen(key)}
            className="flex size-6 items-center justify-center rounded text-ink-3 hover:text-ink"
          >
            <Icon name={collapsed ? "chevronRight" : "chevronDown"} size="sm" />
          </button>
        )}
      </div>
      {section.on && kind === "summary" && (
        <p className="mb-2 ml-11 text-sm text-ink-3">
          Votre présentation. Adaptez-la sur la page pour cette offre.
        </p>
      )}
      {section.on && !collapsed && section.entries.length > 0 && (
        <div className="mb-2 ml-5 border-l border-line pl-1.5">
          <SortableList
            items={included}
            getId={(e) => e.id}
            disabled={readOnly}
            onMove={(from, to) =>
              update((d) => cvEdit.moveEntry(d, kind, from, to, profile))
            }
          >
            {(entry, entryHandle) => (
              <EntryRow
                kind={kind}
                entry={entry}
                handle={entryHandle}
                profile={profile}
                lang={lang}
                update={update}
                readOnly={readOnly}
                expanded={open.has(`${kind}:${entry.id}`)}
                toggle={() => toggleOpen(`${kind}:${entry.id}`)}
                selected={selected === `${kind}:${entry.id}`}
                setHighlight={setHighlight}
                over={overflowing.includes(`${kind}:${entry.id}`)}
              />
            )}
          </SortableList>
          {others.map((entry) => (
            <div
              key={entry.id}
              className="group/row flex h-8 items-center gap-1.5 rounded-md px-1 text-ink-3 hover:bg-hover hover:text-ink-2"
            >
              <span className="w-4 shrink-0" />
              <Checkbox
                checked={false}
                disabled={readOnly}
                onChange={() =>
                  update((d) => cvEdit.toggleEntry(d, kind, entry.id, profile))
                }
              />
              <span className="min-w-0 flex-1 truncate">
                {entry.label}
                {entry.sub && (
                  <span className="text-ink-3"> · {entry.sub}</span>
                )}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function EntryRow({
  kind,
  entry,
  handle,
  profile,
  lang,
  update,
  readOnly,
  expanded,
  toggle,
  selected,
  setHighlight,
  over,
}: {
  kind: OutlineSection["kind"];
  entry: OutlineEntry;
  handle: HandleProps;
  profile: Profile;
  lang: Lang;
  update: Update;
  readOnly: boolean;
  expanded: boolean;
  toggle: () => void;
  selected: boolean;
  setHighlight: (block: string | null) => void;
  over: boolean;
}) {
  const block = `${kind}:${entry.id}`;
  const included = entry.bullets.filter((b) => b.included);
  const excluded = entry.bullets.filter((b) => !b.included);
  const hasDetails = entry.bullets.length > 0 || entry.lines.length > 0;
  const addBullet = () => {
    const id = `x-${newId()}`;
    update((d) => cvEdit.addBullet(d, kind, entry.id, profile, lang, id));
    focusField(bulletKey(kind, entry.id, id));
  };
  return (
    <div data-row={block}>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: hovering a row only highlights its block on the page */}
      <div
        className={cn(
          "group/row flex min-h-8 items-center gap-1.5 rounded-md px-1 transition-colors",
          selected ? "bg-accent-soft" : "hover:bg-hover",
        )}
        onMouseEnter={() => setHighlight(block)}
        onMouseLeave={() => setHighlight(null)}
      >
        <Handle handle={handle} disabled={readOnly} />
        <Checkbox
          checked
          disabled={readOnly}
          onChange={() =>
            update((d) => cvEdit.toggleEntry(d, kind, entry.id, profile))
          }
        />
        <button
          type="button"
          onClick={() => {
            scrollToBlock(block);
            if (hasDetails && !expanded) toggle();
          }}
          className="min-w-0 flex-1 truncate py-1 text-left"
          title={entry.sub ? `${entry.label} · ${entry.sub}` : entry.label}
        >
          {entry.label}
          {entry.sub && <span className="text-ink-3"> · {entry.sub}</span>}
        </button>
        {over && (
          <span
            title="Dépasse de la page"
            className="size-2 shrink-0 rounded-full bg-red"
          />
        )}
        {hasDetails && (
          <button
            type="button"
            aria-label={expanded ? "Replier" : "Déplier"}
            onClick={toggle}
            className="flex size-6 shrink-0 items-center justify-center rounded text-ink-3 hover:text-ink"
          >
            <Icon name={expanded ? "chevronDown" : "chevronRight"} size="sm" />
          </button>
        )}
      </div>
      {expanded && (
        <div className="mb-1.5 ml-5.5 pl-2">
          {entry.lines.length > 0 && (
            <div className="my-1.5 flex flex-wrap gap-1">
              {entry.lines.map((line) => (
                <button
                  key={line.line}
                  type="button"
                  disabled={readOnly}
                  onClick={() =>
                    update((d) =>
                      cvEdit.toggleLine(d, kind, entry.id, line.line, profile),
                    )
                  }
                  className={cn(
                    "h-6 rounded-full border px-2 text-xs transition-colors",
                    line.hidden
                      ? "border-dashed border-line-strong text-ink-3 line-through"
                      : "border-line bg-surface text-ink-2 hover:border-line-strong",
                  )}
                  title={
                    line.hidden ? "Afficher cette ligne" : "Masquer cette ligne"
                  }
                >
                  {line.label}
                </button>
              ))}
            </div>
          )}
          <SortableList
            items={included}
            getId={(b) => b.id}
            disabled={readOnly}
            onMove={(from, to) =>
              update((d) =>
                cvEdit.moveBullet(d, kind, entry.id, from, to, profile),
              )
            }
          >
            {(bullet, bulletHandle) => (
              <div className="group/row flex items-start gap-1.5 rounded-md px-1 py-1 hover:bg-hover">
                <Handle handle={bulletHandle} disabled={readOnly} />
                <Checkbox
                  checked
                  disabled={readOnly}
                  className="mt-0.5"
                  onChange={() =>
                    update((d) =>
                      cvEdit.removeBullet(
                        d,
                        kind,
                        entry.id,
                        bullet.id,
                        profile,
                      ),
                    )
                  }
                />
                <button
                  type="button"
                  onClick={() =>
                    focusField(bulletKey(kind, entry.id, bullet.id))
                  }
                  className="line-clamp-2 min-w-0 flex-1 text-left text-sm text-ink-2"
                >
                  {bullet.label || <em className="text-ink-3">Point vide</em>}
                </button>
                {(bullet.local || bullet.adapted) && (
                  <span
                    title={
                      bullet.local
                        ? "Existe seulement dans ce CV"
                        : "Texte adapté pour ce CV"
                    }
                    className={cn(
                      "mt-1 shrink-0 rounded px-1 text-2xs font-semibold",
                      bullet.local
                        ? "bg-violet-soft text-violet"
                        : "bg-accent-soft text-accent",
                    )}
                  >
                    {bullet.local ? "CV" : "adapté"}
                  </span>
                )}
              </div>
            )}
          </SortableList>
          {excluded.map((bullet) => (
            <div
              key={bullet.id}
              className="flex items-start gap-1.5 rounded-md px-1 py-1 text-ink-3 hover:bg-hover"
            >
              <span className="w-4 shrink-0" />
              <Checkbox
                checked={false}
                disabled={readOnly}
                className="mt-0.5"
                onChange={() =>
                  update((d) =>
                    cvEdit.toggleBullet(d, kind, entry.id, bullet.id, profile),
                  )
                }
              />
              <span className="line-clamp-2 min-w-0 flex-1 text-sm">
                {bullet.label}
              </span>
            </div>
          ))}
          {!readOnly && kind !== "skills" && (
            <button
              type="button"
              onClick={addBullet}
              className="mt-0.5 ml-6 flex h-7 items-center gap-1.5 rounded-md px-1.5 text-sm text-ink-3 transition-colors hover:bg-hover hover:text-ink"
            >
              <Icon name="plus" size="sm" />
              Ajouter un point (ce CV seulement)
            </button>
          )}
        </div>
      )}
    </div>
  );
}
