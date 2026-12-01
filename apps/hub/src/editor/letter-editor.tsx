"use client";

import {
  type CvVariant,
  localize,
  type Profile,
  resolveCv,
} from "@portfolio/content";
import { Badge, Button, buttonVariants, cn, useToast } from "@portfolio/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import {
  deleteDocumentAction,
  duplicateDocumentAction,
  saveDocumentAction,
  saveSnippetAction,
} from "@/actions/documents";
import { control, Field, SaveIndicator, useAutosave } from "@/components/ui";
import type { Letter, PrivateDetails } from "@/documents/engine/types";
import {
  A4PreviewFrame,
  getLabels,
  LetterTemplate,
  type PageFitState,
} from "@/documents/templates";
import type { LetterContent } from "@/lib/document-types";
import { formatDate, parseDateInput } from "@/server/dates";
import type { Language } from "@/server/enums";
import { move, SortableList } from "./sortable";
import { useHistory } from "./use-history";

type Snippet = { id: number; lang: Language; title: string; text: string };
type OtherLetter = {
  id: number;
  title: string;
  company: string | null;
  paragraphs: string[];
};

export function LetterEditor({
  docId,
  applicationId,
  company,
  title: initialTitle,
  lang: initialLang,
  content: initialContent,
  lockedAt,
  master,
  variants,
  details,
  snippets,
  otherLetters,
}: {
  docId: number;
  applicationId: number | null;
  company: string | null;
  title: string;
  lang: Language;
  content: LetterContent;
  lockedAt: string | null;
  master: Profile;
  variants: CvVariant[];
  details: PrivateDetails;
  snippets: Snippet[];
  otherLetters: OtherLetter[];
}) {
  const router = useRouter();
  const toast = useToast();
  const [, start] = useTransition();
  const locked = Boolean(lockedAt);
  const history = useHistory({
    title: initialTitle,
    lang: initialLang,
    content: initialContent,
  });
  const { title, lang, content } = history.value;
  const [dateText, setDateText] = useState(formatDate(initialContent.date));
  const [fit, setFit] = useState<PageFitState | null>(null);
  const [scale, setScale] = useState(0.72);
  const set = (patch: Partial<LetterContent>, group?: string) =>
    history.set((v) => ({ ...v, content: { ...v.content, ...patch } }), group);

  const { state } = useAutosave(history.value, async (v) =>
    locked
      ? { ok: true as const, data: null }
      : saveDocumentAction(docId, {
          title: v.title,
          lang: v.lang,
          content: v.content,
        }),
  );

  const profile = useMemo(() => {
    const variant = variants.find((v) => v.id === content.cv);
    return localize(
      variant ? resolveCv(master, variant).profile : master,
      lang,
    );
  }, [master, variants, content.cv, lang]);

  const letter: Letter = {
    name: title,
    lang,
    cv: content.cv,
    company: content.company || undefined,
    contact: content.contact || undefined,
    address: content.address.filter((l) => l.trim()),
    role: content.role || undefined,
    date: content.date,
    place: content.place || undefined,
    subject: content.subject || undefined,
    greeting: content.greeting || undefined,
    closing: content.closing || undefined,
    paragraphs: content.paragraphs.filter((p) => p.trim()),
  };

  const run = (
    fn: () => Promise<{ ok: boolean; error?: string; data?: unknown }>,
    then?: (d: unknown) => void,
    success?: string,
  ) =>
    start(async () => {
      const res = await fn();
      if (!res.ok)
        return toast.push({ message: res.error ?? "Erreur", tone: "danger" });
      if (success) toast.push({ message: success, tone: "success" });
      then?.(res.data);
      router.refresh();
    });

  const paragraphs = content.paragraphs.map((text, i) => ({
    key: `p${i}`,
    text,
  }));
  const words = content.paragraphs
    .join(" ")
    .split(/\s+/)
    .filter(Boolean).length;

  return (
    <div className="-mx-6 -my-6 grid h-dvh grid-cols-[minmax(24rem,30rem)_1fr] lg:-mx-10">
      <div className="flex min-h-0 flex-col border-r border-border">
        <div className="flex flex-col gap-2 border-b border-border p-4">
          <Link
            href={
              applicationId ? `/applications/${applicationId}` : "/documents"
            }
            className="text-sm text-muted-foreground hover:text-foreground"
          >
            ← {company ?? "CV & lettres"}
          </Link>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-xl font-bold">
              Lettre de motivation
            </h1>
            {locked && <Badge tone="success">Envoyée</Badge>}
            <span className="ml-auto">
              <SaveIndicator state={state} />
            </span>
          </div>
          {locked && (
            <p className="rounded-lg bg-surface px-3 py-2 text-sm">
              Envoyée : c'est la version figée.{" "}
              <button
                type="button"
                className="text-accent underline"
                onClick={() =>
                  run(
                    () => duplicateDocumentAction(docId),
                    (d) =>
                      router.push(`/documents/${(d as { id: number }).id}`),
                  )
                }
              >
                Dupliquer pour modifier
              </button>
            </p>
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
            <span className="text-xs text-muted-foreground">{words} mots</span>
            <a
              href={`/api/documents/${docId}`}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonVariants({ size: "sm", className: "ml-auto" })}
            >
              PDF
            </a>
            {!locked && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  run(
                    () => deleteDocumentAction(docId),
                    () =>
                      router.push(
                        applicationId
                          ? `/applications/${applicationId}`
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

        <fieldset
          disabled={locked}
          className="min-h-0 min-w-0 flex-1 overflow-y-auto p-4"
        >
          <div className="grid gap-3">
            <div className="grid grid-cols-[1fr_6rem] gap-2">
              <Field label="Nom du fichier PDF">
                {(id) => (
                  <input
                    id={id}
                    value={title}
                    onChange={(e) =>
                      history.set(
                        (v) => ({ ...v, title: e.target.value }),
                        "title",
                      )
                    }
                    className={control}
                  />
                )}
              </Field>
              <Field label="Langue">
                {(id) => (
                  <select
                    id={id}
                    value={lang}
                    onChange={(e) =>
                      history.set((v) => ({
                        ...v,
                        lang: e.target.value as Language,
                      }))
                    }
                    className={control}
                  >
                    <option value="fr">FR</option>
                    <option value="en">EN</option>
                  </select>
                )}
              </Field>
            </div>
            <Field
              label="Titre en en-tête"
              hint="Le titre de quelle variante de CV afficher sous le nom."
            >
              {(id) => (
                <select
                  id={id}
                  value={content.cv ?? ""}
                  onChange={(e) => set({ cv: e.target.value || undefined })}
                  className={control}
                >
                  <option value="">Titre du profil</option>
                  {variants.map((v) => (
                    <option key={v.id} value={v.id}>
                      CV {v.name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <fieldset className="grid gap-2 rounded-lg border border-border p-3">
              <legend className="px-1 text-xs font-semi text-muted-foreground">
                Destinataire
              </legend>
              <input
                aria-label="Personne ou service"
                placeholder="Personne ou service (ex. Madame Dupont)"
                value={content.contact ?? ""}
                onChange={(e) => set({ contact: e.target.value }, "contact")}
                className={control}
              />
              <input
                aria-label="Entreprise"
                placeholder="Entreprise"
                value={content.company ?? ""}
                onChange={(e) => set({ company: e.target.value }, "company")}
                className={control}
              />
              <textarea
                aria-label="Adresse"
                placeholder="Adresse (une ligne par ligne)"
                rows={2}
                value={content.address.join("\n")}
                onChange={(e) =>
                  set({ address: e.target.value.split("\n") }, "address")
                }
                className={control}
              />
            </fieldset>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Lieu" hint={`Par défaut : ${master.location.city}`}>
                {(id) => (
                  <input
                    id={id}
                    value={content.place ?? ""}
                    placeholder={master.location.city}
                    onChange={(e) => set({ place: e.target.value }, "place")}
                    className={control}
                  />
                )}
              </Field>
              <Field label="Date">
                {(id) => (
                  <input
                    id={id}
                    value={dateText}
                    aria-invalid={parseDateInput(dateText)?.length !== 10}
                    onChange={(e) => {
                      setDateText(e.target.value);
                      const iso = parseDateInput(e.target.value);
                      if (iso?.length === 10) set({ date: iso }, "date");
                    }}
                    className={control}
                  />
                )}
              </Field>
            </div>
            <Field label="Objet" hint="Le poste tel qu'écrit dans l'offre.">
              {(id) => (
                <input
                  id={id}
                  value={content.subject ?? ""}
                  onChange={(e) => set({ subject: e.target.value }, "subject")}
                  className={control}
                />
              )}
            </Field>
            <Field label="Formule d'appel">
              {(id) => (
                <input
                  id={id}
                  value={content.greeting ?? ""}
                  placeholder={getLabels(lang).letter.greeting}
                  onChange={(e) =>
                    set({ greeting: e.target.value }, "greeting")
                  }
                  className={control}
                />
              )}
            </Field>

            <div className="grid gap-1.5">
              <span className="text-xs font-semi text-muted-foreground">
                Paragraphes
              </span>
              <SortableList
                label="Paragraphes"
                disabled={locked}
                items={paragraphs}
                getKey={(p) => p.key}
                onMove={(from, to) =>
                  set({ paragraphs: move(content.paragraphs, from, to) })
                }
                renderItem={(p, index) => (
                  <div className="grid gap-1">
                    <textarea
                      aria-label={`Paragraphe ${index + 1}`}
                      value={p.text}
                      rows={Math.max(3, Math.ceil(p.text.length / 60))}
                      onChange={(e) =>
                        set(
                          {
                            paragraphs: content.paragraphs.map((x, i) =>
                              i === index ? e.target.value : x,
                            ),
                          },
                          `p${index}`,
                        )
                      }
                      className={cn(control, "leading-relaxed")}
                    />
                    <div className="flex gap-3 text-xs">
                      <button
                        type="button"
                        className="text-muted-foreground hover:text-foreground"
                        onClick={() => {
                          const name = window.prompt(
                            "Nom du paragraphe dans la bibliothèque",
                            p.text.slice(0, 40),
                          );
                          if (name)
                            run(
                              () =>
                                saveSnippetAction(null, {
                                  lang,
                                  title: name,
                                  text: p.text,
                                }),
                              undefined,
                              "Ajouté à la bibliothèque",
                            );
                        }}
                      >
                        Enregistrer dans la bibliothèque
                      </button>
                      <button
                        type="button"
                        className="text-muted-foreground hover:text-danger"
                        onClick={() =>
                          set({
                            paragraphs: content.paragraphs.filter(
                              (_, i) => i !== index,
                            ),
                          })
                        }
                      >
                        Retirer
                      </button>
                    </div>
                  </div>
                )}
              />
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    set({ paragraphs: [...content.paragraphs, ""] })
                  }
                >
                  + Paragraphe
                </Button>
                {snippets.length > 0 && (
                  <select
                    aria-label="Insérer un paragraphe enregistré"
                    value=""
                    onChange={(e) => {
                      const s = snippets.find(
                        (x) => x.id === Number(e.target.value),
                      );
                      if (s)
                        set({
                          paragraphs: [
                            ...content.paragraphs.filter((x) => x.trim()),
                            s.text,
                          ],
                        });
                    }}
                    className={cn(control, "w-auto max-w-56")}
                  >
                    <option value="">Insérer de la bibliothèque…</option>
                    {snippets.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.lang.toUpperCase()} · {s.title}
                      </option>
                    ))}
                  </select>
                )}
                {otherLetters.length > 0 && (
                  <select
                    aria-label="Reprendre les paragraphes d'une autre lettre"
                    value=""
                    onChange={(e) => {
                      const other = otherLetters.find(
                        (x) => x.id === Number(e.target.value),
                      );
                      if (
                        other &&
                        window.confirm(
                          `Remplacer les paragraphes par ceux de « ${other.title} » ?`,
                        )
                      )
                        set({ paragraphs: [...other.paragraphs] });
                    }}
                    className={cn(control, "w-auto max-w-56")}
                  >
                    <option value="">Reprendre une autre lettre…</option>
                    {otherLetters.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.company ? `${o.company} – ` : ""}
                        {o.title}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>
            <Field label="Formule de politesse">
              {(id) => (
                <input
                  id={id}
                  value={content.closing ?? ""}
                  placeholder={getLabels(lang).letter.closing}
                  onChange={(e) => set({ closing: e.target.value }, "closing")}
                  className={control}
                />
              )}
            </Field>
          </div>
        </fieldset>
      </div>

      <div className="flex min-h-0 flex-col bg-surface">
        <div className="flex items-center gap-3 border-b border-border px-4 py-2 text-sm">
          {fit &&
            (fit.fitsOnePage ? (
              <Badge tone="success" data-testid="page-fit">
                Tient sur une page ({Math.round(fit.usedRatio * 100)} %)
              </Badge>
            ) : (
              <Badge tone="danger" data-testid="page-fit">
                Dépasse d'une page
              </Badge>
            ))}
          {fit && !fit.fitsOnePage && fit.overflowing?.length ? (
            <span className="truncate text-xs text-danger">
              Hors page : {fit.overflowing.join(" · ")}
            </span>
          ) : null}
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
            <A4PreviewFrame preset="letter" scale={scale} onFitChange={setFit}>
              <LetterTemplate
                profile={profile}
                letter={letter}
                labels={getLabels(lang)}
                details={details}
              />
            </A4PreviewFrame>
          </div>
        </div>
      </div>
    </div>
  );
}
