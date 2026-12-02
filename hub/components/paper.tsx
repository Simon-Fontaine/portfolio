/**
 * The A4 pages. The same components are printed to PDF (from a server
 * component, without `edit`) and edited on screen (with `edit`): what you see
 * in the editor is what Chrome prints.
 *
 * Sizes are in points, as in print. No ligatures and no hyphenation:
 * applicant tracking systems read the text as written. The classes `paper`,
 * `paper-cv`, `paper-letter` and `paper-body` are hooks for printing
 * (globals.css) and for the editor (canvas.tsx, cv-outline.tsx, editor.tsx).
 */
import type { ElementType, ReactNode } from "react";
import { cn } from "@/lib/cn";
import type { CvView, EntryView, Field, HeaderView } from "~/lib/cv";
import { docLabels } from "~/lib/labels";
import type { LetterView } from "~/lib/letter";
import type { Lang } from "~/lib/types";
import { Editable, editableClass } from "./editable";

/** Hooks the editor passes to the page. */
export interface PageEditing {
  lang: Lang;
  onText: (field: Field, value: string) => void;
  onFocus: (field: Field, block: string, el: HTMLElement) => void;
  onBlur?: () => void;
  highlight?: string | null;
  /** CV: Enter in a bullet adds a bullet after it. */
  onBulletEnter?: (
    block: string,
    bulletId: string,
    before: string,
    after: string,
  ) => void;
  onBulletBackspace?: (block: string, bulletId: string, text: string) => void;
  /** Letter: Enter splits a paragraph, Backspace at its start joins it. */
  onParagraphEnter?: (id: string, before: string, after: string) => void;
  onParagraphBackspace?: (id: string, text: string) => void;
  onDateClick?: (el: HTMLElement) => void;
}

/** How the page is shown: printed (links), edited, or as a thumbnail. */
interface Mode {
  edit?: PageEditing;
  /** Thumbnails sit inside links: they render without any <a>. */
  links: boolean;
}

/** The sheet. While editing, it grows instead of hiding what overflows. */
const sheet = (edit: PageEditing | undefined, kind: string) =>
  cn(
    "paper relative w-[210mm] bg-paper font-doc text-doc-ink [font-kerning:normal] [font-variant-ligatures:none] font-features-['liga'_0,'clig'_0,'dlig'_0] break-normal hyphens-manual text-wrap [&_p]:text-wrap",
    edit ? "min-h-[297mm]" : "h-[297mm]",
    kind,
  );

// CV
const entryClass = "mb-[5pt] break-inside-avoid";
const row = "flex items-baseline justify-between gap-[12pt]";
const aside = "shrink-0 text-right whitespace-nowrap text-doc-muted";

function T({
  field,
  mode,
  block,
  as,
  className,
  placeholder,
  multiline,
  onEnter,
  onBackspaceAtStart,
}: {
  field: Field;
  mode: Mode;
  block: string;
  as?: ElementType;
  className?: string;
  placeholder?: string;
  multiline?: boolean;
  onEnter?: (before: string, after: string) => void;
  onBackspaceAtStart?: (text: string) => void;
}) {
  const Tag = as ?? "span";
  const edit = mode.edit;
  if (!edit)
    return className || as ? (
      <Tag className={className}>{field.value}</Tag>
    ) : (
      field.value
    );
  return (
    <Editable
      as={Tag}
      className={className}
      value={field.value}
      adapted={field.adapted}
      placeholder={placeholder ?? "…"}
      multiline={multiline}
      lang={edit.lang}
      fieldKey={field.key}
      onChange={(value) => edit.onText(field, value)}
      onFocus={(el) => edit.onFocus(field, block, el)}
      onBlur={edit.onBlur}
      onEnter={onEnter}
      onBackspaceAtStart={onBackspaceAtStart}
    />
  );
}

/** A link in the PDF; plain text while editing (a click must not navigate). */
function Linked({
  url,
  mode,
  children,
}: {
  url?: string;
  mode: Mode;
  children: ReactNode;
}) {
  if (!url || mode.edit || !mode.links) return <>{children}</>;
  return <a href={url}>{children}</a>;
}

