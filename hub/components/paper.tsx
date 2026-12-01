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

function T({
  field,
  edit,
  block,
  as,
  className,
  placeholder,
  multiline,
  onEnter,
  onBackspaceAtStart,
}: {
  field: Field;
  edit?: PageEditing;
  block: string;
  as?: ElementType;
  className?: string;
  placeholder?: string;
  multiline?: boolean;
  onEnter?: (before: string, after: string) => void;
  onBackspaceAtStart?: (text: string) => void;
}) {
  const Tag = as ?? "span";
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
  edit,
  children,
}: {
  url?: string;
  edit?: PageEditing;
  children: ReactNode;
}) {
  if (!url || edit) return <>{children}</>;
  return <a href={url}>{children}</a>;
}

const blockClass = (
  edit: PageEditing | undefined,
  block: string,
  base: string,
) => (edit?.highlight === block ? `${base} is-highlighted` : base);

function Header({ header, edit }: { header: HeaderView; edit?: PageEditing }) {
  return (
    <header data-block="header" className={blockClass(edit, "header", "")}>
      <div className="doc-name">{header.name}</div>
      <T
        field={header.headline}
        edit={edit}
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
                {contact.url && !edit ? (
                  <a href={contact.url}>{contact.label}</a>
                ) : (
                  contact.label
                )}
              </span>
            ))}
          </div>
        ))}
      </div>
    </header>
  );
}

function Entry({ entry, edit }: { entry: EntryView; edit?: PageEditing }) {
  const b = entry.block;
  return (
    <div data-block={b} className={blockClass(edit, b, "cv-entry")}>
      <div className="cv-row">
        <div className="min-w-0">
          <Linked url={entry.titleUrl} edit={edit}>
            <T field={entry.title} edit={edit} block={b} className="cv-title" />
          </Linked>
          {entry.note && (
            <span className="cv-note">
              {" – "}
              <T field={entry.note} edit={edit} block={b} />
            </span>
          )}
        </div>
        {entry.period && <span className="cv-aside">{entry.period}</span>}
      </div>
      {(entry.subtitle || entry.place) && (
        <div className="cv-row">
          <span className="cv-subtitle min-w-0">
            {entry.subtitle && (
              <Linked url={entry.subtitleUrl} edit={edit}>
                <T field={entry.subtitle} edit={edit} block={b} />
              </Linked>
            )}
          </span>
          {entry.place && <span className="cv-aside">{entry.place}</span>}
        </div>
      )}
      {entry.tech && (
        <T
          field={entry.tech}
          edit={edit}
          block={b}
          as="div"
          className="cv-tech"
        />
      )}
      {entry.summary && (
        <T
          field={entry.summary}
          edit={edit}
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
                  edit={edit}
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

export function CvPaper({ view, edit }: { view: CvView; edit?: PageEditing }) {
  const labels = docLabels[view.lang];
  return (
    <div className="paper paper-cv" lang={view.lang}>
      <div className="paper-body">
        <Header header={view.header} edit={edit} />
        {view.sections.map((section) => {
          const block = `section:${section.kind}`;
          return (
            <section key={section.kind} className="cv-section">
              <T
                field={section.title}
                edit={edit}
                block={block}
                as="h2"
                className="cv-section-title"
              />
              {section.kind === "summary" && (
                <div
                  data-block="summary"
                  className={blockClass(edit, "summary", "cv-entry")}
                >
                  <T
                    field={section.text}
                    edit={edit}
                    block="summary"
                    as="div"
                  />
                </div>
              )}
              {"entries" in section &&
                section.entries.map((entry) => (
                  <Entry key={entry.id} entry={entry} edit={edit} />
                ))}
              {section.kind === "skills" &&
                section.lines.map((line) => (
                  <div
                    key={line.id}
                    data-block={line.block}
                    className={blockClass(edit, line.block, "cv-line")}
                  >
                    <span className="cv-label">
                      <T field={line.label} edit={edit} block={line.block} />
                      {labels.colon.trimEnd()}
                    </span>{" "}
                    <T field={line.value} edit={edit} block={line.block} />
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
}: {
  view: LetterView;
  edit?: PageEditing;
}) {
  const colon = docLabels[view.lang].colon;
  return (
    <div className="paper paper-letter" lang={view.lang}>
      <div className="paper-body">
        <Header header={view.header} edit={edit} />
        <div className="letter-meta">
          <T
            field={plain("recipient", view.recipient)}
            edit={edit}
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
            edit={edit}
            block="subject"
            placeholder="Objet de la lettre"
          />
        </p>
        <T
          field={plain("greeting", view.greeting)}
          edit={edit}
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
              className={blockClass(edit, block, "letter-paragraph")}
            >
              <T
                field={plain(block, paragraph.text)}
                edit={edit}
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
          edit={edit}
          block="closing"
          as="p"
          className="letter-closing"
          placeholder="Bien à vous,"
        />
        <T
          field={plain("signature", view.signature)}
          edit={edit}
          block="signature"
          as="p"
          className="letter-signature"
        />
      </div>
    </div>
  );
}
