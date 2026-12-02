"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import type { Profile } from "@/content/types";
import { DateField } from "~/components/date-field";
import { focusField } from "~/components/editable";
import { Icon } from "~/components/icons";
import {
  Dialog,
  MenuItem,
  MenuSeparator,
  Popover,
  toast,
  toastError,
} from "~/components/overlays";
import { CvPaper, LetterPaper, type PageEditing } from "~/components/paper";
import {
  Badge,
  Button,
  IconButton,
  Input,
  Segmented,
  Select,
  Spinner,
} from "~/components/ui";
import {
  deleteDoc,
  duplicateDoc,
  linkDoc,
  makePublicCv,
  publishPublicCvs,
  renameDoc,
  restoreDoc,
} from "~/lib/actions";
import {
  bulletKey,
  type CvView,
  cvEdit,
  type Field,
  fieldByKey,
  isLocal,
  resolveCv,
} from "~/lib/cv";
import { compact, describe } from "~/lib/dates";
import { newId } from "~/lib/ids";
import { docLabels } from "~/lib/labels";
import { resolveLetter, subjectFor } from "~/lib/letter";
import type {
  Application,
  CvDoc,
  Doc,
  Lang,
  LetterDoc,
  SectionKind,
} from "~/lib/types";
import { AiDialog } from "./ai-dialog";
import { Canvas, type Fit } from "./canvas";
import { CvOutline } from "./cv-outline";
import { LetterPanel } from "./letter-panel";
import { useDocument } from "./use-document";

export interface ReusableParagraph {
  text: string;
  from: string;
  lang: Lang;
}

function SaveIndicator({
  status,
  error,
  onRetry,
}: {
  status: string;
  error: string;
  onRetry: () => void;
}) {
  if (status === "error")
    return (
      <button
        type="button"
        onClick={onRetry}
        title={error}
        className="flex items-center gap-1.5 text-sm font-medium text-red"
      >
        <Icon name="warning" size="sm" />
        Non enregistré · Réessayer
      </button>
    );
  return (
    <span className="flex w-28 items-center gap-1.5 text-sm text-ink-3">
      {status === "saved" ? (
        <>
          <Icon name="check" size="sm" />
          Enregistré
        </>
      ) : (
        <>
          <Spinner size={12} />
          Enregistrement…
        </>
      )}
    </span>
  );
}

