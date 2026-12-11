import { ui } from "../../content/ui.ts";
/**
 * The projects, in three weights (site.json): two with a large picture, two
 * as cards with their details folded, the others as a short list.
 */
import { say } from "../../cv/text.ts";
import { entries, site } from "../../lib/content.ts";
import type { Locale } from "../../lib/i18n.ts";
import type { Entry } from "../../lib/schema.ts";
import { ExternalLink } from "../ui/links.tsx";
import { Picture } from "../ui/picture.tsx";
import { Section } from "./section.tsx";

interface Props {
  project: Entry;
  locale: Locale;
}

function Eyebrow({ project, locale }: Props) {
  return (
    <p className="text-meta text-ink-2">
      {say(project.note, locale)}
      {project.period && ` · ${project.period.start.slice(0, 4)}`}
    </p>
  );
}

function Links({ project, locale }: Props) {
  const t = ui[locale];
  const link = (href: string, label: string) => (
    <ExternalLink
      href={href}
      newTab={t.labels.newTab}
      className="inline-block py-1"
    >
      {label}
      <span className="sr-only"> ({say(project.title, locale)})</span>
    </ExternalLink>
  );
  return (
    <p className="flex flex-wrap gap-x-6 font-semibold">
      {project.url &&
        link(
          project.url,
          /youtu/.test(project.url) ? t.actions.video : t.actions.demo,
        )}
      {project.repository && link(project.repository, t.actions.source)}
    </p>
  );
}

function Bullets({ project, locale }: Props) {
  return (
    <ul className="list-disc space-y-2 pl-5 marker:text-accent">
      {project.highlights?.map((h) => (
        <li key={h.id}>{say(h.text, locale)}</li>
      ))}
    </ul>
  );
}

const tags = (project: Entry) => project.tags?.join(", ");

function Feature({
  project,
  locale,
  first,
}: Props & {
  first: boolean;
}) {
  const t = ui[locale];
  const image = site.projects[project.id].image;
  const id = `project-${project.id}`;
  return (
    <article aria-labelledby={id}>
      {image && (
        <Picture
          src={typeof image.src === "string" ? image.src : image.src[locale]}
          alt={say(image.alt, locale)}
          width={image.width}
          height={image.height}
          missing={t.labels.imageMissing}
          priority={first}
          // The screenshots are light: take the edge off in the dark.
          className="rounded-2xl border border-line dark:brightness-90"
        />
      )}
      <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-12">
        <div className="space-y-3">
          <h3 id={id} className="text-3xl font-bold sm:text-4xl">
            {say(project.title, locale)}
          </h3>
          <Eyebrow project={project} locale={locale} />
          <p className="text-lg">{say(project.summary, locale)}</p>
          <Links project={project} locale={locale} />
        </div>
        <div>
          <h4 className="sr-only">{t.labels.contribution}</h4>
          <Bullets project={project} locale={locale} />
          <p className="mt-4 text-meta text-ink-2">{tags(project)}</p>
        </div>
      </div>
    </article>
  );
}

function Card({ project, locale }: Props) {
  const t = ui[locale];
  const id = `project-${project.id}`;
  return (
    <article
      aria-labelledby={id}
      className="flex flex-col gap-3 rounded-2xl bg-fill p-5 sm:p-7"
    >
      <h4 id={id} className="font-display text-2xl font-bold tracking-tight">
        {say(project.title, locale)}
      </h4>
      <Eyebrow project={project} locale={locale} />
      <p>{say(project.summary, locale)}</p>
      <p className="text-meta text-ink-2">{tags(project)}</p>
      <details className="group">
        <summary className="-mx-2 flex min-h-11 press cursor-pointer list-none items-center gap-2 rounded-lg px-2 font-semibold [&::-webkit-details-marker]:hidden">
          <span
            aria-hidden="true"
            className="text-accent transition-transform group-open:rotate-45"
          >
            +
          </span>
          {t.labels.contribution}
        </summary>
        <div className="pt-2">
          <Bullets project={project} locale={locale} />
        </div>
      </details>
      <div className="mt-auto">
        <Links project={project} locale={locale} />
      </div>
    </article>
  );
}

function Row({ project, locale }: Props) {
  const image = site.projects[project.id].image;
  return (
    <li className="flex gap-4 border-t border-line py-5 sm:gap-6">
      {image && (
        <div className="size-14 shrink-0 overflow-hidden rounded-xl bg-plate p-1">
          <Picture
            src={typeof image.src === "string" ? image.src : image.src[locale]}
            alt=""
            width={image.width}
            height={image.height}
            missing=""
            className="size-full! bg-transparent object-contain"
          />
        </div>
      )}
      <div className="min-w-0 space-y-1">
        <h4 className="font-display text-xl font-bold tracking-tight">
          {say(project.title, locale)}
        </h4>
        <Eyebrow project={project} locale={locale} />
        <p>{say(project.summary, locale)}</p>
        <p className="text-meta text-ink-2">{tags(project)}</p>
        <Links project={project} locale={locale} />
      </div>
    </li>
  );
}

export function Work({ locale }: { locale: Locale }) {
  const t = ui[locale];
  const projects = entries("projects");
  const tier = (name: "feature" | "card" | "list") =>
    projects.filter((p) => (site.projects[p.id]?.tier ?? "list") === name);

  return (
    <Section id="work" title={t.sections.work} wide>
      <div className="space-y-16 sm:space-y-24">
        {tier("feature").map((project, index) => (
          <Feature
            key={project.id}
            project={project}
            locale={locale}
            first={index === 0}
          />
        ))}
      </div>
      <div className="mt-14 grid gap-5 sm:mt-20 md:grid-cols-2">
        {tier("card").map((project) => (
          <Card key={project.id} project={project} locale={locale} />
        ))}
      </div>
      <h3 className="mt-14 mb-4 text-xl font-bold">{t.sections.more}</h3>
      <ul>
        {tier("list").map((project) => (
          <Row key={project.id} project={project} locale={locale} />
        ))}
      </ul>
    </Section>
  );
}
