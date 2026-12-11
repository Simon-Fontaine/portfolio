import { ui } from "../../content/ui.ts";
/** Experience, skills and education. */
import { formatPeriod, formatPlace, say } from "../../cv/text.ts";
import { entries, site, skillGroups } from "../../lib/content.ts";
import type { Locale } from "../../lib/i18n.ts";
import type { Entry } from "../../lib/schema.ts";
import { ExternalLink } from "../ui/links.tsx";
import { Section } from "./section.tsx";

/** One job or degree: title, where and when, then what it was. */
function Item({ item, locale }: { item: Entry; locale: Locale }) {
  const t = ui[locale];
  const organisation = say(item.subtitle, locale);
  return (
    <article className="max-w-3xl">
      <h3 className="text-xl font-bold sm:text-2xl">
        {say(item.title, locale)}
      </h3>
      <p className="mt-1 text-meta text-ink-2">
        <span className="font-semibold text-ink">
          {item.url ? (
            <ExternalLink href={item.url} newTab={t.labels.newTab}>
              {organisation}
            </ExternalLink>
          ) : (
            organisation
          )}
        </span>
        {item.period && ` · ${formatPeriod(item.period, locale)}`}
        {item.location && ` · ${formatPlace(item.location, locale)}`}
      </p>
      {item.summary && <p className="mt-3">{say(item.summary, locale)}</p>}
      {item.highlights && (
        <ul className="mt-3 list-disc space-y-2 pl-5 marker:text-accent">
          {item.highlights.map((h) => (
            <li key={h.id}>{say(h.text, locale)}</li>
          ))}
        </ul>
      )}
      {item.tags && (
        <p className="mt-4 text-meta text-ink-2">{item.tags.join(", ")}</p>
      )}
    </article>
  );
}

export function Experience({ locale }: { locale: Locale }) {
  return (
    <Section id="experience" title={ui[locale].sections.experience}>
      <div className="space-y-10">
        {entries("experience").map((item) => (
          <Item key={item.id} item={item} locale={locale} />
        ))}
      </div>
    </Section>
  );
}

export function Skills({ locale }: { locale: Locale }) {
  const t = ui[locale];
  const row = (key: string, term: string, details: string) => (
    <div
      key={key}
      className="grid gap-x-6 border-t border-line py-4 first:border-t-0 first:pt-0 sm:grid-cols-[13rem_minmax(0,1fr)]"
    >
      <dt className="font-semibold">{term}</dt>
      <dd>{details}</dd>
    </div>
  );
  return (
    <Section id="skills" title={t.sections.skills}>
      <dl>
        {skillGroups().map((group) => {
          const items = group.items.map((item) => say(item, locale));
          return row(
            group.id,
            say(group.name, locale),
            items.join(group.id === "languages" ? " · " : ", "),
          );
        })}
      </dl>
    </Section>
  );
}

export function Education({ locale }: { locale: Locale }) {
  const all = entries("education");
  return (
    <Section id="education" title={ui[locale].sections.education}>
      <div className="space-y-10">
        {site.education.map((id) => {
          const item = all.find((entry) => entry.id === id);
          return item && <Item key={id} item={item} locale={locale} />;
        })}
      </div>
    </Section>
  );
}