/** The block the editor points at (outline, overflow) gets a soft tint. */
const blockClass = (mode: Mode, block: string, base?: string) =>
  cn(
    base,
    mode.edit?.highlight === block &&
      "rounded-[2pt] bg-mark/7 ring-[3pt] ring-mark/7",
  );

function Header({ header, mode }: { header: HeaderView; mode: Mode }) {
  return (
    <header data-block="header" className={blockClass(mode, "header")}>
      <div className="text-[21pt]/[1.1] font-bold">{header.name}</div>
      <T
        field={header.headline}
        mode={mode}
        block="header"
        as="div"
        className="mt-[2pt] text-[11pt] text-doc-muted"
        placeholder="Titre"
      />
      <div className="mt-[6pt] text-[9pt]/[1.3]">
        {header.lines.map((line) => (
          <div
            key={line.map((c) => c.label).join("|")}
            className="not-first:mt-[1pt]"
          >
            {line.map((contact, index) => (
              <span key={contact.label}>
                {index > 0 && (
                  <span className="mx-[5pt] text-doc-muted">|</span>
                )}
                <Linked url={contact.url} mode={mode}>
                  {contact.label}
                </Linked>
              </span>
            ))}
          </div>
        ))}
      </div>
    </header>
  );
}

function Entry({ entry, mode }: { entry: EntryView; mode: Mode }) {
  const b = entry.block;
  const edit = mode.edit;
  return (
    <div data-block={b} className={blockClass(mode, b, entryClass)}>
      <div className={row}>
        <div className="min-w-0">
          <Linked url={entry.titleUrl} mode={mode}>
            <T
              field={entry.title}
              mode={mode}
              block={b}
              className="text-[10.2pt] font-bold"
            />
          </Linked>
          {entry.note && (
            <span className="italic">
              {" – "}
              <T field={entry.note} mode={mode} block={b} />
            </span>
          )}
        </div>
        {entry.period && <span className={aside}>{entry.period}</span>}
      </div>
      {(entry.subtitle || entry.place) && (
        <div className={row}>
          <span className="min-w-0 italic">
            {entry.subtitle && (
              <Linked url={entry.subtitleUrl} mode={mode}>
                <T field={entry.subtitle} mode={mode} block={b} />
              </Linked>
            )}
          </span>
          {entry.place && <span className={aside}>{entry.place}</span>}
        </div>
      )}
      {entry.tech && (
        <T
          field={entry.tech}
          mode={mode}
          block={b}
          as="div"
          className="text-doc-muted italic"
        />
      )}
      {entry.summary && (
        <T
          field={entry.summary}
          mode={mode}
          block={b}
          as="div"
          className="mt-[1.5pt]"
        />
      )}
      {entry.bullets.length > 0 && (
        <div className="mt-[1.5pt]">
          {entry.bullets
            .filter((bullet) => edit || bullet.text.value.trim())
            .map((bullet) => (
              <div key={bullet.id} className="mt-[0.6pt] flex">
                <span className="w-[9pt] shrink-0 pl-[1pt]">•</span>
                <T
                  field={bullet.text}
                  mode={mode}
                  block={b}
                  as="span"
                  className="min-w-0 flex-1"
                  placeholder={
                    bullet.local ? "Nouveau point (ce CV seulement)" : "…"
                  }
                  onEnter={
                    edit?.onBulletEnter
                      ? (before, after) =>
                          edit.onBulletEnter?.(b, bullet.id, before, after)
                      : undefined
                  }
                  onBackspaceAtStart={
                    edit?.onBulletBackspace
                      ? (text) => edit.onBulletBackspace?.(b, bullet.id, text)
                      : undefined
                  }
                />
              </div>
            ))}
        </div>
      )}
    </div>
  );
}

