"use client";

import {
  type CvVariant,
  type Education,
  type Experience,
  type Highlight,
  localize,
  type Period,
  type Profile,
  type Project,
  resolveCv,
  type SkillGroup,
  type Text,
} from "@portfolio/content";
import { Badge, Button, cn, useToast } from "@portfolio/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useMemo, useState, useTransition } from "react";
import { publishPublicCvsAction, saveProfileAction } from "@/actions/documents";
import type { Result } from "@/actions/result";
import { control, SaveIndicator, useAutosave } from "@/components/ui";
import {
  A4PreviewFrame,
  CvTemplate,
  getLabels,
  type PageFitState,
} from "@/documents/templates";
import { TextInput } from "./fields";
import { move, SortableList } from "./sortable";
import { useHistory } from "./use-history";

/** Text fields typed in the form → the stored shape (trimmed, FR=EN stored once, empty optional fields removed). */
function normalize(value: unknown): unknown {
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) return value.map(normalize);
  if (value && typeof value === "object") {
    const keys = Object.keys(value);
    if (keys.length === 2 && keys.includes("fr") && keys.includes("en")) {
      const v = value as { fr: string; en: string };
      const [f, e] = [v.fr.trim(), v.en.trim()];
      if (!f && !e) return undefined;
      return f === e ? f : { fr: f, en: e };
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      const n = normalize(v);
      if (n === undefined || n === "") continue;
      out[k] = n;
    }
    return out;
  }
  return value;
}

const slug = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 30) || `item-${Date.now().toString(36)}`;

const uniqueId = (base: string, taken: string[]) => {
  let id = base;
  let n = 2;
  while (taken.includes(id)) id = `${base}-${n++}`;
  return id;
};

const fr = (t: Text | undefined) =>
  t === undefined ? "" : typeof t === "string" ? t : t.fr;

function Line({
  label,
  value,
  onChange,
  placeholder,
  hint,
}: {
  label: string;
  value: string | undefined;
  onChange: (v: string) => void;
  placeholder?: string;
  hint?: string;
}) {
  return (
    <label className="grid gap-1">
      <span className="text-xs font-semi text-muted-foreground">{label}</span>
      <input
        value={value ?? ""}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className={control}
      />
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </label>
  );
}

function PeriodInput({
  value,
  onChange,
}: {
  value: Period | undefined;
  onChange: (p: Period | undefined) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <Line
        label="Début"
        value={value?.start}
        placeholder="2026 ou 2026-02"
        onChange={(v) =>
          onChange(v ? { ...value, start: v as Period["start"] } : undefined)
        }
      />
      <Line
        label="Fin"
        value={value?.end}
        placeholder="vide, 2026-05 ou present"
        onChange={(v) =>
          onChange(
            value
              ? { ...value, end: (v || undefined) as Period["end"] }
              : undefined,
          )
        }
      />
    </div>
  );
}

function Highlights({
  items,
  onChange,
  group,
}: {
  items: Highlight[] | undefined;
  onChange: (h: Highlight[]) => void;
  group: string;
}) {
  const list = items ?? [];
  return (
    <div className="grid gap-1.5">
      <span className="text-xs font-semi text-muted-foreground">
        Puces (une réalisation concrète chacune, commencer par un verbe)
      </span>
      <SortableList
        label="Puces"
        items={list}
        getKey={(h) => h.id}
        onMove={(a, b) => onChange(move(list, a, b))}
        renderItem={(h, i) => (
          <div className="rounded-md border border-border p-2">
            <TextInput
              label={`Puce · ${h.id}`}
              multiline
              group={`${group}-${h.id}`}
              value={h.text}
              onChange={(t) =>
                onChange(
                  list.map((x, j) =>
                    j === i ? { ...x, text: t as Highlight["text"] } : x,
                  ),
                )
              }
            />
            <button
              type="button"
              onClick={() => onChange(list.filter((_, j) => j !== i))}
              className="mt-1 text-xs text-muted-foreground hover:text-danger"
            >
              Supprimer la puce
            </button>
          </div>
        )}
      />
      <Button
        size="sm"
        variant="ghost"
        onClick={() => {
          const id = window.prompt("Identifiant court de la puce (ex. tests)");
          if (id)
            onChange([
              ...list,
              {
                id: uniqueId(
                  slug(id),
                  list.map((h) => h.id),
                ),
                text: { fr: "", en: "" },
              },
            ]);
        }}
      >
        + Puce
      </Button>
    </div>
  );
}

