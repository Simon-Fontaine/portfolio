/**
 * The A4 pages. The same components are printed to PDF (from a server
 * component, without `edit`) and edited on screen (with `edit`): what you see
 * in the editor is what Chrome prints.
 */
import type { ElementType, ReactNode } from "react";
import type { CvView, EntryView, Field, HeaderView } from "~/lib/cv";
import { docLabels } from "~/lib/labels";
import type { LetterView } from "~/lib/letter";
import type { Lang } from "~/lib/types";
import { Editable } from "./editable";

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

const blockClass = (mode: Mode, block: string, base: string) =>
  mode.edit?.highlight === block ? `${base} is-highlighted` : base;

function Header({ header, mode }: { header: HeaderView; mode: Mode }) {
  return (
    <header data-block="header" className={blockClass(mode, "header", "")}>
      <div className="doc-name">{header.name}</div>
      <T
        field={header.headline}
        mode={mode}
        block="header"
        as="div"
        className="doc-headline"
        placeholder="Titre"
      />
      <div className="doc-contacts">
        {header.lines.map((line) => (
          <div key={line.map((c) => c.label).join("|")}>
            {line.map((contact, index) => (
              <span key={contact.label}>
                {index > 0 && <span className="doc-sep">|</span>}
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
    <div data-block={b} className={blockClass(mode, b, "cv-entry")}>
      <div className="cv-row">
        <div className="min-w-0">
          <Linked url={entry.titleUrl} mode={mode}>
            <T field={entry.title} mode={mode} block={b} className="cv-title" />
          </Linked>
          {entry.note && (
            <span className="cv-note">
              {" – "}
              <T field={entry.note} mode={mode} block={b} />
            </span>
          )}
        </div>
        {entry.period && <span className="cv-aside">{entry.period}</span>}
      </div>
      {(entry.subtitle || entry.place) && (
        <div className="cv-row">
          <span className="cv-subtitle min-w-0">
            {entry.subtitle && (
              <Linked url={entry.subtitleUrl} mode={mode}>
                <T field={entry.subtitle} mode={mode} block={b} />
              </Linked>
            )}
          </span>
          {entry.place && <span className="cv-aside">{entry.place}</span>}
        </div>
      )}
      {entry.tech && (
        <T
          field={entry.tech}
          mode={mode}
          block={b}
          as="div"
          className="cv-tech"
        />
      )}
      {entry.summary && (
        <T
          field={entry.summary}
          mode={mode}
          block={b}
          as="div"
          className="cv-summary"
        />
      )}
      {entry.bullets.length > 0 && (
        <div className="cv-bullets">
          {entry.bullets
            .filter((bullet) => edit || bullet.text.value.trim())
            .map((bullet) => (
              <div key={bullet.id} className="cv-bullet">
                <span className="cv-bullet-mark">•</span>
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
      className={edit ? "paper paper-cv paper-editing" : "paper paper-cv"}
      lang={view.lang}
    >
      <div className="paper-body">
        <Header header={view.header} mode={mode} />
        {view.sections.map((section) => {
          const block = `section:${section.kind}`;
          return (
            <section key={section.kind} className="cv-section">
              <T
                field={section.title}
                mode={mode}
                block={block}
                as="h2"
                className="cv-section-title"
              />
              {section.kind === "summary" && (
                <div
                  data-block="summary"
                  className={blockClass(mode, "summary", "cv-entry")}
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
                    className={blockClass(mode, line.block, "cv-line")}
                  >
                    <span className="cv-label">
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
      className={
        edit ? "paper paper-letter paper-editing" : "paper paper-letter"
      }
      lang={view.lang}
    >
      <div className="paper-body">
        <Header header={view.header} mode={mode} />
        <div className="letter-meta">
          <T
            field={plain("recipient", view.recipient)}
            mode={mode}
            block="recipient"
            as="div"
            className="letter-recipient min-w-0"
            placeholder="Destinataire"
            multiline
          />
          {edit?.onDateClick ? (
            <button
              type="button"
              className="editable shrink-0 text-right"
              title="Changer le lieu ou la date"
              onClick={(e) => edit.onDateClick?.(e.currentTarget)}
            >
              {view.placeDate || "Lieu, date"}
            </button>
          ) : (
            <div className="shrink-0 text-right">{view.placeDate}</div>
          )}
        </div>
        <p className="letter-subject">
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
          className="letter-greeting"
          placeholder="Madame, Monsieur,"
        />
        {view.paragraphs.map((paragraph) => {
          const block = `p:${paragraph.id}`;
          if (!edit && !paragraph.text.trim()) return null;
          return (
            <div
              key={paragraph.id}
              data-block={block}
              className={blockClass(mode, block, "letter-paragraph")}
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
          className="letter-closing"
          placeholder="Bien à vous,"
        />
        <T
          field={plain("signature", view.signature)}
          mode={mode}
          block="signature"
          as="p"
          className="letter-signature"
        />
      </div>
    </div>
  );
}
