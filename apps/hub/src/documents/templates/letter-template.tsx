import type { Locale } from "@portfolio/content";
import type { Letter, LocalizedProfile, PrivateDetails } from "../engine/types";
import { DocumentHeader } from "./document-header";
import { InlineMarkdown } from "./inline-markdown";
import type { Labels } from "./labels";

/** Page CSS rules paired with `LetterTemplate` for deterministic A4 printing. */
export const LETTER_PAGE_CSS = `
@page {
  size: A4 portrait;
  margin: 36pt 56pt;
}
.print-document h1,
.print-document h2,
.print-document h3,
.print-document p,
.print-document li {
  text-wrap: normal;
  orphans: 2;
  widows: 2;
}
`;

function longDate(iso: string, lang: Locale) {
  return new Intl.DateTimeFormat(lang, {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${iso}T00:00:00Z`));
}

export function letterSubject(letter: Letter, labels: Labels) {
  return (
    letter.subject ??
    (letter.role
      ? `${labels.letter.application} – ${letter.role}`
      : labels.letter.unsolicited)
  );
}

/**
 * Single-page A4 cover letter sharing the CV header and typography.
 * Styled exclusively with Tailwind CSS utilities.
 */
export function LetterTemplate({
  profile: p,
  letter,
  labels,
  details = {},
}: {
  profile: LocalizedProfile;
  letter: Letter;
  labels: Labels;
  details?: PrivateDetails;
}) {
  const { lang } = letter;
  const place = letter.place ?? p.location.city;
  const date = longDate(letter.date, lang);
  const subject = letterSubject(letter, labels);

  return (
    <div
      lang={lang}
      className="bg-white font-document text-[10.4pt] leading-[1.38] text-doc-ink [font-feature-settings:'liga'_0,'clig'_0,'dlig'_0] [font-variant-ligatures:none] [hyphens:manual]"
    >
      <DocumentHeader profile={p} labels={labels} details={details} />

      <div className="mt-[30pt] flex items-start justify-between gap-[24pt]">
        <div className="min-w-0 flex-1">
          {letter.contact && <p className="m-0">{letter.contact}</p>}
          {letter.company && <p className="m-0">{letter.company}</p>}
          {letter.address.map((line) => (
            <p key={line} className="m-0">
              {line}
            </p>
          ))}
        </div>
        <p className="m-0 shrink-0 text-right">
          {lang === "fr" ? `${place}, le ${date}` : `${place}, ${date}`}
        </p>
      </div>

      <p className="mt-[22pt] mb-0 break-after-avoid font-bold">
        {labels.letter.subject}
        {labels.colon}
        {subject}
      </p>

      <p className="mt-[18pt] mb-0 break-after-avoid">
        {letter.greeting ?? labels.letter.greeting}
      </p>

      {letter.paragraphs.map((paragraph, index) => (
        <p
          // biome-ignore lint/suspicious/noArrayIndexKey: ordered letter paragraphs
          key={`${index}-${paragraph.slice(0, 24)}`}
          data-entry={`Paragraphe ${index + 1}`}
          className="mt-[9pt] mb-0"
        >
          <InlineMarkdown text={paragraph} />
        </p>
      ))}

      <div
        className="break-inside-avoid"
        data-entry="Formule de politesse et signature"
      >
        <p className="mt-[14pt] mb-0">
          {letter.closing ?? labels.letter.closing}
        </p>
        <p className="mt-[22pt] mb-0 font-bold">{p.name}</p>
      </div>
    </div>
  );
}
