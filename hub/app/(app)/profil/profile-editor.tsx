"use client";
/**
 * The master profile, French and English side by side. It feeds the
 * portfolio and every CV, saves itself once complete, and keeps the order
 * of every list (dragged) as the order on the website.
 */
import {
  type ReactNode,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import type {
  Education,
  Experience,
  Highlight,
  Period,
  Profile,
  Project,
  SkillGroup,
  SpokenLanguage,
} from "@/content/types";
import type { Text } from "@/i18n/localize";
import { cn } from "@/lib/cn";
import { Icon } from "~/components/icons";
import { toast, toastError } from "~/components/overlays";
import { type HandleProps, SortableList } from "~/components/sortable";
import { Button, Checkbox, IconButton, Spinner } from "~/components/ui";
import { publishPublicCvs } from "~/lib/actions";
import { move } from "~/lib/cv";
import { parseDate } from "~/lib/dates";
import { newId } from "~/lib/ids";

// ── Small fields ─────────────────────────────────────────────────────────────

/** Two fields side by side, the second twice as wide. */
const pair = "grid grid-cols-[1fr_2fr] gap-3";

const box =
  "w-full rounded-md border border-line bg-surface px-2.5 text-ink transition-colors hover:border-line-strong focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent-soft";

const fr = (t: Text | undefined) => (typeof t === "string" ? t : (t?.fr ?? ""));
const en = (t: Text | undefined) => (typeof t === "string" ? t : (t?.en ?? ""));

function Label({ children, site }: { children: ReactNode; site?: boolean }) {
  return (
    <div className="mb-1 flex items-center gap-1.5 text-sm text-ink-3">
      {children}
      {site && (
        <span
          className="rounded bg-sunken px-1 text-2xs font-medium tracking-wide text-ink-3 uppercase"
          title="Visible sur le site seulement, pas sur les CV"
        >
          site
        </span>
      )}
    </div>
  );
}

function TextPair({
  label,
  value,
  onChange,
  multiline,
  site,
}: {
  label: string;
  value: Text | undefined;
  onChange: (value: Text) => void;
  multiline?: boolean;
  site?: boolean;
}) {
  const set = (lang: "fr" | "en", text: string) =>
    onChange({
      fr: lang === "fr" ? text : fr(value),
      en: lang === "en" ? text : en(value),
    });
  return (
    <div>
      <Label site={site}>{label}</Label>
      <div className="grid grid-cols-2 gap-2">
        {(["fr", "en"] as const).map((lang) => (
          <div key={lang} className="relative">
            {multiline ? (
              <textarea
                value={lang === "fr" ? fr(value) : en(value)}
                lang={lang}
                spellCheck
                onChange={(e) => set(lang, e.target.value)}
                className={cn(
                  box,
                  "min-h-16 resize-none py-1.5 pr-8 leading-relaxed field-sizing-content",
                )}
              />
            ) : (
              <input
                value={lang === "fr" ? fr(value) : en(value)}
                lang={lang}
                spellCheck
                onChange={(e) => set(lang, e.target.value)}
                className={cn(box, "h-8 pr-8")}
              />
            )}
            <span className="pointer-events-none absolute top-2 right-2 text-2xs font-semibold text-ink-3">
              {lang.toUpperCase()}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function One({
  label,
  value,
  onChange,
  placeholder,
  site,
}: {
  label: string;
  value: string | undefined;
  onChange: (value: string) => void;
  placeholder?: string;
  site?: boolean;
}) {
  return (
    <div>
      <Label site={site}>{label}</Label>
      <input
        value={value ?? ""}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className={cn(box, "h-8")}
      />
    </div>
  );
}

/** "2026-02" → "02/2026"; "present" and empty → "". */
const show = (v: string | undefined) =>
  !v || v === "present"
    ? ""
    : /^\d{4}-\d{2}$/.test(v)
      ? `${v.slice(5)}/${v.slice(0, 4)}`
      : v;

/** A month or a year: "02/2026", "2026", "février 2026". */
function MonthField({
  label,
  value,
  onChange,
  allowPresent,
}: {
  label: string;
  value: string | undefined;
  onChange: (value: string | undefined) => void;
  allowPresent?: boolean;
}) {
  const [text, setText] = useState(show(value));
  const [bad, setBad] = useState(false);
  useEffect(() => setText(show(value)), [value]);
  const present = value === "present";
  return (
    <div>
      <Label>{label}</Label>
      <div className="flex items-center gap-2">
        <input
          value={present ? "" : text}
          disabled={present}
          placeholder={present ? "Aujourd'hui" : "MM/AAAA ou AAAA"}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => {
            if (!text.trim()) {
              setBad(false);
              onChange(undefined);
              return;
            }
            const parsed = parseDate(text, { prefer: "past" });
            if (!parsed.ok) return setBad(true);
            setBad(false);
            const v = parsed.value.replace("~", "").slice(0, 7);
            onChange(v);
            setText(show(v));
          }}
          className={cn(box, "h-8", bad && "border-red")}
        />
        {allowPresent && (
          <Checkbox
            checked={present}
            onChange={(on) => onChange(on ? "present" : undefined)}
            label={<span className="whitespace-nowrap text-sm">En cours</span>}
          />
        )}
      </div>
    </div>
  );
}

function PeriodFields({
  value,
  onChange,
  optional,
}: {
  value: Period | undefined;
  onChange: (value: Period | undefined) => void;
  optional?: boolean;
}) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <MonthField
        label={optional ? "Début (facultatif)" : "Début"}
        value={value?.start}
        onChange={(start) =>
          onChange(
            start
              ? ({ ...value, start } as Period)
              : optional
                ? undefined
                : ({ ...value, start: "" } as unknown as Period),
          )
        }
      />
      <MonthField
        label="Fin"
        allowPresent
        value={value?.end}
        onChange={(end) =>
          value?.start !== undefined
            ? onChange({
                start: value.start,
                ...(end ? { end: end as Period["end"] } : {}),
              })
            : undefined
        }
      />
    </div>
  );
}

/** A list typed as "TypeScript, React, Docker". */
function ListField({
  label,
  value,
  onChange,
  site,
}: {
  label: string;
  value: string[] | undefined;
  onChange: (value: string[]) => void;
  site?: boolean;
}) {
  const [text, setText] = useState((value ?? []).join(", "));
  useEffect(() => setText((value ?? []).join(", ")), [value]);
  return (
    <div>
      <Label site={site}>{label}</Label>
      <input
        value={text}
        placeholder="Séparés par des virgules"
        onChange={(e) => setText(e.target.value)}
        onBlur={() =>
          onChange(
            text
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean),
          )
        }
        className={cn(box, "h-8")}
      />
    </div>
  );
}

/** Skill items: one comma list per language, paired by position. */
function ItemsPair({
  value,
  onChange,
}: {
  value: Text[];
  onChange: (value: Text[]) => void;
}) {
  const [frText, setFr] = useState(value.map(fr).join(", "));
  const [enText, setEn] = useState(value.map(en).join(", "));
  const [error, setError] = useState("");
  useEffect(() => {
    setFr(value.map(fr).join(", "));
    setEn(value.map(en).join(", "));
  }, [value]);
  const commit = () => {
    const a = frText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const b = enText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (a.length !== b.length) {
      setError(
        `${a.length} éléments en français, ${b.length} en anglais : il en faut autant.`,
      );
      return;
    }
    setError("");
    onChange(
      a.map((item, i) => (item === b[i] ? item : { fr: item, en: b[i] })),
    );
  };
  return (
    <div>
      <Label>Éléments, dans l'ordre</Label>
      <div className="grid grid-cols-2 gap-2">
        {(
          [
            ["fr", frText, setFr],
            ["en", enText, setEn],
          ] as const
        ).map(([lang, text, set]) => (
          <div key={lang} className="relative">
            <textarea
              value={text}
              lang={lang}
              onChange={(e) => set(e.target.value)}
              onBlur={commit}
              className={cn(
                box,
                "min-h-14 resize-none py-1.5 pr-8 leading-relaxed field-sizing-content",
                error && "border-red",
              )}
            />
            <span className="pointer-events-none absolute top-2 right-2 text-2xs font-semibold text-ink-3">
              {lang.toUpperCase()}
            </span>
          </div>
        ))}
      </div>
      {error && <p className="mt-1 text-sm text-red">{error}</p>}
    </div>
  );
}

function Bullets({
  value,
  onChange,
}: {
  value: Highlight[] | undefined;
  onChange: (value: Highlight[]) => void;
}) {
  const items = value ?? [];
  return (
    <div>
      <Label>Points (dans l'ordre ; chaque CV choisit les siens)</Label>
      <div className="flex flex-col gap-2">
        <SortableList
          items={items}
          getId={(h) => h.id}
          onMove={(a, b) => onChange(move(items, a, b))}
        >
          {(h, handle) => (
            <div className="group/row flex items-start gap-1.5">
              <span
                {...handle}
                className="mt-2 cursor-grab touch-none text-ink-3 opacity-40 group-hover/row:opacity-100"
              >
                <Icon name="grip" size="sm" />
              </span>
              <div className="flex-1">
                <TextPair
                  label=""
                  multiline
                  value={h.text}
                  onChange={(text) =>
                    onChange(
                      items.map((x) => (x.id === h.id ? { ...x, text } : x)),
                    )
                  }
                />
              </div>
              <IconButton
                icon="trash"
                label="Supprimer ce point"
                size="sm"
                className="mt-1 opacity-0 group-hover/row:opacity-100"
                onClick={() => onChange(items.filter((x) => x.id !== h.id))}
              />
            </div>
          )}
        </SortableList>
        <Button
          size="sm"
          variant="ghost"
          icon="plus"
          className="self-start"
          onClick={() =>
            onChange([
              ...items,
              { id: `p-${newId().slice(0, 6)}`, text: { fr: "", en: "" } },
            ])
          }
        >
          Ajouter un point
        </Button>
      </div>
    </div>
  );
}

// ── Entries ──────────────────────────────────────────────────────────────────

function EntryCard({
  title,
  subtitle,
  handle,
  open,
  onToggle,
  onRemove,
  children,
}: {
  title: string;
  subtitle: string;
  handle: HandleProps;
  open: boolean;
  onToggle: () => void;
  onRemove: () => void;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "rounded-lg border bg-surface transition-shadow",
        open ? "border-line-strong shadow-md" : "border-line shadow-sm",
      )}
    >
      <div className="group/row flex items-center gap-2 px-3 py-2.5">
        <span
          {...handle}
          title="Glisser pour réordonner"
          className="cursor-grab touch-none text-ink-3 opacity-40 group-hover/row:opacity-100"
        >
          <Icon name="grip" size="sm" />
        </span>
        <button
          type="button"
          onClick={onToggle}
          className="min-w-0 flex-1 text-left"
        >
          <div className="truncate font-medium">
            {title || <em className="text-ink-3">Sans titre</em>}
          </div>
          <div className="truncate text-sm text-ink-3">{subtitle}</div>
        </button>
        {open && (
          <IconButton
            icon="trash"
            label="Supprimer du profil"
            size="sm"
            onClick={onRemove}
          />
        )}
        <button
          type="button"
          onClick={onToggle}
          aria-label={open ? "Replier" : "Modifier"}
          className="flex size-7 items-center justify-center rounded text-ink-3 hover:text-ink"
        >
          <Icon name={open ? "chevronDown" : "chevronRight"} size="sm" />
        </button>
      </div>
      {open && (
        <div className="flex flex-col gap-4 border-t border-line px-4 py-4">
          {children}
        </div>
      )}
    </div>
  );
}

const periodLabel = (p: Period | undefined) => {
  if (!p) return "";
  const f = (v: string) =>
    /^\d{4}-\d{2}$/.test(v) ? `${v.slice(5)}/${v.slice(0, 4)}` : v;
  return p.end
    ? `${f(p.start)} – ${p.end === "present" ? "aujourd'hui" : f(p.end)}`
    : f(p.start);
};

function slug(text: string) {
  return (
    text
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 24) || "entree"
  );
}

