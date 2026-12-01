"use client";

import {
  CV_SECTIONS,
  type CvBullet,
  type CvEntry,
  type CvSectionId,
  type CvSpec,
  type CvVariant,
  type Highlight,
  type Localized,
  localize,
  type Profile,
  resolveCv,
  type Text,
} from "@portfolio/content";
import { Badge, Button, buttonVariants, cn, useToast } from "@portfolio/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import {
  deleteDocumentAction,
  duplicateDocumentAction,
  saveDocumentAction,
  saveVariantsAction,
} from "@/actions/documents";
import { control, SaveIndicator, useAutosave } from "@/components/ui";
import type { PrivateDetails } from "@/documents/engine/types";
import {
  A4PreviewFrame,
  CvTemplate,
  getLabels,
  type PageFitState,
} from "@/documents/templates";
import type { Language } from "@/server/enums";
import { LocalizedInput } from "./fields";
import { move, SortableList } from "./sortable";
import { useHistory } from "./use-history";

const SECTION_LABEL: Record<CvSectionId, string> = {
  experience: "Expérience",
  projects: "Projets",
  education: "Formation",
  skills: "Compétences",
};

const fr = (text: Text | undefined) =>
  text === undefined ? "" : typeof text === "string" ? text : text.fr;
const asStrings = (text: Text | undefined): Localized =>
  text === undefined
    ? { fr: "", en: "" }
    : typeof text === "string"
      ? { fr: text, en: text }
      : text;

type MasterEntry = {
  id: string;
  title: string;
  summary?: Text;
  highlights?: Highlight[];
};

function masterEntries(master: Profile, section: CvSectionId): MasterEntry[] {
  switch (section) {
    case "experience":
      return master.experience.map((e) => ({
        id: e.id,
        title: `${fr(e.role)} · ${fr(e.organization)}`,
        summary: e.summary,
        highlights: e.highlights,
      }));
    case "projects":
      return master.projects.map((p) => ({
        id: p.id,
        title: fr(p.name),
        summary: p.summary,
        highlights: p.highlights,
      }));
    case "education":
      return master.education.map((e) => ({
        id: e.id,
        title: `${fr(e.degree)} · ${e.school}`,
        summary: e.summary,
      }));
    case "skills":
      return master.skills.map((g) => ({ id: g.id, title: fr(g.name) }));
  }
}

/** What a tailored CV changes compared with the variant it started from. */
export function diffSpecs(
  master: Profile,
  base: CvSpec,
  spec: CvSpec,
): string[] {
  const out: string[] = [];
  if (JSON.stringify(base.headline) !== JSON.stringify(spec.headline))
    out.push(
      spec.headline
        ? `Titre : « ${spec.headline.fr} »`
        : "Titre du profil rétabli",
    );
  const ids = (s: CvSpec) => s.sections.map((x) => x.id);
  for (const id of CV_SECTIONS) {
    const a = base.sections.find((s) => s.id === id);
    const b = spec.sections.find((s) => s.id === id);
    const name = SECTION_LABEL[id];
    if (a && !b) out.push(`${name} : section retirée`);
    if (!a && b) out.push(`${name} : section ajoutée`);
    if (!a || !b) continue;
    const titles = new Map(masterEntries(master, id).map((e) => [e.id, e]));
    const label = (eid: string) => titles.get(eid)?.title ?? eid;
    for (const e of b.entries)
      if (!a.entries.some((x) => x.id === e.id))
        out.push(`${name} : « ${label(e.id)} » ajouté`);
    for (const e of a.entries)
      if (!b.entries.some((x) => x.id === e.id))
        out.push(`${name} : « ${label(e.id)} » retiré`);
    const common = (s: CvEntry[], t: CvEntry[]) =>
      s
        .filter((e) => t.some((x) => x.id === e.id))
        .map((e) => e.id)
        .join();
    if (common(a.entries, b.entries) !== common(b.entries, a.entries))
      out.push(`${name} : ordre changé`);
    for (const e of b.entries) {
      const before = a.entries.find((x) => x.id === e.id);
      if (!before) continue;
      if (JSON.stringify(before.summary) !== JSON.stringify(e.summary))
        out.push(
          `« ${label(e.id)} » : ${e.summary === null ? "résumé masqué" : e.summary ? "résumé reformulé" : "résumé du profil"}`,
        );
      const master: CvBullet[] =
        titles.get(e.id)?.highlights?.map((h) => ({ id: h.id })) ?? [];
      const bb = before.bullets ?? master;
      const eb = e.bullets ?? master;
      const added = eb.filter((x) => !bb.some((y) => y.id === x.id)).length;
      const removed = bb.filter((x) => !eb.some((y) => y.id === x.id)).length;
      const reworded = eb.filter((x) => {
        const y = bb.find((z) => z.id === x.id);
        return y && JSON.stringify(x.text) !== JSON.stringify(y.text);
      }).length;
      const parts = [
        added && `${added} puce(s) ajoutée(s)`,
        removed && `${removed} puce(s) retirée(s)`,
        reworded && `${reworded} puce(s) reformulée(s)`,
      ].filter(Boolean);
      if (parts.length) out.push(`« ${label(e.id)} » : ${parts.join(", ")}`);
      else if (eb.map((x) => x.id).join() !== bb.map((x) => x.id).join())
        out.push(`« ${label(e.id)} » : ordre des puces changé`);
    }
  }
  if (
    ids(base)
      .filter((x) => ids(spec).includes(x))
      .join() !==
    ids(spec)
      .filter((x) => ids(base).includes(x))
      .join()
  )
    out.push("Ordre des sections changé");
  return out;
}

