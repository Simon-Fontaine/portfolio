import { displayUrl, formatPlace } from "@portfolio/content";
import type { LocalizedProfile, PrivateDetails } from "../engine/types";
import type { Labels } from "../render/labels";

type ContactItem = { label: string; url?: string };

/**
 * Name, headline, and contact lines shared by both CV and Cover Letter.
 * Styled purely with Tailwind utility classes and the shared `--font-document` /
 * `--color-doc-*` theme tokens from `@portfolio/ui`.
 */
export function DocumentHeader({
  profile: p,
  labels,
  details = {},
}: {
  profile: LocalizedProfile;
  labels: Labels;
  details?: PrivateDetails;
}) {
  const contactLines: ContactItem[][] = [
    [
      { label: p.email, url: `mailto:${p.email}` },
      ...(details.phone
        ? [
            {
              label: details.phone,
              url: `tel:${details.phone.replaceAll(" ", "")}`,
            },
          ]
        : []),
      { label: formatPlace(p.location) },
    ],
    [
      {
        label: `${labels.portfolio}${labels.colon}${displayUrl(p.website)}`,
        url: p.website,
      },
      ...p.social.map((link) => ({ label: link.label, url: link.url })),
    ],
  ];

  return (
    <header>
      <h1 className="m-0 font-document text-[21pt] leading-[1.1] font-bold tracking-normal text-doc-ink">
        {p.name}
      </h1>
      <p className="mt-[2pt] mb-0 text-[11pt] leading-[1.26] text-doc-muted">
        {p.headline}
      </p>
      {contactLines.map((line, row) => (
        <p
          key={line[0].label}
          className={`mb-0 flex flex-wrap items-baseline text-[9pt] leading-[1.26] text-doc-ink ${
            row === 0 ? "mt-[6pt]" : "mt-[1pt]"
          }`}
        >
          {line.map((item, index) => (
            <span key={item.label} className="inline-flex items-baseline">
              {index > 0 && (
                <span className="mx-[5pt] text-doc-muted" aria-hidden="true">
                  |
                </span>
              )}
              {item.url ? (
                <a href={item.url} className="text-doc-ink no-underline">
                  {item.label}
                </a>
              ) : (
                <span>{item.label}</span>
              )}
            </span>
          ))}
        </p>
      ))}
    </header>
  );
}