function Section({
  id,
  title,
  description,
  children,
  action,
}: {
  id: string;
  title: string;
  description?: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-8">
      <div className="mb-3 flex items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold">{title}</h2>
          {description && <p className="text-sm text-ink-3">{description}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function EntryList<T extends { id: string }>({
  items,
  onChange,
  title,
  subtitle,
  render,
  open,
  setOpen,
  noun,
}: {
  items: T[];
  onChange: (items: T[]) => void;
  title: (item: T) => string;
  subtitle: (item: T) => string;
  render: (item: T, set: (item: T) => void) => ReactNode;
  open: string | null;
  setOpen: (id: string | null) => void;
  noun: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      <SortableList
        items={items}
        getId={(i) => i.id}
        onMove={(a, b) => onChange(move(items, a, b))}
      >
        {(item, handle) => (
          <div className="pb-2">
            <EntryCard
              title={title(item)}
              subtitle={subtitle(item)}
              handle={handle}
              open={open === item.id}
              onToggle={() => setOpen(open === item.id ? null : item.id)}
              onRemove={() => {
                const index = items.indexOf(item);
                onChange(items.filter((i) => i.id !== item.id));
                toast(
                  `${noun} supprimé${noun.endsWith("e") ? "e" : ""} du profil`,
                  {
                    action: {
                      label: "Annuler",
                      run: () => {
                        const copy = items.filter((i) => i.id !== item.id);
                        copy.splice(index, 0, item);
                        onChange(copy);
                      },
                    },
                  },
                );
              }}
            >
              {render(item, (next) =>
                onChange(items.map((i) => (i.id === item.id ? next : i))),
              )}
            </EntryCard>
          </div>
        )}
      </SortableList>
    </div>
  );
}

// ── The page ─────────────────────────────────────────────────────────────────

type Status = "saved" | "pending" | "saving" | "invalid" | "error";

export function ProfileEditor({
  initial,
  publicCvUpToDate,
}: {
  initial: Profile;
  publicCvUpToDate: boolean;
}) {
  const [profile, setProfile] = useState(initial);
  const [status, setStatus] = useState<Status>("saved");
  const [errors, setErrors] = useState<string[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [publicFresh, setPublicFresh] = useState(publicCvUpToDate);
  const [publishing, startPublish] = useTransition();
  const first = useRef(true);
  const latest = useRef(profile);
  latest.current = profile;

  // biome-ignore lint/correctness/useExhaustiveDependencies: every change of the profile is saved
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setStatus("pending");
    const timer = setTimeout(async () => {
      setStatus("saving");
      try {
        const response = await fetch("/api/profile", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(latest.current),
        });
        if (response.status === 422) {
          setErrors(((await response.json()) as { errors: string[] }).errors);
          setStatus("invalid");
          return;
        }
        if (!response.ok) throw new Error("Échec de l'enregistrement");
        setErrors([]);
        setStatus("saved");
        setPublicFresh(false);
      } catch {
        setStatus("error");
      }
    }, 900);
    return () => clearTimeout(timer);
  }, [profile]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (status !== "saved") e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [status]);

  const set = <K extends keyof Profile>(key: K, value: Profile[K]) =>
    setProfile((p) => ({ ...p, [key]: value }));

  const nav = [
    ["identite", "Identité"],
    ["experience", "Expérience"],
    ["projets", "Projets"],
    ["formation", "Formation"],
    ["competences", "Compétences"],
    ["langues", "Langues"],
  ];

  return (
    <div className="grid grid-cols-1 gap-10 lg:grid-cols-[11rem_minmax(0,1fr)]">
      <nav className="hidden lg:block">
        <div className="sticky top-10 flex flex-col gap-0.5">
          {nav.map(([id, label]) => (
            <a
              key={id}
              href={`#${id}`}
              className="rounded-md px-2.5 py-1.5 text-ink-2 transition-colors hover:bg-hover hover:text-ink"
            >
              {label}
            </a>
          ))}
        </div>
      </nav>

      <div className="flex min-w-0 flex-col gap-12">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-semibold tracking-tight">
              Profil
            </h1>
            <p className="mt-1 max-w-xl text-md text-ink-2">
              La source de votre portfolio et de tous vos CV. Chaque CV choisit
              ce qu'il montre ; le site change quand vous commitez{" "}
              <code className="text-sm">src/content/profile.json</code>.
            </p>
          </div>
          <div className="flex flex-col items-end gap-2">
            <span className="flex items-center gap-1.5 text-sm text-ink-3">
              {status === "saved" && (
                <>
                  <Icon name="check" size="sm" /> Enregistré
                </>
              )}
              {(status === "pending" || status === "saving") && (
                <>
                  <Spinner size={12} /> Enregistrement…
                </>
              )}
              {status === "invalid" && (
                <span className="text-amber">
                  À compléter avant d'enregistrer
                </span>
              )}
              {status === "error" && (
                <span className="text-red">Échec de l'enregistrement</span>
              )}
            </span>
            {!publicFresh && status === "saved" && (
              <Button
                size="sm"
                icon="publish"
                busy={publishing}
                onClick={() =>
                  startPublish(async () => {
                    try {
                      await publishPublicCvs();
                      setPublicFresh(true);
                      toast(
                        "PDF du portfolio mis à jour : pensez à les commiter",
                      );
                    } catch (error) {
                      toastError(error);
                    }
                  })
                }
              >
                Mettre à jour les PDF du portfolio
              </Button>
            )}
          </div>
        </header>

        {errors.length > 0 && (
          <div className="rounded-lg border border-amber/40 bg-amber-soft px-4 py-3">
            <p className="font-medium">Pas encore enregistré : il manque</p>
            <ul className="mt-1 list-disc pl-5 text-ink-2">
              {errors.slice(0, 6).map((e) => (
                <li key={e}>{e}</li>
              ))}
              {errors.length > 6 && <li>et {errors.length - 6} autre(s)</li>}
            </ul>
          </div>
        )}

        <Section
          id="identite"
          title="Identité"
          description="En haut du site et de chaque CV."
        >
          <div className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-5 shadow-sm">
            <div className="grid grid-cols-3 gap-3">
              <One
                label="Nom"
                value={profile.name}
                onChange={(v) => set("name", v)}
              />
              <One
                label="E-mail"
                value={profile.email}
                onChange={(v) => set("email", v)}
              />
              <One
                label="Site"
                value={profile.website}
                onChange={(v) => set("website", v)}
              />
            </div>
            <div className={pair}>
              <One
                label="Ville"
                value={profile.location.city}
                onChange={(city) =>
                  set("location", { ...profile.location, city })
                }
              />
              <TextPair
                label="Pays"
                value={profile.location.country}
                onChange={(country) =>
                  set("location", { ...profile.location, country })
                }
              />
            </div>
            <TextPair
              label="Titre"
              value={profile.headline}
              onChange={(v) => set("headline", v)}
            />
            <TextPair
              label="Présentation"
              multiline
              value={profile.summary}
              onChange={(v) => set("summary", v)}
            />
            <TextPair
              label="À propos"
              site
              multiline
              value={profile.about}
              onChange={(v) => set("about", v)}
            />
            <TextPair
              label="Disponibilité"
              site
              value={profile.availability}
              onChange={(v) => set("availability", v)}
            />
            <ListField
              label="Technologies principales"
              site
              value={profile.mainStack}
              onChange={(v) => set("mainStack", v)}
            />
            <div className="grid grid-cols-2 gap-3">
              {profile.social.map((link) => (
                <One
                  key={link.id}
                  label={link.id === "github" ? "GitHub" : "LinkedIn"}
                  value={link.url}
                  onChange={(url) =>
                    set(
                      "social",
                      profile.social.map((l) =>
                        l.id === link.id
                          ? {
                              ...l,
                              url,
                              label: url
                                .replace(/^https?:\/\/(www\.)?/, "")
                                .replace(/\/$/, ""),
                            }
                          : l,
                      ),
                    )
                  }
                />
              ))}
            </div>
          </div>
        </Section>

        <Section
          id="experience"
          title="Expérience"
          description="Du plus récent au plus ancien."
          action={
            <Button
              size="sm"
              icon="plus"
              onClick={() => {
                const id = `exp-${newId().slice(0, 6)}`;
                set("experience", [
                  {
                    id,
                    role: { fr: "", en: "" },
                    organization: "",
                    period: { start: "" } as unknown as Period,
                    location: {
                      city: profile.location.city,
                      country: profile.location.country,
                    },
                  },
                  ...profile.experience,
                ]);
                setOpen(id);
              }}
            >
              Ajouter
            </Button>
          }
        >
          <EntryList<Experience>
            items={profile.experience}
            onChange={(v) => set("experience", v)}
            open={open}
            setOpen={setOpen}
            noun="Expérience"
            title={(e) => fr(e.role)}
            subtitle={(e) =>
              [fr(e.organization), periodLabel(e.period)]
                .filter(Boolean)
                .join(" · ")
            }
            render={(e, put) => (
              <>
                <TextPair
                  label="Poste"
                  value={e.role}
                  onChange={(role) => put({ ...e, role })}
                />
                <TextPair
                  label="Organisation"
                  value={e.organization}
                  onChange={(organization) => put({ ...e, organization })}
                />
                <PeriodFields
                  value={e.period}
                  onChange={(period) => period && put({ ...e, period })}
                />
                <div className={pair}>
                  <One
                    label="Ville"
                    value={e.location.city}
                    onChange={(city) =>
                      put({ ...e, location: { ...e.location, city } })
                    }
                  />
                  <TextPair
                    label="Pays"
                    value={e.location.country}
                    onChange={(country) =>
                      put({ ...e, location: { ...e.location, country } })
                    }
                  />
                </div>
                <One
                  label="Lien"
                  value={e.url}
                  placeholder="https://…"
                  onChange={(url) => put({ ...e, url: url || undefined })}
                />
                <TextPair
                  label="Description"
                  multiline
                  value={e.summary}
                  onChange={(summary) => put({ ...e, summary })}
                />
                <Bullets
                  value={e.highlights}
                  onChange={(highlights) => put({ ...e, highlights })}
                />
                <ListField
                  label="Technologies"
                  value={e.tech}
                  onChange={(tech) => put({ ...e, tech })}
                />
              </>
            )}
          />
        </Section>

        <Section
          id="projets"
          title="Projets"
          description="Les projets « mis en avant » ont une présentation complète sur le site."
          action={
            <Button
              size="sm"
              icon="plus"
              onClick={() => {
                const id = `${slug("projet")}-${newId().slice(0, 4)}`;
                set("projects", [
                  ...profile.projects,
                  {
                    id,
                    name: "",
                    context: { fr: "", en: "" },
                    summary: { fr: "", en: "" },
                    tech: [],
                  },
                ]);
                setOpen(id);
              }}
            >
              Ajouter
            </Button>
          }
        >
          <EntryList<Project>
            items={profile.projects}
            onChange={(v) => set("projects", v)}
            open={open}
            setOpen={setOpen}
            noun="Projet"
            title={(p) => fr(p.name)}
            subtitle={(p) =>
              [
                fr(p.context),
                periodLabel(p.period),
                p.featured ? "mis en avant" : "",
              ]
                .filter(Boolean)
                .join(" · ")
            }
            render={(p, put) => (
              <>
                <TextPair
                  label="Nom"
                  value={p.name}
                  onChange={(name) => put({ ...p, name })}
                />
                <TextPair
                  label="Contexte"
                  value={p.context}
                  onChange={(context) => put({ ...p, context })}
                />
                <PeriodFields
                  optional
                  value={p.period}
                  onChange={(period) => put({ ...p, period })}
                />
                <TextPair
                  label="Résumé"
                  multiline
                  value={p.summary}
                  onChange={(summary) => put({ ...p, summary })}
                />
                <Bullets
                  value={p.highlights}
                  onChange={(highlights) => put({ ...p, highlights })}
                />
                <ListField
                  label="Technologies"
                  value={p.tech}
                  onChange={(tech) => put({ ...p, tech })}
                />
                <div className="grid grid-cols-2 gap-3">
                  <One
                    label="Dépôt"
                    value={p.repository}
                    placeholder="https://github.com/…"
                    onChange={(repository) =>
                      put({ ...p, repository: repository || undefined })
                    }
                  />
                  <One
                    label="Démo"
                    value={p.demo}
                    placeholder="https://…"
                    onChange={(demo) => put({ ...p, demo: demo || undefined })}
                  />
                </div>
                <Checkbox
                  checked={Boolean(p.featured)}
                  onChange={(featured) =>
                    put({ ...p, featured: featured || undefined })
                  }
                  label={
                    <span>
                      Mis en avant sur le site{" "}
                      <span className="text-ink-3">
                        (présentation complète)
                      </span>
                    </span>
                  }
                />
              </>
            )}
          />
        </Section>

        <Section
          id="formation"
          title="Formation"
          action={
            <Button
              size="sm"
              icon="plus"
              onClick={() => {
                const id = `edu-${newId().slice(0, 6)}`;
                set("education", [
                  {
                    id,
                    degree: { fr: "", en: "" },
                    school: "",
                    period: { start: "" } as unknown as Period,
                    location: {
                      city: "",
                      country: { fr: "Belgique", en: "Belgium" },
                    },
                  },
                  ...profile.education,
                ]);
                setOpen(id);
              }}
            >
              Ajouter
            </Button>
          }
        >
          <EntryList<Education>
            items={profile.education}
            onChange={(v) => set("education", v)}
            open={open}
            setOpen={setOpen}
            noun="Formation"
            title={(e) => fr(e.degree)}
            subtitle={(e) =>
              [e.school, periodLabel(e.period)].filter(Boolean).join(" · ")
            }
            render={(e, put) => (
              <>
                <TextPair
                  label="Diplôme"
                  value={e.degree}
                  onChange={(degree) => put({ ...e, degree })}
                />
                <div className="grid grid-cols-2 gap-3">
                  <One
                    label="École"
                    value={e.school}
                    onChange={(school) => put({ ...e, school })}
                  />
                  <One
                    label="Lien"
                    value={e.url}
                    placeholder="https://…"
                    onChange={(url) => put({ ...e, url: url || undefined })}
                  />
                </div>
                <PeriodFields
                  value={e.period}
                  onChange={(period) => period && put({ ...e, period })}
                />
                <div className={pair}>
                  <One
                    label="Ville"
                    value={e.location.city}
                    onChange={(city) =>
                      put({ ...e, location: { ...e.location, city } })
                    }
                  />
                  <TextPair
                    label="Pays"
                    value={e.location.country}
                    onChange={(country) =>
                      put({ ...e, location: { ...e.location, country } })
                    }
                  />
                </div>
                <TextPair
                  label="Description"
                  multiline
                  value={e.summary}
                  onChange={(summary) => put({ ...e, summary })}
                />
              </>
            )}
          />
        </Section>

        <Section
          id="competences"
          title="Compétences"
          description="Par groupe. Les éléments vont par paires : le premier en français avec le premier en anglais."
          action={
            <Button
              size="sm"
              icon="plus"
              onClick={() => {
                const id = `skills-${newId().slice(0, 4)}`;
                set("skills", [
                  ...profile.skills,
                  { id, name: { fr: "", en: "" }, items: [] },
                ]);
                setOpen(id);
              }}
            >
              Ajouter un groupe
            </Button>
          }
        >
          <EntryList<SkillGroup>
            items={profile.skills}
            onChange={(v) => set("skills", v)}
            open={open}
            setOpen={setOpen}
            noun="Groupe"
            title={(s) => fr(s.name)}
            subtitle={(s) => s.items.map(fr).join(", ")}
            render={(s, put) => (
              <>
                <TextPair
                  label="Nom du groupe"
                  value={s.name}
                  onChange={(name) => put({ ...s, name })}
                />
                <ItemsPair
                  value={s.items}
                  onChange={(items) => put({ ...s, items })}
                />
              </>
            )}
          />
        </Section>

        <Section id="langues" title="Langues">
          <div className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-5 shadow-sm">
            {profile.languages.map((language, index) => (
              <div
                // biome-ignore lint/suspicious/noArrayIndexKey: a key from the name would remount the row (and lose the focus) on each keystroke
                key={index}
                className="group/row grid grid-cols-[1fr_1.6fr_auto] items-end gap-3"
              >
                <TextPair
                  label="Langue"
                  value={language.name}
                  onChange={(name) =>
                    set(
                      "languages",
                      profile.languages.map((l, i) =>
                        i === index ? { ...l, name } : l,
                      ),
                    )
                  }
                />
                <TextPair
                  label="Niveau"
                  value={language.level}
                  onChange={(level) =>
                    set(
                      "languages",
                      profile.languages.map((l, i) =>
                        i === index ? { ...l, level } : l,
                      ),
                    )
                  }
                />
                <IconButton
                  icon="trash"
                  label="Supprimer"
                  size="sm"
                  className="mb-0.5 opacity-0 group-hover/row:opacity-100"
                  onClick={() =>
                    set(
                      "languages",
                      profile.languages.filter((_, i) => i !== index),
                    )
                  }
                />
              </div>
            ))}
            <Button
              size="sm"
              variant="ghost"
              icon="plus"
              className="self-start"
              onClick={() =>
                set("languages", [
                  ...profile.languages,
                  {
                    name: { fr: "", en: "" },
                    level: { fr: "", en: "" },
                  } as SpokenLanguage,
                ])
              }
            >
              Ajouter une langue
            </Button>
          </div>
        </Section>
      </div>
    </div>
  );
}
