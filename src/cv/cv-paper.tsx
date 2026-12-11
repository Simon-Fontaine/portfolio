/**
 * The A4 sheet. Its markup and the `.paper*` classes (styles/print.css) are
 * set in points; applicant tracking systems read the text as written, so no
 * ligatures and no hyphenation.
 */
import type { ReactNode } from "react";

import type { CvEntry, CvView } from "./resolve.ts";

const linked = (url: string | undefined, children: ReactNode) =>
  url ? <a href={url}>{children}</a> : children;

function Entry({ entry }: { entry: CvEntry }) {
  return (
    <div className="paper-entry">
      <div className="paper-row">
        <div className="paper-row-main">
          {linked(
            entry.titleUrl,
            <span className="paper-entry-title">{entry.title}</span>,
          )}
          {entry.note && (
            <span className="paper-italic">
              {" – "}
              {entry.note}
            </span>
          )}
        </div>
        {entry.period && <span className="paper-aside">{entry.period}</span>}
      </div>
      {(entry.subtitle || entry.place) && (
        <div className="paper-row">
          <span className="paper-subtitle">
            {linked(entry.subtitleUrl, entry.subtitle)}
          </span>
          {entry.place && <span className="paper-aside">{entry.place}</span>}
        </div>
      )}
      {entry.tags && <div className="paper-tags">{entry.tags}</div>}
      {entry.summary && <div className="paper-summary">{entry.summary}</div>}
      {entry.bullets.length > 0 && (
        <div className="paper-bullets">
          {entry.bullets.map((bullet) => (
            <div key={bullet.id} className="paper-bullet">
              <span className="paper-bullet-mark">•</span>
              <span className="paper-bullet-text">{bullet.text}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function CvPaper({ view }: { view: CvView }) {
  return (
    <div className="paper" lang={view.lang}>
      <header>
        <div className="paper-name">{view.name}</div>
        <div className="paper-headline">{view.headline}</div>
        <div className="paper-contacts">
          {view.contacts.map((line) => (
            <div key={line[0].label} className="paper-contact-line">
              {line.map((contact, index) => (
                <span key={contact.label}>
                  {index > 0 && <span className="paper-contact-sep">|</span>}
                  {linked(contact.url, contact.label)}
                </span>
              ))}
            </div>
          ))}
        </div>
      </header>
      {view.sections.map((section) => (
        <section key={section.id} className="paper-section">
          <h2 className="paper-section-title">{section.title}</h2>
          {section.kind === "entries"
            ? section.entries.map((entry) => (
                <Entry key={entry.id} entry={entry} />
              ))
            : section.lines.map((line) => (
                <div key={line.id} className="paper-skill">
                  <span className="paper-skill-label">
                    {line.label}
                    {view.colon}
                  </span>{" "}
                  {line.value}
                </div>
              ))}
        </section>
      ))}
    </div>
  );
}