function Card({
  title,
  children,
  onRemove,
}: {
  title: string;
  children: ReactNode;
  onRemove: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-lg border border-border bg-background">
      <div className="flex items-center gap-2 px-3 py-2">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="min-w-0 flex-1 truncate text-left text-sm font-semi"
        >
          <span className="mr-1 text-muted-foreground">{open ? "▾" : "▸"}</span>
          {title || "Sans titre"}
        </button>
        <button
          type="button"
          onClick={() =>
            window.confirm(`Supprimer « ${title} » du profil ?`) && onRemove()
          }
          className="text-xs text-muted-foreground hover:text-danger"
        >
          Supprimer
        </button>
      </div>
      {open && (
        <div className="grid gap-3 border-t border-border p-3">{children}</div>
      )}
    </div>
  );
}

function Group({
  id,
  title,
  children,
  action,
}: {
  id: string;
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section id={id} aria-label={title} className="scroll-mt-4">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-sm font-semi">{title}</h2>
        {action}
      </div>
      <div className="grid gap-2">{children}</div>
    </section>
  );
}

export function ProfileEditor({
  profile: initial,
  variants,
  publicCvUpToDate,
  uncommitted,
}: {
  profile: Profile;
  variants: CvVariant[];
  publicCvUpToDate: boolean;
  uncommitted: string[];
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const history = useHistory(initial);
  const p = history.value;
  const [error, setError] = useState<string | null>(null);
  const [lang, setLang] = useState<"fr" | "en">("fr");
  const [fit, setFit] = useState<PageFitState | null>(null);
  const update = (patch: Partial<Profile>, group?: string) =>
    history.set((v) => ({ ...v, ...patch }), group);

  const { state } = useAutosave(
    p,
    async (value): Promise<Result<unknown>> => {
      const res = await saveProfileAction(normalize(value));
      setError(res.ok ? null : res.error);
      if (res.ok) router.refresh();
      return res;
    },
    { delay: 1000 },
  );

  const published = variants.find((v) => v.publish);
  const preview = useMemo(() => {
    if (!published) return null;
    try {
      const resolved = resolveCv(normalize(p) as Profile, published);
      return {
        profile: localize(resolved.profile, lang),
        sections: resolved.sections,
      };
    } catch {
      return null;
    }
  }, [p, published, lang]);

  const list = <K extends "experience" | "projects" | "education" | "skills">(
    key: K,
  ) => p[key] as Profile[K];
  const setList = <
    K extends "experience" | "projects" | "education" | "skills",
  >(
    key: K,
    value: Profile[K],
    group?: string,
  ) => update({ [key]: value } as Partial<Profile>, group);
  const item = <K extends "experience" | "projects" | "education" | "skills">(
    key: K,
    i: number,
    patch: Partial<Profile[K][number]>,
    group?: string,
  ) =>
    setList(
      key,
      list(key).map((x, j) => (j === i ? { ...x, ...patch } : x)) as Profile[K],
      group,
    );

  return (
    <div className="-mx-6 -my-6 grid h-dvh grid-cols-[minmax(26rem,34rem)_1fr] lg:-mx-10">
      <div className="flex min-h-0 flex-col border-r border-border">
        <div className="grid gap-2 border-b border-border p-4">
          <Link
            href="/documents"
            className="text-sm text-muted-foreground hover:text-foreground"
          >
            ← CV & lettres
          </Link>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-xl font-bold">Profil</h1>
            <span className="ml-auto">
              <SaveIndicator state={state} />
            </span>
          </div>
          <p className="text-xs text-muted-foreground">
            Source unique du site web et de tous les CV. Enregistré dans{" "}
            <code>packages/content/data/profile.json</code> (suivi par git).
          </p>
          {error && (
            <p className="rounded-lg bg-danger-soft px-3 py-2 text-xs text-danger whitespace-pre-wrap">
              {error}
            </p>
          )}
          {(uncommitted.length > 0 || !publicCvUpToDate) && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg bg-surface px-3 py-2 text-xs">
              {uncommitted.length > 0 && (
                <span>
                  Modifications à committer : {uncommitted.join(", ")}.
                </span>
              )}
              {!publicCvUpToDate && (
                <>
                  <span className="text-danger">CV publics à régénérer.</span>
                  <Button
                    size="sm"
                    disabled={pending}
                    onClick={() =>
                      start(async () => {
                        const res = await publishPublicCvsAction();
                        toast.push(
                          res.ok
                            ? {
                                message:
                                  "CV publics régénérés (sans numéro de téléphone)",
                                tone: "success",
                              }
                            : { message: res.error, tone: "danger" },
                        );
                        router.refresh();
                      })
                    }
                  >
                    Régénérer les CV publics
                  </Button>
                </>
              )}
            </div>
          )}
          <nav className="flex flex-wrap gap-2 text-xs">
            {[
              ["identity", "Identité"],
              ["experience", "Expérience"],
              ["projects", "Projets"],
              ["education", "Formation"],
              ["skills", "Compétences"],
              ["languages", "Langues"],
            ].map(([id, label]) => (
              <a
                key={id}
                href={`#${id}`}
                className="text-muted-foreground hover:text-foreground"
              >
                {label}
              </a>
            ))}
            <span className="ml-auto flex gap-1">
              <Button
                size="sm"
                variant="ghost"
                disabled={!history.canUndo}
                onClick={history.undo}
              >
                ↶
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={!history.canRedo}
                onClick={history.redo}
              >
                ↷
              </Button>
            </span>
          </nav>
        </div>
        <div className="grid min-h-0 flex-1 gap-6 overflow-y-auto p-4">
          <Group id="identity" title="Identité">
            <Line
              label="Nom"
              value={p.name}
              onChange={(v) => update({ name: v }, "name")}
            />
            <TextInput
              label="Titre (sous le nom)"
              value={p.headline}
              group="headline"
              onChange={(t) => update({ headline: t }, "headline")}
            />
            <TextInput
              label="Présentation courte (site et moteurs de recherche)"
              multiline
              value={p.summary}
              group="summary"
              onChange={(t) => update({ summary: t }, "summary")}
            />
            <TextInput
              label="À propos (site uniquement, à la première personne)"
              multiline
              value={p.about}
              group="about"
              onChange={(t) => update({ about: t }, "about")}
            />
            <TextInput
              label="Disponibilité"
              value={p.availability}
              group="availability"
              onChange={(t) => update({ availability: t }, "availability")}
            />
            <div className="grid grid-cols-2 gap-2">
              <Line
                label="Ville"
                value={p.location.city}
                onChange={(v) =>
                  update({ location: { ...p.location, city: v } }, "city")
                }
              />
              <Line
                label="E-mail"
                value={p.email}
                onChange={(v) => update({ email: v }, "email")}
              />
            </div>
            <TextInput
              label="Pays"
              value={p.location.country}
              group="country"
              onChange={(t) =>
                update({ location: { ...p.location, country: t } }, "country")
              }
            />
            <Line
              label="Site web"
              value={p.website}
              onChange={(v) => update({ website: v }, "website")}
            />
            <Line
              label="Technologies principales (image de partage)"
              value={p.mainStack.join(", ")}
              hint="Séparées par des virgules."
              onChange={(v) =>
                update(
                  { mainStack: v.split(",").map((s) => s.trim()) },
                  "stack",
                )
              }
            />
            {p.social.map((s, i) => (
              <div key={s.id} className="grid grid-cols-2 gap-2">
                <Line
                  label={`${s.id} · libellé`}
                  value={s.label}
                  onChange={(v) =>
                    update(
                      {
                        social: p.social.map((x, j) =>
                          j === i ? { ...x, label: v } : x,
                        ),
                      },
                      `social-${i}`,
                    )
                  }
                />
                <Line
                  label={`${s.id} · lien`}
                  value={s.url}
                  onChange={(v) =>
                    update(
                      {
                        social: p.social.map((x, j) =>
                          j === i ? { ...x, url: v } : x,
                        ),
                      },
                      `social-url-${i}`,
                    )
                  }
                />
              </div>
            ))}
          </Group>

          <Group
            id="experience"
            title="Expérience"
            action={
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  setList("experience", [
                    ...p.experience,
                    {
                      id: uniqueId(
                        "experience",
                        p.experience.map((x) => x.id),
                      ),
                      role: { fr: "", en: "" },
                      organization: "",
                      period: { start: "2026" },
                      location: {
                        city: "",
                        country: { fr: "Belgique", en: "Belgium" },
                      },
                    } as Experience,
                  ])
                }
              >
                + Expérience
              </Button>
            }
          >
            <SortableList
              label="Expériences"
              items={p.experience}
              getKey={(x) => x.id}
              onMove={(a, b) => setList("experience", move(p.experience, a, b))}
              renderItem={(x, i) => (
                <Card
                  title={`${fr(x.role)} · ${fr(x.organization)}`}
                  onRemove={() =>
                    setList(
                      "experience",
                      p.experience.filter((_, j) => j !== i),
                    )
                  }
                >
                  <TextInput
                    label="Poste"
                    value={x.role}
                    group={`role-${x.id}`}
                    onChange={(t) =>
                      item("experience", i, { role: t }, `role-${x.id}`)
                    }
                  />
                  <TextInput
                    label="Organisation"
                    value={x.organization}
                    group={`org-${x.id}`}
                    onChange={(t) =>
                      item("experience", i, { organization: t }, `org-${x.id}`)
                    }
                  />
                  <Line
                    label="Lien"
                    value={x.url}
                    onChange={(v) =>
                      item("experience", i, { url: v }, `url-${x.id}`)
                    }
                  />
                  <PeriodInput
                    value={x.period}
                    onChange={(per) =>
                      per &&
                      item("experience", i, { period: per }, `period-${x.id}`)
                    }
                  />
                  <Line
                    label="Ville"
                    value={x.location.city}
                    onChange={(v) =>
                      item(
                        "experience",
                        i,
                        { location: { ...x.location, city: v } },
                        `city-${x.id}`,
                      )
                    }
                  />
                  <TextInput
                    label="Résumé (une phrase)"
                    multiline
                    value={x.summary}
                    group={`sum-${x.id}`}
                    onChange={(t) =>
                      item("experience", i, { summary: t }, `sum-${x.id}`)
                    }
                  />
                  <Highlights
                    items={x.highlights}
                    group={x.id}
                    onChange={(h) => item("experience", i, { highlights: h })}
                  />
                  <Line
                    label="Technologies"
                    value={x.tech?.join(", ")}
                    hint="Séparées par des virgules."
                    onChange={(v) =>
                      item(
                        "experience",
                        i,
                        {
                          tech: v
                            ? v.split(",").map((s) => s.trim())
                            : undefined,
                        },
                        `tech-${x.id}`,
                      )
                    }
                  />
                </Card>
              )}
            />
          </Group>

          <Group
            id="projects"
            title="Projets"
            action={
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  setList("projects", [
                    ...p.projects,
                    {
                      id: uniqueId(
                        "projet",
                        p.projects.map((x) => x.id),
                      ),
                      name: "",
                      context: { fr: "", en: "" },
                      summary: { fr: "", en: "" },
                      tech: [],
                    } as Project,
                  ])
                }
              >
                + Projet
              </Button>
            }
          >
            <SortableList
              label="Projets"
              items={p.projects}
              getKey={(x) => x.id}
              onMove={(a, b) => setList("projects", move(p.projects, a, b))}
              renderItem={(x, i) => (
                <Card
                  title={fr(x.name)}
                  onRemove={() =>
                    setList(
                      "projects",
                      p.projects.filter((_, j) => j !== i),
                    )
                  }
                >
                  <TextInput
                    label="Nom"
                    value={x.name}
                    group={`name-${x.id}`}
                    onChange={(t) =>
                      item("projects", i, { name: t }, `name-${x.id}`)
                    }
                  />
                  <TextInput
                    label="Contexte"
                    value={x.context}
                    group={`ctx-${x.id}`}
                    onChange={(t) =>
                      item("projects", i, { context: t }, `ctx-${x.id}`)
                    }
                  />
                  <PeriodInput
                    value={x.period}
                    onChange={(per) =>
                      item("projects", i, { period: per }, `period-${x.id}`)
                    }
                  />
                  <TextInput
                    label="Résumé"
                    multiline
                    value={x.summary}
                    group={`sum-${x.id}`}
                    onChange={(t) =>
                      item("projects", i, { summary: t }, `sum-${x.id}`)
                    }
                  />
                  <Highlights
                    items={x.highlights}
                    group={x.id}
                    onChange={(h) => item("projects", i, { highlights: h })}
                  />
                  <Line
                    label="Technologies"
                    value={x.tech.join(", ")}
                    hint="Séparées par des virgules."
                    onChange={(v) =>
                      item(
                        "projects",
                        i,
                        { tech: v.split(",").map((s) => s.trim()) },
                        `tech-${x.id}`,
                      )
                    }
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <Line
                      label="Dépôt (https://)"
                      value={x.repository}
                      onChange={(v) =>
                        item("projects", i, { repository: v }, `repo-${x.id}`)
                      }
                    />
                    <Line
                      label="Démo (https://)"
                      value={x.demo}
                      onChange={(v) =>
                        item("projects", i, { demo: v }, `demo-${x.id}`)
                      }
                    />
                  </div>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={Boolean(x.featured)}
                      onChange={(e) =>
                        item("projects", i, {
                          featured: e.target.checked || undefined,
                        })
                      }
                    />
                    Mis en avant sur le site
                  </label>
                </Card>
              )}
            />
          </Group>

          <Group
            id="education"
            title="Formation"
            action={
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  setList("education", [
                    ...p.education,
                    {
                      id: uniqueId(
                        "formation",
                        p.education.map((x) => x.id),
                      ),
                      degree: { fr: "", en: "" },
                      school: "",
                      period: { start: "2026" },
                      location: {
                        city: "",
                        country: { fr: "Belgique", en: "Belgium" },
                      },
                    } as Education,
                  ])
                }
              >
                + Formation
              </Button>
            }
          >
            <SortableList
              label="Formations"
              items={p.education}
              getKey={(x) => x.id}
              onMove={(a, b) => setList("education", move(p.education, a, b))}
              renderItem={(x, i) => (
                <Card
                  title={`${fr(x.degree)} · ${x.school}`}
                  onRemove={() =>
                    setList(
                      "education",
                      p.education.filter((_, j) => j !== i),
                    )
                  }
                >
                  <TextInput
                    label="Diplôme"
                    value={x.degree}
                    group={`deg-${x.id}`}
                    onChange={(t) =>
                      item("education", i, { degree: t }, `deg-${x.id}`)
                    }
                  />
                  <Line
                    label="École"
                    value={x.school}
                    onChange={(v) =>
                      item("education", i, { school: v }, `school-${x.id}`)
                    }
                  />
                  <Line
                    label="Lien"
                    value={x.url}
                    onChange={(v) =>
                      item("education", i, { url: v }, `url-${x.id}`)
                    }
                  />
                  <PeriodInput
                    value={x.period}
                    onChange={(per) =>
                      per &&
                      item("education", i, { period: per }, `period-${x.id}`)
                    }
                  />
                  <Line
                    label="Ville"
                    value={x.location.city}
                    onChange={(v) =>
                      item(
                        "education",
                        i,
                        { location: { ...x.location, city: v } },
                        `city-${x.id}`,
                      )
                    }
                  />
                  <TextInput
                    label="Résumé"
                    multiline
                    value={x.summary}
                    group={`sum-${x.id}`}
                    onChange={(t) =>
                      item("education", i, { summary: t }, `sum-${x.id}`)
                    }
                  />
                </Card>
              )}
            />
          </Group>

          <Group
            id="skills"
            title="Compétences"
            action={
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  setList("skills", [
                    ...p.skills,
                    {
                      id: uniqueId(
                        "groupe",
                        p.skills.map((x) => x.id),
                      ),
                      name: { fr: "", en: "" },
                      items: [],
                    } as SkillGroup,
                  ])
                }
              >
                + Groupe
              </Button>
            }
          >
            <SortableList
              label="Groupes de compétences"
              items={p.skills}
              getKey={(x) => x.id}
              onMove={(a, b) => setList("skills", move(p.skills, a, b))}
              renderItem={(x, i) => (
                <Card
                  title={fr(x.name)}
                  onRemove={() =>
                    setList(
                      "skills",
                      p.skills.filter((_, j) => j !== i),
                    )
                  }
                >
                  <TextInput
                    label="Nom du groupe"
                    value={x.name}
                    group={`skn-${x.id}`}
                    onChange={(t) =>
                      item("skills", i, { name: t }, `skn-${x.id}`)
                    }
                  />
                  <Line
                    label="Éléments (FR)"
                    hint="Séparés par des virgules. Les éléments traduits s'écrivent « fr | en », ex. « routage | routing »."
                    value={x.items
                      .map((t) =>
                        typeof t === "string" ? t : `${t.fr} | ${t.en}`,
                      )
                      .join(", ")}
                    onChange={(v) =>
                      item(
                        "skills",
                        i,
                        {
                          items: v.split(",").map((s) => {
                            const [a, b] = s.split("|").map((z) => z.trim());
                            return b ? { fr: a, en: b } : a;
                          }),
                        },
                        `ski-${x.id}`,
                      )
                    }
                  />
                </Card>
              )}
            />
          </Group>

          <Group id="languages" title="Langues">
            {p.languages.map((l, i) => (
              <div
                key={fr(l.name) || i}
                className="grid gap-2 rounded-lg border border-border p-3"
              >
                <TextInput
                  label="Langue"
                  value={l.name}
                  group={`ln-${i}`}
                  onChange={(t) =>
                    update(
                      {
                        languages: p.languages.map((x, j) =>
                          j === i ? { ...x, name: t } : x,
                        ),
                      },
                      `ln-${i}`,
                    )
                  }
                />
                <TextInput
                  label="Niveau"
                  value={l.level}
                  group={`ll-${i}`}
                  onChange={(t) =>
                    update(
                      {
                        languages: p.languages.map((x, j) =>
                          j === i ? { ...x, level: t } : x,
                        ),
                      },
                      `ll-${i}`,
                    )
                  }
                />
              </div>
            ))}
          </Group>
        </div>
      </div>
      <div className="flex min-h-0 flex-col bg-surface">
        <div className="flex items-center gap-3 border-b border-border px-4 py-2 text-sm">
          <span className="text-xs text-muted-foreground">
            Aperçu du CV public ({published?.name})
          </span>
          {fit && (
            <Badge tone={fit.fitsOnePage ? "success" : "danger"}>
              {fit.fitsOnePage ? "Tient sur une page" : "Dépasse d'une page"}
            </Badge>
          )}
          <div className="ml-auto flex rounded-lg border border-border p-0.5">
            {(["fr", "en"] as const).map((l) => (
              <button
                key={l}
                type="button"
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
        <div className="min-h-0 flex-1 overflow-auto p-6">
          <div className="mx-auto w-fit">
            {preview && (
              <A4PreviewFrame preset="cv" scale={0.72} onFitChange={setFit}>
                <CvTemplate
                  profile={preview.profile}
                  locale={lang}
                  labels={getLabels(lang)}
                  sections={preview.sections}
                />
              </A4PreviewFrame>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