// ── Editor ───────────────────────────────────────────────────────────────

type Props = {
  master: Profile;
  details: PrivateDetails;
} & (
  | {
      mode: "variant";
      variants: CvVariant[];
      variantId: string;
      publicCvStale: boolean;
    }
  | {
      mode: "document";
      docId: number;
      applicationId: number | null;
      company: string | null;
      title: string;
      lang: Language;
      spec: CvSpec;
      baseVariant: string;
      base: { name: string; spec: CvSpec } | null;
      lockedAt: string | null;
    }
);

export function CvEditor(props: Props) {
  const router = useRouter();
  const toast = useToast();
  const [, start] = useTransition();
  const variant =
    props.mode === "variant"
      ? props.variants.find((v) => v.id === props.variantId)
      : undefined;
  const locked = props.mode === "document" && Boolean(props.lockedAt);

  const initial = useMemo(() => {
    if (props.mode === "variant" && variant) {
      const { id, name, fileName, publish, ...spec } = variant;
      return {
        spec: spec as CvSpec,
        meta: { title: fileName, name, publish, id },
      };
    }
    if (props.mode === "document")
      return {
        spec: props.spec,
        meta: { title: props.title, name: "", publish: false, id: "" },
      };
    throw new Error("variant not found");
  }, [props, variant]);

  const history = useHistory(initial);
  const { spec, meta } = history.value;
  const [lang, setLang] = useState<Language>(
    props.mode === "document" ? props.lang : "fr",
  );
  const [fit, setFit] = useState<PageFitState | null>(null);
  const [scale, setScale] = useState(0.72);
  const setSpec = (fn: (s: CvSpec) => CvSpec, group?: string) =>
    history.set((v) => ({ ...v, spec: fn(v.spec) }), group);

  const { state } = useAutosave(
    { spec, meta, lang },
    async (v) => {
      if (locked) return { ok: true as const, data: null };
      if (props.mode === "document")
        return saveDocumentAction(props.docId, {
          title: v.meta.title,
          lang: v.lang,
          content: { baseVariant: props.baseVariant, spec: v.spec },
        });
      const next = props.variants.map((x) =>
        x.id === props.variantId
          ? {
              ...v.spec,
              id: x.id,
              name: v.meta.name,
              fileName: v.meta.title,
              publish: x.publish,
            }
          : x,
      );
      return saveVariantsAction(next);
    },
    { delay: 800 },
  );

  const resolved = useMemo(() => {
    const { profile, sections } = resolveCv(props.master, spec);
    return { profile: localize(profile, lang), sections };
  }, [props.master, spec, lang]);

  const diff = useMemo(
    () =>
      props.mode === "document" && props.base
        ? diffSpecs(props.master, props.base.spec, spec)
        : [],
    [props, spec],
  );

  const absent = CV_SECTIONS.filter(
    (id) => !spec.sections.some((s) => s.id === id),
  );
  const pdfHref =
    props.mode === "document"
      ? `/api/documents/${props.docId}`
      : `/api/variants/${props.variantId}?lang=${lang}`;

  const run = (
    fn: () => Promise<{ ok: boolean; error?: string; data?: unknown }>,
    then?: (d: unknown) => void,
  ) =>
    start(async () => {
      const res = await fn();
      if (!res.ok)
        return toast.push({ message: res.error ?? "Erreur", tone: "danger" });
      then?.(res.data);
      router.refresh();
    });

  return (
    <div className="-mx-6 -my-6 grid h-dvh grid-cols-[minmax(24rem,30rem)_1fr] lg:-mx-10">
      {/* Form */}
      <div className="flex min-h-0 flex-col border-r border-border">
        <div className="flex flex-col gap-2 border-b border-border p-4">
          <Link
            href={
              props.mode === "document" && props.applicationId
                ? `/applications/${props.applicationId}`
                : "/documents"
            }
            className="text-sm text-muted-foreground hover:text-foreground"
          >
            ←{" "}
            {props.mode === "document"
              ? (props.company ?? "CV & lettres")
              : "CV & lettres"}
          </Link>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-xl font-bold">
              {props.mode === "variant" ? `CV ${meta.name}` : "CV adapté"}
            </h1>
            {props.mode === "variant" && variant?.publish && (
              <Badge tone="accent">Public (site web)</Badge>
            )}
            {locked && <Badge tone="success">Envoyé</Badge>}
            <span className="ml-auto">
              <SaveIndicator state={state} />
            </span>
          </div>
          {locked && (
            <p className="rounded-lg bg-surface px-3 py-2 text-sm">
              Envoyé le{" "}
              {new Date(
                props.mode === "document" ? (props.lockedAt ?? "") : "",
              ).toLocaleDateString("fr-BE")}{" "}
              : c'est la version figée.{" "}
              <button
                type="button"
                className="text-accent underline"
                onClick={() =>
                  run(
                    () =>
                      duplicateDocumentAction(
                        props.mode === "document" ? props.docId : 0,
                      ),
                    (d) =>
                      router.push(`/documents/${(d as { id: number }).id}`),
                  )
                }
              >
                Dupliquer pour modifier
              </button>
            </p>
          )}
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <label className="grid gap-1">
              <span className="text-xs font-semi text-muted-foreground">
                Nom du fichier PDF
              </span>
              <input
                value={meta.title}
                disabled={locked}
                onChange={(e) =>
                  history.set(
                    (v) => ({
                      ...v,
                      meta: { ...v.meta, title: e.target.value },
                    }),
                    "title",
                  )
                }
                className={control}
              />
            </label>
            <div className="grid gap-1">
              <span className="text-xs font-semi text-muted-foreground">
                {props.mode === "document" ? "Langue" : "Aperçu"}
              </span>
              <div className="flex rounded-lg border border-border p-0.5">
                {(["fr", "en"] as const).map((l) => (
                  <button
                    key={l}
                    type="button"
                    disabled={locked}
                    aria-pressed={lang === l}
                    onClick={() => setLang(l)}
                    className={cn(
                      "rounded-md px-2.5 py-1 text-xs font-semi uppercase",
                      lang === l ? "bg-surface-hover" : "text-muted-foreground",
                    )}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>
          </div>
          {props.mode === "variant" && (
            <label className="grid gap-1">
              <span className="text-xs font-semi text-muted-foreground">
                Nom de la variante
              </span>
              <input
                value={meta.name}
                onChange={(e) =>
                  history.set(
                    (v) => ({
                      ...v,
                      meta: { ...v.meta, name: e.target.value },
                    }),
                    "name",
                  )
                }
                className={control}
              />
            </label>
          )}
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              size="sm"
              variant="ghost"
              disabled={!history.canUndo || locked}
              onClick={history.undo}
              title="Annuler (Ctrl+Z)"
            >
              ↶ Annuler
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={!history.canRedo || locked}
              onClick={history.redo}
              title="Rétablir (Ctrl+Y)"
            >
              ↷ Rétablir
            </Button>
            <a
              href={pdfHref}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonVariants({ size: "sm", className: "ml-auto" })}
            >
              PDF
            </a>
            {props.mode === "variant" && (
              <VariantActions {...props} run={run} />
            )}
            {props.mode === "document" && !locked && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  run(
                    () => deleteDocumentAction(props.docId),
                    () =>
                      router.push(
                        props.applicationId
                          ? `/applications/${props.applicationId}`
                          : "/documents",
                      ),
                  )
                }
              >
                Supprimer
              </Button>
            )}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {props.mode === "document" && props.base && (
            <details
              className="mb-4 rounded-lg border border-border px-3 py-2 text-sm"
              open={diff.length > 0}
            >
              <summary className="cursor-pointer font-semi">
                Différences avec « {props.base.name} » :{" "}
                {diff.length || "aucune"}
              </summary>
              <ul className="mt-2 list-disc pl-5 text-muted-foreground">
                {diff.map((d) => (
                  <li key={d}>{d}</li>
                ))}
              </ul>
            </details>
          )}

          <fieldset disabled={locked} className="flex min-w-0 flex-col gap-4">
            <div>
              <label className="mb-1 flex items-center gap-2 text-sm font-semi">
                <input
                  type="checkbox"
                  checked={Boolean(spec.headline)}
                  onChange={(e) =>
                    setSpec((s) => ({
                      ...s,
                      headline: e.target.checked
                        ? asStrings(props.master.headline)
                        : undefined,
                    }))
                  }
                />
                Titre propre à ce CV
              </label>
              {spec.headline && (
                <LocalizedInput
                  label="Titre"
                  value={spec.headline}
                  onChange={(v, g) =>
                    setSpec((s) => ({ ...s, headline: v }), g)
                  }
                />
              )}
            </div>

            <SortableList
              label="Sections"
              disabled={locked}
              items={spec.sections}
              getKey={(s) => s.id}
              onMove={(from, to) =>
                setSpec((s) => ({ ...s, sections: move(s.sections, from, to) }))
              }
              renderItem={(section) => (
                <SectionEditor
                  section={section.id}
                  entries={section.entries}
                  master={props.master}
                  onChange={(entries, group) =>
                    setSpec(
                      (s) => ({
                        ...s,
                        sections: s.sections.map((x) =>
                          x.id === section.id ? { ...x, entries } : x,
                        ),
                      }),
                      group,
                    )
                  }
                  onRemove={() =>
                    setSpec((s) => ({
                      ...s,
                      sections: s.sections.filter((x) => x.id !== section.id),
                    }))
                  }
                />
              )}
            />
            {absent.length > 0 && (
              <div className="flex flex-wrap gap-2 text-sm">
                {absent.map((id) => (
                  <Button
                    key={id}
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      setSpec((s) => ({
                        ...s,
                        sections: [...s.sections, { id, entries: [] }],
                      }))
                    }
                  >
                    + Section {SECTION_LABEL[id]}
                  </Button>
                ))}
              </div>
            )}
          </fieldset>
        </div>
      </div>

      {/* Preview */}
      <div className="flex min-h-0 flex-col bg-surface">
        <div className="flex items-center gap-3 border-b border-border px-4 py-2 text-sm">
          {fit &&
            (fit.fitsOnePage ? (
              <Badge tone="success" data-testid="page-fit">
                Tient sur une page ({Math.round(fit.usedRatio * 100)} %)
              </Badge>
            ) : (
              <Badge tone="danger" data-testid="page-fit">
                Dépasse d'une page de {Math.ceil(fit.overflowPx / 16)} ligne(s)
              </Badge>
            ))}
          {fit &&
            !fit.fitsOnePage &&
            fit.overflowing &&
            fit.overflowing.length > 0 && (
              <span className="truncate text-xs text-danger">
                Hors page : {fit.overflowing.join(" · ")}
              </span>
            )}
          <select
            aria-label="Zoom"
            value={scale}
            onChange={(e) => setScale(Number(e.target.value))}
            className={cn(control, "ml-auto w-auto")}
          >
            {[0.55, 0.72, 0.9, 1].map((z) => (
              <option key={z} value={z}>
                {Math.round(z * 100)} %
              </option>
            ))}
          </select>
        </div>
        <div className="min-h-0 flex-1 overflow-auto p-6">
          <div className="mx-auto w-fit">
            <A4PreviewFrame preset="cv" scale={scale} onFitChange={setFit}>
              <CvTemplate
                profile={resolved.profile}
                locale={lang}
                labels={getLabels(lang)}
                details={props.details}
                sections={resolved.sections}
              />
            </A4PreviewFrame>
          </div>
        </div>
      </div>
    </div>
  );
}

