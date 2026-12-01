import { formatPeriod, formatPlace, type Locale } from "@portfolio/content";
import type { ReactNode } from "react";
import type { LocalizedProfile, PrivateDetails } from "../engine/types";
import type { Labels } from "../render/labels";
import { DocumentHeader } from "./document-header";

/** Page CSS rules paired with `CvTemplate` for deterministic A4 printing. */
export const CV_PAGE_CSS = `
@page {
  size: A4 portrait;
  margin: 26pt 35pt 16pt 35pt;
}
.print-document h1,
.print-document h2,
.print-document h3,
.print-document p,
.print-document li,
.print-document dd {
  text-wrap: normal;
}
`;

function CvSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="mt-[8pt]">
      <h2 className="mt-0 mb-[4.5pt] break-after-avoid border-b-[0.8pt] border-doc-ink pb-[1.5pt] font-document text-[9.8pt] leading-[1.2] font-bold tracking-[0.5pt] text-doc-ink uppercase">
        {title}
      </h2>
      {children}
    </section>
  );
}

function LinkedText({
  url,
  className,
  children,
}: {
  url?: string;
  className?: string;
  children: string;
}) {
  if (!url) return <span className={className}>{children}</span>;
  return (
    <a href={url} className={`text-doc-ink no-underline ${className ?? ""}`}>
      {children}
    </a>
  );
}

function CvEntry({
  title,
  titleUrl,
  note,
  subtitle,
  subtitleUrl,
  tech,
  period,
  place,
  summary,
  highlights,
}: {
  title: string;
  titleUrl?: string;
  note?: string;
  subtitle?: string;
  subtitleUrl?: string;
  tech?: string[];
  period?: string;
  place?: string;
  summary?: string;
  highlights?: string[];
}) {
  return (
    <article className="mb-[5pt] last:mb-0 break-inside-avoid">
      <div className="flex items-baseline justify-between gap-[12pt]">
        <div className="min-w-0 flex-1">
          <LinkedText url={titleUrl} className="text-[10.2pt] font-bold">
            {title}
          </LinkedText>
          {note && <span className="ml-[3pt] italic">{` – ${note}`}</span>}
        </div>
        {period && (
          <span className="shrink-0 text-right text-doc-muted">{period}</span>
        )}
      </div>
      {(subtitle || place) && (
        <div className="flex items-baseline justify-between gap-[12pt]">
          <LinkedText url={subtitleUrl} className="italic">
            {subtitle ?? ""}
          </LinkedText>
          {place && (
            <span className="shrink-0 text-right text-doc-muted">{place}</span>
          )}
        </div>
      )}
      {tech?.length ? (
        <p className="m-0 text-doc-muted italic">{tech.join(", ")}</p>
      ) : null}
      {summary && <p className="mt-[1.5pt] mb-0">{summary}</p>}
      {highlights?.length ? (
        <ul className="mt-[1.5pt] mb-0 list-none p-0">
          {highlights.map((item) => (
            <li key={item} className="mt-[0.6pt] flex items-start">
              <span className="w-[9pt] shrink-0 pl-[1pt]" aria-hidden="true">
                •
              </span>
              <span className="flex-1">{item}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </article>
  );
}

/**
 * Single-column, ATS-friendly A4 CV styled exclusively with Tailwind CSS.
 * Used both for WYSIWYG live preview in the browser and headless PDF export.
 */
export function CvTemplate({
  profile: p,
  locale,
  labels,
  details = {},
}: {
  profile: LocalizedProfile;
  locale: Locale;
  labels: Labels;
  details?: PrivateDetails;
}) {
  const period = (value: Parameters<typeof formatPeriod>[0]) =>
    formatPeriod(value, locale, labels.present);
  const bullets = (items?: { text: string }[]) => items?.map((h) => h.text);

  const skillLines = [
    ...p.skills.map((group) => ({
      label: group.name,
      value: group.items.join(", "),
    })),
    {
      label: labels.sections.languages,
      value: p.languages
        .map((language) => `${language.name} – ${language.level}`)
        .join(labels.listSeparator),
    },
  ];

  return (
    <div
      lang={locale}
      className="bg-white font-document text-[9.15pt] leading-[1.25] text-doc-ink [font-feature-settings:'liga'_0,'clig'_0,'dlig'_0] [font-variant-ligatures:none]"
    >
      <DocumentHeader profile={p} labels={labels} details={details} />

      {p.experience.length > 0 && (
        <CvSection title={labels.sections.experience}>
          {p.experience.map((job) => (
            <CvEntry
              key={job.id}
              title={job.role}
              subtitle={job.organization}
              subtitleUrl={job.url}
              period={period(job.period)}
              place={formatPlace(job.location)}
              tech={job.tech}
              summary={job.summary}
              highlights={bullets(job.highlights)}
            />
          ))}
        </CvSection>
      )}

      {p.projects.length > 0 && (
        <CvSection title={labels.sections.projects}>
          {p.projects.map((project) => (
            <CvEntry
              key={project.id}
              title={project.name}
              titleUrl={project.demo ?? project.repository}
              note={project.context}
              period={project.period && period(project.period)}
              tech={project.tech}
              summary={project.summary}
              highlights={bullets(project.highlights)}
            />
          ))}
        </CvSection>
      )}

      {p.education.length > 0 && (
        <CvSection title={labels.sections.education}>
          {p.education.map((item) => (
            <CvEntry
              key={item.id}
              title={item.degree}
              subtitle={item.school}
              subtitleUrl={item.url}
              period={period(item.period)}
              place={formatPlace(item.location)}
              summary={item.summary}
            />
          ))}
        </CvSection>
      )}

      <CvSection title={labels.sections.skills}>
        {skillLines.map((line) => (
          <p key={line.label} className="mt-0 mb-[1.4pt] last:mb-0">
            <strong className="font-bold">
              {line.label}
              {labels.colon}
            </strong>
            {line.value}
          </p>
        ))}
      </CvSection>
    </div>
  );
}