export function CvPaper({
  view,
  edit,
  links = true,
}: {
  view: CvView;
  edit?: PageEditing;
  links?: boolean;
}) {
  const mode: Mode = { edit, links };
  const labels = docLabels[view.lang];
  return (
    <div
      className={sheet(
        edit,
        "paper-cv px-[32pt] pt-[28pt] pb-[18pt] text-[9.3pt]/[1.26]",
      )}
      lang={view.lang}
    >
      <div className="paper-body">
        <Header header={view.header} mode={mode} />
        {view.sections.map((section) => {
          const block = `section:${section.kind}`;
          return (
            <section key={section.kind} className="mt-[8pt]">
              <T
                field={section.title}
                mode={mode}
                block={block}
                as="h2"
                className="mb-[4.5pt] border-b-[0.8pt] border-doc-ink pb-[1.5pt] text-[9.8pt] font-bold tracking-[0.5pt] uppercase break-after-avoid"
              />
              {section.kind === "summary" && (
                <div
                  data-block="summary"
                  className={blockClass(mode, "summary", entryClass)}
                >
                  <T
                    field={section.text}
                    mode={mode}
                    block="summary"
                    as="div"
                  />
                </div>
              )}
              {"entries" in section &&
                section.entries.map((entry) => (
                  <Entry key={entry.id} entry={entry} mode={mode} />
                ))}
              {section.kind === "skills" &&
                section.lines.map((line) => (
                  <div
                    key={line.id}
                    data-block={line.block}
                    className={blockClass(mode, line.block, "mb-[1.4pt]")}
                  >
                    <span className="font-bold">
                      <T field={line.label} mode={mode} block={line.block} />
                      {labels.colon.trimEnd()}
                    </span>{" "}
                    <T field={line.value} mode={mode} block={line.block} />
                  </div>
                ))}
            </section>
          );
        })}
      </div>
    </div>
  );
}

const plain = (key: string, value: string): Field => ({
  key,
  value,
  base: value,
  adapted: false,
});

export function LetterPaper({
  view,
  edit,
  links = true,
}: {
  view: LetterView;
  edit?: PageEditing;
  links?: boolean;
}) {
  const mode: Mode = { edit, links };
  const colon = docLabels[view.lang].colon;
  return (
    <div
      className={sheet(
        edit,
        "paper-letter px-[56pt] py-[36pt] text-[10.4pt]/[1.38]",
      )}
      lang={view.lang}
    >
      <div className="paper-body">
        <Header header={view.header} mode={mode} />
        <div className="mt-[30pt] flex justify-between gap-[24pt]">
          <T
            field={plain("recipient", view.recipient)}
            mode={mode}
            block="recipient"
            as="div"
            className="min-w-0 whitespace-pre-line"
            placeholder="Destinataire"
            multiline
          />
          {edit?.onDateClick ? (
            <button
              type="button"
              className={cn(editableClass, "shrink-0 text-right")}
              title="Changer le lieu ou la date"
              onClick={(e) => edit.onDateClick?.(e.currentTarget)}
            >
              {view.placeDate || "Lieu, date"}
            </button>
          ) : (
            <div className="shrink-0 text-right">{view.placeDate}</div>
          )}
        </div>
        <p className="mt-[22pt] font-bold">
          {view.subjectLabel}
          {colon}
          <T
            field={plain("subject", view.subject)}
            mode={mode}
            block="subject"
            placeholder="Objet de la lettre"
          />
        </p>
        <T
          field={plain("greeting", view.greeting)}
          mode={mode}
          block="greeting"
          as="p"
          className="mt-[18pt]"
          placeholder="Madame, Monsieur,"
        />
        {view.paragraphs.map((paragraph) => {
          const block = `p:${paragraph.id}`;
          if (!edit && !paragraph.text.trim()) return null;
          return (
            <div
              key={paragraph.id}
              data-block={block}
              className={blockClass(mode, block, "mt-[9pt]")}
            >
              <T
                field={plain(block, paragraph.text)}
                mode={mode}
                block={block}
                as="p"
                placeholder="Écrivez ici…"
                onEnter={
                  edit?.onParagraphEnter
                    ? (before, after) =>
                        edit.onParagraphEnter?.(paragraph.id, before, after)
                    : undefined
                }
                onBackspaceAtStart={
                  edit?.onParagraphBackspace
                    ? (text) => edit.onParagraphBackspace?.(paragraph.id, text)
                    : undefined
                }
              />
            </div>
          );
        })}
        <T
          field={plain("closing", view.closing)}
          mode={mode}
          block="closing"
          as="p"
          className="mt-[14pt]"
          placeholder="Bien à vous,"
        />
        <T
          field={plain("signature", view.signature)}
          mode={mode}
          block="signature"
          as="p"
          className="mt-[22pt] font-bold"
        />
      </div>
    </div>
  );
}