function VariantActions(
  props: Extract<Props, { mode: "variant" }> & {
    run: (
      fn: () => Promise<{ ok: boolean; error?: string }>,
      then?: (d: unknown) => void,
    ) => void;
  },
) {
  const router = useRouter();
  const variant = props.variants.find((v) => v.id === props.variantId);
  if (!variant) return null;
  const copyId = () => {
    let n = 2;
    while (props.variants.some((v) => v.id === `${variant.id}-${n}`)) n++;
    return `${variant.id}-${n}`;
  };
  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        onClick={() => {
          const id = copyId();
          props.run(
            () =>
              saveVariantsAction([
                ...props.variants,
                {
                  ...structuredClone(variant),
                  id,
                  name: `${variant.name} (copie)`,
                  fileName: `${variant.fileName}_${id.split("-").pop()}`,
                  publish: false,
                },
              ]),
            () => router.push(`/documents/variants/${id}`),
          );
        }}
      >
        Dupliquer
      </Button>
      {!variant.publish && (
        <>
          <Button
            size="sm"
            variant="ghost"
            title="Le CV public du site web sera généré à partir de cette variante"
            onClick={() =>
              props.run(() =>
                saveVariantsAction(
                  props.variants.map((v) => ({
                    ...v,
                    publish: v.id === variant.id,
                  })),
                ),
              )
            }
          >
            Rendre public
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              props.run(
                () =>
                  saveVariantsAction(
                    props.variants.filter((v) => v.id !== variant.id),
                  ),
                () => router.push("/documents"),
              )
            }
          >
            Supprimer
          </Button>
        </>
      )}
    </>
  );
}