export function Editor({
  initial,
  profile: currentProfile,
  phone,
  application,
  applications,
  paragraphs,
  publicCvUpToDate,
  justAdapted,
}: {
  initial: Doc;
  profile: Profile;
  phone: string;
  application: Application | null;
  /** Applications this document can belong to (preparing ones first). */
  applications: Application[];
  paragraphs: ReusableParagraph[];
  publicCvUpToDate: boolean;
  /** Just created by "Adapter avec une IA": say whether it fits one page. */
  justAdapted?: boolean;
}) {
  const router = useRouter();
  const readOnly = Boolean(initial.sentAt);
  const profile = initial.frozenProfile ?? currentProfile;
  const { doc, update, undo, redo, canUndo, canRedo, status, error, save } =
    useDocument(initial, readOnly);
  const [highlight, setHighlight] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [focus, setFocus] = useState<{
    field: Field;
    block: string;
    el: HTMLElement;
  } | null>(null);
  const [fit, setFit] = useState<Fit>({ overflow: 0, blocks: [] });
  const [adapting, setAdapting] = useState(false);
  const announced = useRef(!justAdapted);
  const onFit = (next: Fit) => {
    setFit(next);
    if (announced.current || document.fonts.status !== "loaded") return;
    announced.current = true;
    const cm = (Math.abs(next.overflow) / (96 / 25.4) / 10)
      .toFixed(1)
      .replace(".", ",");
    toast(
      next.overflow > 0.5
        ? `Version adaptée créée : elle dépasse d'une page de ${cm} cm`
        : "Version adaptée créée : elle tient sur une page",
      next.overflow > 0.5 ? { tone: "error" } : {},
    );
    router.replace(`/editeur/${initial.id}`, { scroll: false });
  };
  const [exporting, setExporting] = useState(false);
  const [linking, setLinking] = useState(false);
  const [dateAnchor, setDateAnchor] = useState<HTMLElement | null>(null);
  const [title, setTitle] = useState(initial.title);
  const [publishing, startPublish] = useTransition();
  const [publicFresh, setPublicFresh] = useState(publicCvUpToDate);
  const container = useRef<HTMLDivElement>(null);
  const lang = doc.lang;

  const updateCv = (change: (d: CvDoc) => CvDoc, coalesce?: string) =>
    update((d) => (d.kind === "cv" ? change(d) : d), coalesce);
  const updateLetter = (
    change: (d: LetterDoc) => LetterDoc,
    coalesce?: string,
  ) => update((d) => (d.kind === "letter" ? change(d) : d), coalesce);

  // The public CV changes: its PDFs on the portfolio are then out of date.
  // biome-ignore lint/correctness/useExhaustiveDependencies: any change to the document
  useEffect(() => {
    if (doc !== initial && doc.kind === "cv" && doc.isPublic)
      setPublicFresh(false);
  }, [doc]);

  // ── Editing on the page ────────────────────────────────────────────────────
  const editing: PageEditing | undefined = readOnly
    ? undefined
    : {
        lang,
        highlight,
        onFocus: (field, block, el) => {
          setSelected(block);
          setFocus({ field, block, el });
        },
        onBlur: () =>
          setTimeout(
            () =>
              setFocus((f) =>
                f && document.activeElement === f.el ? f : null,
              ),
            150,
          ),
        onText: (field, value) => {
          if (doc.kind === "cv") {
            const local = /:b:x-/.test(field.key);
            updateCv(
              (d) =>
                cvEdit.setText(d, field.key, lang, value, field.base, local),
              field.key,
            );
          } else {
            const key = field.key;
            if (key.startsWith("p:")) {
              const id = key.slice(2);
              updateLetter(
                (d) => ({
                  ...d,
                  paragraphs: d.paragraphs.map((p) =>
                    p.id === id ? { ...p, text: value } : p,
                  ),
                }),
                key,
              );
            } else if (key === "headline")
              updateLetter(
                (d) => ({ ...d, headline: { ...d.headline, [lang]: value } }),
                key,
              );
            else updateLetter((d) => ({ ...d, [key]: value }), key);
          }
        },
        onBulletEnter: (block, bulletId, before, after) => {
          const [kind, entryId] = block.split(":") as [SectionKind, string];
          const id = `x-${newId()}`;
          updateCv((d) => {
            let next = d;
            if (after) {
              const key = bulletKey(kind, entryId, bulletId);
              const base = d.text[key]?.[lang] ?? null;
              next = cvEdit.setText(
                next,
                key,
                lang,
                before,
                base ?? "\u0000",
                isLocal(bulletId),
              );
            }
            return cvEdit.addBullet(
              next,
              kind,
              entryId,
              profile,
              lang,
              id,
              bulletId,
              after,
            );
          });
          focusField(bulletKey(kind, entryId, id), 0);
        },
        onBulletBackspace: (block, bulletId, text) => {
          if (text.trim()) return;
          const [kind, entryId] = block.split(":") as [SectionKind, string];
          updateCv((d) =>
            cvEdit.removeBullet(d, kind, entryId, bulletId, profile),
          );
          if (!isLocal(bulletId))
            toast("Point retiré de ce CV (il reste dans le profil)");
        },
        onParagraphEnter: (id, before, after) => {
          const nextId = newId();
          updateLetter((d) => {
            const index = d.paragraphs.findIndex((p) => p.id === id);
            const paragraphs = [...d.paragraphs];
            paragraphs.splice(
              index,
              1,
              { id, text: before.trimEnd() },
              { id: nextId, text: after.trimStart() },
            );
            return { ...d, paragraphs };
          });
          focusField(`p:${nextId}`, 0);
        },
        onParagraphBackspace: (id, text) => {
          const index =
            doc.kind === "letter"
              ? doc.paragraphs.findIndex((p) => p.id === id)
              : -1;
          if (index <= 0 || doc.kind !== "letter") return;
          const previous = doc.paragraphs[index - 1];
          const join = previous.text && text ? " " : "";
          updateLetter((d) => ({
            ...d,
            paragraphs: d.paragraphs
              .map((p) =>
                p.id === previous.id
                  ? { ...p, text: `${p.text}${join}${text}` }
                  : p,
              )
              .filter((p) => p.id !== id),
          }));
          focusField(`p:${previous.id}`, previous.text.length + join.length);
        },
        onDateClick: (el) => setDateAnchor(el),
      };

  const view =
    doc.kind === "cv"
      ? resolveCv(doc, profile, lang, phone)
      : resolveLetter(doc, profile, phone);
  const version = JSON.stringify(view);

  // ── Language ───────────────────────────────────────────────────────────────
  const switchLang = (next: Lang) => {
    if (next === lang) return;
    update((d) => {
      if (d.kind === "cv") return { ...d, lang: next };
      const before = docLabels[d.lang];
      const after = docLabels[next];
      return {
        ...d,
        lang: next,
        greeting: d.greeting === before.greeting ? after.greeting : d.greeting,
        closing: d.closing === before.closing ? after.closing : d.closing,
        subject:
          d.subject === subjectFor(application, d.lang)
            ? subjectFor(application, next)
            : d.subject,
      };
    });
    if (doc.kind === "letter")
      toast(
        next === "en"
          ? "Lettre en anglais : traduisez vos paragraphes"
          : "Lettre en français",
      );
  };

  // ── PDF ────────────────────────────────────────────────────────────────────
  const downloadPdf = async () => {
    setExporting(true);
    try {
      await save();
      const response = await fetch(`/api/pdf/${doc.id}?lang=${lang}`);
      if (!response.ok) throw new Error(await response.text());
      const blob = await response.blob();
      const name =
        /filename="([^"]+)"/.exec(
          response.headers.get("Content-Disposition") ?? "",
        )?.[1] ?? "document.pdf";
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      const pages = Number(response.headers.get("X-Page-Count") ?? 1);
      toast(
        pages > 1
          ? `${name} · attention : ${pages} pages`
          : `${name} téléchargé`,
        pages > 1 ? { tone: "error" } : {},
      );
    } catch (e) {
      toastError(e);
    } finally {
      setExporting(false);
    }
  };

  const back = application
    ? { href: `/candidatures/${application.id}`, label: application.company }
    : { href: "/documents", label: "Documents" };

  // ── Toolbar above the focused text ─────────────────────────────────────────
  const toolbar = (() => {
    if (!focus || readOnly || doc.kind !== "cv" || !container.current)
      return null;
    const { block } = focus;
    // The field as it is now (it may have been adapted since it got the focus).
    const field = fieldByKey(view as CvView, focus.field.key) ?? focus.field;
    const bullet = /:b:(.+)$/.exec(field.key)?.[1];
    const showReset = field.adapted && !(bullet && isLocal(bullet));
    if (!showReset && !bullet) return null;
    // In the page's left margin, level with the text: it never hides a line.
    const box = container.current.getBoundingClientRect();
    const rect = focus.el.getBoundingClientRect();
    const paper = focus.el.closest(".paper")?.getBoundingClientRect();
    const top = rect.top - box.top + container.current.scrollTop - 2;
    const left =
      (paper?.left ?? rect.left) - box.left + container.current.scrollLeft + 6;
    const [kind, entryId] = block.split(":") as [SectionKind, string];
    const tool =
      "flex size-7 items-center justify-center rounded-md text-ink-2 transition-colors hover:bg-hover hover:text-ink";
    return (
      // biome-ignore lint/a11y/noStaticElementInteractions: keeps the caret in the text while clicking the toolbar
      <div
        className="absolute z-20 flex animate-pop flex-col gap-0.5 rounded-lg border border-line bg-surface p-0.5 shadow-md"
        style={{ top, left }}
        onMouseDown={(e) => e.preventDefault()}
      >
        {showReset && (
          <button
            type="button"
            className={tool}
            title="Texte adapté pour ce CV : reprendre celui du profil"
            aria-label="Reprendre le texte du profil"
            onClick={() => {
              updateCv((d) => cvEdit.resetText(d, field.key, lang));
              (document.activeElement as HTMLElement | null)?.blur();
              setFocus(null);
            }}
          >
            <Icon name="restore" size="sm" />
          </button>
        )}
        {bullet && (
          <button
            type="button"
            className={tool}
            title={
              isLocal(bullet)
                ? "Supprimer ce point"
                : "Retirer ce point de ce CV (il reste dans le profil)"
            }
            aria-label={
              isLocal(bullet) ? "Supprimer ce point" : "Retirer de ce CV"
            }
            onClick={() => {
              updateCv((d) =>
                cvEdit.removeBullet(d, kind, entryId, bullet, profile),
              );
              setFocus(null);
            }}
          >
            <Icon name="x" size="sm" />
          </button>
        )}
      </div>
    );
  })();

  return (
    <div className="flex h-dvh flex-col bg-bg">
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-line bg-surface px-4">
        <Link
          href={back.href}
          title={`Retour : ${back.label}`}
          className="flex items-center gap-1.5 rounded-md px-2 py-1 text-ink-2 transition-colors hover:bg-hover hover:text-ink"
        >
          <Icon name="arrowLeft" />
          <span className="max-w-40 truncate">{back.label}</span>
        </Link>
        <span className="h-5 w-px bg-line" />
        <input
          value={title}
          disabled={readOnly}
          aria-label="Nom du document"
          onChange={(e) => setTitle(e.target.value)}
          onBlur={() =>
            title.trim() !== initial.title &&
            renameDoc(doc.id, title).catch(toastError)
          }
          onKeyDown={(e) =>
            e.key === "Enter" && (e.target as HTMLInputElement).blur()
          }
          className="h-8 min-w-0 max-w-72 flex-1 rounded-md bg-transparent px-2 font-semibold hover:bg-hover focus:bg-surface focus:ring-2 focus:ring-accent-soft focus:outline-none disabled:hover:bg-transparent"
        />
        {readOnly ? (
          <Badge tone="grey">
            <Icon name="lock" size="xs" />
            Envoyé le {compact(doc.sentAt)}
          </Badge>
        ) : doc.kind === "cv" && doc.isPublic ? (
          <Badge tone="accent">Portfolio</Badge>
        ) : null}

        <div className="ml-auto flex items-center gap-2">
          <Segmented
            size="sm"
            value={lang}
            onChange={switchLang}
            options={[
              { value: "fr", label: "FR", title: "Français" },
              { value: "en", label: "EN", title: "Anglais" },
            ]}
            className={readOnly ? "pointer-events-none opacity-60" : ""}
          />
          {!readOnly && (
            <div className="flex items-center">
              <IconButton
                icon="undo"
                label="Annuler"
                onClick={undo}
                disabled={!canUndo}
              />
              <IconButton
                icon="redo"
                label="Rétablir"
                onClick={redo}
                disabled={!canRedo}
              />
            </div>
          )}
          {!readOnly && (
            <SaveIndicator
              status={status}
              error={error}
              onRetry={() => save()}
            />
          )}
          <Popover
            align="end"
            button={(props) => (
              <IconButton icon="more" label="Plus d'actions" {...props} />
            )}
          >
            {(close) => (
              <>
                <MenuItem
                  icon="copy"
                  hint={readOnly ? "Une copie modifiable" : undefined}
                  onSelect={() => {
                    close();
                    duplicateDoc(doc.id)
                      .then((id) => {
                        router.push(`/editeur/${id}`);
                        toast("Copie créée");
                      })
                      .catch(toastError);
                  }}
                >
                  Dupliquer
                </MenuItem>
                {(!readOnly || !doc.applicationId) && (
                  <MenuItem
                    icon="link"
                    onSelect={() => {
                      close();
                      setLinking(true);
                    }}
                  >
                    {doc.applicationId
                      ? "Changer de candidature"
                      : "Lier à une candidature"}
                  </MenuItem>
                )}
                {doc.kind === "cv" && !readOnly && !doc.applicationId && (
                  <MenuItem
                    icon="external"
                    hint={
                      doc.isPublic
                        ? "Les PDF de simonfontaine.com"
                        : "Remplace le CV publié sur le site"
                    }
                    onSelect={() => {
                      close();
                      startPublish(async () => {
                        try {
                          await save();
                          if (!doc.isPublic) await makePublicCv(doc.id);
                          await publishPublicCvs();
                          setPublicFresh(true);
                          toast(
                            "PDF du portfolio mis à jour : pensez à les commiter",
                          );
                        } catch (e) {
                          toastError(e);
                        }
                      });
                    }}
                  >
                    {doc.isPublic
                      ? "Mettre à jour le portfolio"
                      : "Publier sur le portfolio"}
                  </MenuItem>
                )}
                <MenuSeparator />
                <MenuItem
                  icon="trash"
                  danger
                  onSelect={() => {
                    close();
                    deleteDoc(doc.id)
                      .then((removed) => {
                        router.push(back.href);
                        toast(`« ${doc.title} » supprimé`, {
                          action: {
                            label: "Annuler",
                            run: () => restoreDoc(removed),
                          },
                        });
                      })
                      .catch(toastError);
                  }}
                >
                  Supprimer
                </MenuItem>
              </>
            )}
          </Popover>
          {!readOnly && (
            <Button icon="sparkles" onClick={() => setAdapting(true)}>
              Adapter avec une IA
            </Button>
          )}
          <Button
            variant="primary"
            icon="download"
            busy={exporting}
            onClick={downloadPdf}
          >
            PDF
          </Button>
        </div>
      </header>

      {readOnly && (
        <div className="flex items-center justify-center gap-3 border-b border-line bg-sunken px-4 py-2 text-ink-2">
          <Icon name="lock" size="sm" />
          Ce document a été envoyé le {describe(doc.sentAt, false)} : il reste
          tel quel.
          <Button
            size="sm"
            icon="copy"
            onClick={() =>
              duplicateDoc(doc.id)
                .then((id) => router.push(`/editeur/${id}`))
                .catch(toastError)
            }
          >
            Repartir de ce document
          </Button>
        </div>
      )}
      {doc.kind === "cv" && doc.isPublic && !readOnly && !publicFresh && (
        <div className="flex items-center justify-center gap-3 border-b border-line bg-accent-soft px-4 py-2 text-ink-2">
          Ce CV est publié sur le portfolio : ses PDF ne sont plus à jour.
          <Button
            size="sm"
            icon="publish"
            busy={publishing}
            onClick={() =>
              startPublish(async () => {
                try {
                  await save();
                  await publishPublicCvs();
                  setPublicFresh(true);
                  toast("PDF du portfolio mis à jour : pensez à les commiter");
                } catch (e) {
                  toastError(e);
                }
              })
            }
          >
            Mettre à jour
          </Button>
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        <aside className="scrollbar-thin scrollbar-thumb-line-strong w-88 shrink-0 overflow-y-auto border-r border-line bg-surface">
          {doc.kind === "cv" ? (
            <>
              <div className="flex items-center justify-between border-b border-line px-4 py-3">
                <div>
                  <div className="font-semibold">Contenu</div>
                  <div className="text-sm text-ink-3">
                    Cocher, glisser pour réordonner
                  </div>
                </div>
                {!doc.isPublic && (
                  <label className="flex items-center gap-2 text-sm text-ink-2">
                    <input
                      type="checkbox"
                      checked={doc.showPhone}
                      disabled={readOnly}
                      onChange={(e) =>
                        updateCv((d) => ({ ...d, showPhone: e.target.checked }))
                      }
                      className="size-3.5 accent-accent"
                    />
                    Téléphone
                  </label>
                )}
              </div>
              <CvOutline
                doc={doc}
                profile={profile}
                lang={lang}
                update={updateCv}
                readOnly={readOnly}
                selected={selected}
                setHighlight={setHighlight}
                overflowing={fit.blocks}
              />
            </>
          ) : (
            <LetterPanel
              doc={doc}
              update={updateLetter}
              readOnly={readOnly}
              application={application}
              paragraphs={paragraphs}
              selected={selected}
            />
          )}
        </aside>

        <Canvas
          version={version}
          onFit={onFit}
          containerRef={container}
          overlay={toolbar}
        >
          {view.lang && doc.kind === "cv" ? (
            <CvPaper
              view={resolveCv(doc, profile, lang, phone)}
              edit={editing}
            />
          ) : (
            doc.kind === "letter" && (
              <LetterPaper
                view={resolveLetter(doc, profile, phone)}
                edit={editing}
              />
            )
          )}
        </Canvas>
      </div>

      {doc.kind === "letter" && dateAnchor && (
        <DatePopover
          anchor={dateAnchor}
          doc={doc}
          onClose={() => setDateAnchor(null)}
          update={updateLetter}
        />
      )}

      <AiDialog
        key={adapting ? "open" : "closed"}
        open={adapting}
        onClose={() => setAdapting(false)}
        doc={doc}
        profile={profile}
        application={application}
        applications={applications}
        onCreated={(id) => {
          save();
          router.push(`/editeur/${id}?adapte=1`);
        }}
      />
      <LinkDialog
        open={linking}
        onClose={() => setLinking(false)}
        current={doc.applicationId}
        applications={applications.map((a) => ({
          id: a.id,
          label: `${a.company} · ${a.position}`,
        }))}
        onLink={async (applicationId) => {
          await linkDoc(doc.id, applicationId);
          setLinking(false);
          toast(
            applicationId
              ? "Document lié à la candidature"
              : "Document détaché",
          );
          router.refresh();
        }}
      />
    </div>
  );
}

function DatePopover({
  anchor,
  doc,
  onClose,
  update,
}: {
  anchor: HTMLElement;
  doc: LetterDoc;
  onClose: () => void;
  update: (change: (d: LetterDoc) => LetterDoc, coalesce?: string) => void;
}) {
  const rect = anchor.getBoundingClientRect();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const t = setTimeout(
      () => document.addEventListener("mousedown", close),
      0,
    );
    return () => {
      clearTimeout(t);
      document.removeEventListener("mousedown", close);
    };
  }, [onClose]);
  return (
    <div
      ref={ref}
      className="fixed z-30 flex w-72 animate-pop flex-col gap-2 rounded-lg border border-line bg-surface p-3 shadow-md"
      style={{ top: rect.bottom + 8, left: Math.max(8, rect.right - 288) }}
    >
      <div className="text-sm font-medium text-ink-2">
        Lieu et date de la lettre
      </div>
      <Input
        value={doc.place}
        placeholder="Lieu"
        onChange={(e) =>
          update((d) => ({ ...d, place: e.target.value }), "place")
        }
      />
      <DateField
        value={doc.date}
        prefer="near"
        onChange={(date) => update((d) => ({ ...d, date }))}
      />
      <div className="flex justify-end">
        <Button size="sm" variant="primary" onClick={onClose}>
          OK
        </Button>
      </div>
    </div>
  );
}

function LinkDialog({
  open,
  onClose,
  current,
  applications,
  onLink,
}: {
  open: boolean;
  onClose: () => void;
  current: string | null;
  applications: { id: string; label: string }[];
  onLink: (applicationId: string | null) => Promise<void>;
}) {
  const [value, setValue] = useState(current ?? "");
  const [pending, start] = useTransition();
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Lier à une candidature"
      description="Le document apparaîtra avec la candidature, et la lettre reprendra ses informations."
      width="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Annuler
          </Button>
          <Button
            variant="primary"
            busy={pending}
            onClick={() => start(() => onLink(value || null).catch(toastError))}
          >
            Enregistrer
          </Button>
        </>
      }
    >
      <Select value={value} onChange={(e) => setValue(e.target.value)}>
        <option value="">Aucune candidature</option>
        {applications.map((a) => (
          <option key={a.id} value={a.id}>
            {a.label}
          </option>
        ))}
      </Select>
    </Dialog>
  );
}
