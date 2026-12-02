import Image from "next/image";
import type { ReactNode } from "react";
import { ExternalLink, Section, TechList } from "@/components/section";
import { BulletList, InlineList, subhead } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { Content } from "@/lib/content";
import { formatPeriod, lowerFirst } from "@/lib/format";

type Project = Content["profile"]["projects"][number];

/** A filled surface: the facts of a featured project, each smaller project. */
const panel = "rounded-panel bg-surface p-[clamp(1.25rem,3vw,1.75rem)]";

/** One line of a featured project's facts: its label, then the value. */
function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-[0.875rem] font-label text-muted-foreground">
        {label}
      </dt>
      <dd>{children}</dd>
    </div>
  );
}

export function ProjectsSection({ content }: { content: Content }) {
  const { profile: p, t, locale } = content;
  const featured = p.projects.filter((project) => project.featured);
  const others = p.projects.filter((project) => !project.featured);
  const date = (project: Project) =>
    project.period &&
    formatPeriod(project.period, locale, t.labels.present, "long");

  const links = (project: Project) =>
    (project.repository || project.demo) && (
      <p className="mt-5 flex flex-wrap gap-x-6 gap-y-1 font-semibold">
        {project.demo && (
          <ExternalLink href={project.demo} newTabLabel={t.labels.newTab}>
            {t.actions.demo}
          </ExternalLink>
        )}
        {project.repository && (
          <ExternalLink href={project.repository} newTabLabel={t.labels.newTab}>
            <span aria-hidden="true">{t.actions.sourceCode}</span>
            <span className="sr-only">{t.labels.onGithub(project.name)}</span>
          </ExternalLink>
        )}
      </p>
    );

  return (
    <Section id="projects" title={t.sections.projects}>
      {/* Featured projects: the story on one side, the facts on the other.
          The sides alternate from one project to the next. */}
      <div className="grid gap-16">
        {featured.map((project, index) => (
          <article
            key={project.id}
            aria-labelledby={`project-${project.id}`}
            className="grid items-start gap-x-12 gap-y-7 lg:grid-cols-12"
          >
            <div
              className={cn("lg:col-span-7", index % 2 === 1 && "lg:order-2")}
            >
              <h3
                id={`project-${project.id}`}
                className="text-[clamp(1.75rem,4vw,2.25rem)]"
              >
                {project.name}
              </h3>
              <p className="mt-4 text-lg">{project.summary}</p>
              {project.highlights && (
                <>
                  <h4 className={cn(subhead, "mt-7")}>
                    {t.labels.contribution}
                  </h4>
                  <BulletList items={project.highlights} className="mt-3" />
                </>
              )}
            </div>
            <div className={cn(panel, "lg:col-span-5")}>
              {project.screenshot && (
                <Image
                  src={project.screenshot.src}
                  alt={project.screenshot.alt}
                  width={1600}
                  height={1000}
                  sizes="(min-width: 1024px) 24rem, 92vw"
                  className="mb-6 h-auto w-full rounded-tile"
                />
              )}
              <dl className="grid gap-3.5">
                <Fact label={t.labels.context}>{project.context}</Fact>
                {project.period && (
                  <Fact label={t.labels.date}>{date(project)}</Fact>
                )}
                <Fact label={t.labels.technologies}>
                  <InlineList items={project.tech} />
                </Fact>
              </dl>
              {links(project)}
            </div>
          </article>
        ))}
      </div>

      {/* Smaller projects. */}
      {others.length > 0 && (
        <>
          <h3 className={cn(subhead, "mt-16")}>{t.labels.moreProjects}</h3>
          <ul className="mt-5 grid gap-5 md:grid-cols-2">
            {others.map((project) => (
              <li key={project.id} className={panel}>
                <article>
                  <div className="flex items-center gap-4">
                    {project.image && (
                      <Image
                        src={project.image.src}
                        alt={project.image.alt}
                        width={48}
                        height={48}
                        className="size-12 shrink-0 rounded-tile bg-white object-contain p-1"
                      />
                    )}
                    <div className="min-w-0">
                      <h4 className="font-display text-2xl leading-tight font-bold tracking-tight">
                        {project.name}
                      </h4>
                      <p className="text-meta text-muted-foreground">
                        {[project.context, lowerFirst(date(project))]
                          .filter(Boolean)
                          .join(", ")}
                      </p>
                    </div>
                  </div>
                  <p className="mt-4">{project.summary}</p>
                  <TechList
                    items={project.tech}
                    label={t.labels.technologies}
                    className="mt-4"
                  />
                  {links(project)}
                </article>
              </li>
            ))}
          </ul>
        </>
      )}
    </Section>
  );
}