// ── Sections and entries ─────────────────────────────────────────────────

function SectionEditor({
  section,
  entries,
  master,
  onChange,
  onRemove,
}: {
  section: CvSectionId;
  entries: CvEntry[];
  master: Profile;
  onChange: (entries: CvEntry[], group?: string) => void;
  onRemove: () => void;
}) {
  const all = masterEntries(master, section);
  const excluded = all.filter((m) => !entries.some((e) => e.id === m.id));
  return (
    <div className="rounded-lg border border-border bg-background p-3">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-sm font-semi">{SECTION_LABEL[section]}</h2>
        <button
          type="button"
          onClick={onRemove}
          className="text-xs text-muted-foreground hover:text-danger"
        >
          Retirer la section
        </button>
      </div>
      <SortableList
        label={SECTION_LABEL[section]}
        items={entries}
        getKey={(e) => e.id}
        onMove={(from, to) => onChange(move(entries, from, to))}
        renderItem={(entry, index) => {
          const m = all.find((x) => x.id === entry.id);
          if (!m)
            return (
              <span className="text-sm text-danger">
                Élément « {entry.id} » introuvable dans le profil.
              </span>
            );
          return (
            <EntryEditor
              entry={entry}
              master={m}
              withText={section !== "skills"}
              onChange={(next, group) =>
                onChange(
                  entries.map((e, i) => (i === index ? next : e)),
                  group,
                )
              }
              onRemove={() => onChange(entries.filter((_, i) => i !== index))}
            />
          );
        }}
      />
      {excluded.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {excluded.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onChange([...entries, { id: m.id }])}
              className="rounded-md border border-dashed border-border px-2 py-0.5 text-xs text-muted-foreground hover:border-accent hover:text-foreground"
            >
              + {m.title}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function EntryEditor({
  entry,
  master,
  withText,
  onChange,
  onRemove,
}: {
  entry: CvEntry;
  master: MasterEntry;
  withText: boolean;
  onChange: (entry: CvEntry, group?: string) => void;
  onRemove: () => void;
}) {
  const [open, setOpen] = useState(false);
  const bullets: CvBullet[] =
    entry.bullets ?? master.highlights?.map((h) => ({ id: h.id })) ?? [];
  const masterBullet = (id: string) =>
    master.highlights?.find((h) => h.id === id);
  const excludedBullets = (master.highlights ?? []).filter(
    (h) => !bullets.some((b) => b.id === h.id),
  );
  const changes = [
    entry.summary === null && "résumé masqué",
    entry.summary && "résumé reformulé",
    entry.bullets && "puces choisies",
  ].filter(Boolean);
  const setBullets = (next: CvBullet[], group?: string) =>
    onChange({ ...entry, bullets: next }, group);

  return (
    <div className="rounded-md px-1 py-1 hover:bg-surface/60">
      <div className="flex items-center gap-2">
        {withText ? (
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            className="min-w-0 flex-1 truncate text-left text-sm"
          >
            <span className="mr-1 text-muted-foreground">
              {open ? "▾" : "▸"}
            </span>
            {master.title}
            {changes.length > 0 && (
              <span className="ml-2 text-xs text-accent">
                {changes.join(", ")}
              </span>
            )}
          </button>
        ) : (
          <span className="min-w-0 flex-1 truncate text-sm">
            {master.title}
          </span>
        )}
        <button
          type="button"
          aria-label={`Retirer ${master.title}`}
          onClick={onRemove}
          className="text-xs text-muted-foreground hover:text-danger"
        >
          Retirer
        </button>
      </div>
      {open && withText && (
        <div className="mt-2 flex flex-col gap-3 pl-4">
          {master.summary !== undefined || entry.summary ? (
            <div className="grid gap-1.5">
              <div className="flex gap-3 text-xs">
                <span className="font-semi text-muted-foreground">Résumé</span>
                {(["profile", "hidden", "custom"] as const).map((mode) => {
                  const current =
                    entry.summary === null
                      ? "hidden"
                      : entry.summary
                        ? "custom"
                        : "profile";
                  return (
                    <label key={mode} className="flex items-center gap-1">
                      <input
                        type="radio"
                        checked={current === mode}
                        onChange={() =>
                          onChange({
                            ...entry,
                            summary:
                              mode === "hidden"
                                ? null
                                : mode === "custom"
                                  ? asStrings(master.summary)
                                  : undefined,
                          })
                        }
                      />
                      {
                        {
                          profile: "du profil",
                          hidden: "masqué",
                          custom: "reformulé",
                        }[mode]
                      }
                    </label>
                  );
                })}
              </div>
              {entry.summary ? (
                <LocalizedInput
                  label="Résumé reformulé"
                  multiline
                  value={entry.summary}
                  onChange={(v, g) => onChange({ ...entry, summary: v }, g)}
                />
              ) : entry.summary === undefined && master.summary ? (
                <p className="text-xs text-muted-foreground">
                  {fr(master.summary)}
                </p>
              ) : null}
            </div>
          ) : null}
          {master.highlights?.length || entry.bullets?.length ? (
            <div className="grid gap-1.5">
              <span className="text-xs font-semi text-muted-foreground">
                Puces
              </span>
              <SortableList
                label="Puces"
                items={bullets}
                getKey={(b) => b.id}
                onMove={(from, to) => setBullets(move(bullets, from, to))}
                renderItem={(bullet, index) => {
                  const base = masterBullet(bullet.id);
                  return (
                    <div className="rounded-md border border-border p-2 text-xs">
                      {bullet.text ? (
                        <LocalizedInput
                          label={base ? "Reformulée" : "Puce propre à ce CV"}
                          multiline
                          value={bullet.text}
                          placeholder={base ? asStrings(base.text) : undefined}
                          onChange={(v, g) =>
                            setBullets(
                              bullets.map((b, i) =>
                                i === index ? { ...b, text: v } : b,
                              ),
                              g,
                            )
                          }
                        />
                      ) : (
                        <p>{base ? fr(base.text) : bullet.id}</p>
                      )}
                      <div className="mt-1 flex gap-3">
                        {base && (
                          <button
                            type="button"
                            className="text-muted-foreground hover:text-foreground"
                            onClick={() =>
                              setBullets(
                                bullets.map((b, i) =>
                                  i === index
                                    ? b.text
                                      ? { id: b.id }
                                      : { id: b.id, text: asStrings(base.text) }
                                    : b,
                                ),
                              )
                            }
                          >
                            {bullet.text ? "Texte du profil" : "Reformuler"}
                          </button>
                        )}
                        <button
                          type="button"
                          className="text-muted-foreground hover:text-danger"
                          onClick={() =>
                            setBullets(bullets.filter((_, i) => i !== index))
                          }
                        >
                          Retirer
                        </button>
                      </div>
                    </div>
                  );
                }}
              />
              <div className="flex flex-wrap gap-1.5">
                {excludedBullets.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    title={fr(h.text)}
                    onClick={() => setBullets([...bullets, { id: h.id }])}
                    className="max-w-full truncate rounded-md border border-dashed border-border px-2 py-0.5 text-xs text-muted-foreground hover:border-accent hover:text-foreground"
                  >
                    + {fr(h.text).slice(0, 48)}…
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    setBullets([
                      ...bullets,
                      {
                        id: `custom-${Date.now().toString(36)}`,
                        text: { fr: "", en: "" },
                      },
                    ])
                  }
                  className="rounded-md border border-dashed border-border px-2 py-0.5 text-xs text-muted-foreground hover:border-accent hover:text-foreground"
                >
                  + Nouvelle puce
                </button>
              </div>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
