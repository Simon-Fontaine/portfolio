import { CopyButton } from "@/components/copy-button";
import { Icon } from "@/components/icon";
import { ArrowDownBox } from "@/components/papicons";
import { ExternalLink, Section } from "@/components/section";
import { buttonClass, link } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { Content } from "@/lib/content";
import { cvHref } from "@/lib/cv";

export function ContactSection({ content }: { content: Content }) {
  const { profile: p, t, locale } = content;
  const linkedin = p.social.find((link) => link.id === "linkedin");
  return (
    <Section id="contact" title={t.sections.contact}>
      <p className="max-w-2xl text-lg">{t.contact.text}</p>
      <p className="mt-7">
        <a
          href={`mailto:${p.email}`}
          className={cn(
            link,
            "font-display text-[clamp(1.5rem,5.4vw,2.75rem)] leading-tight font-bold tracking-snug break-all",
          )}
        >
          {p.email}
        </a>
      </p>
      <div className="mt-7 flex flex-wrap items-center gap-2.5" data-keep-clear>
        <CopyButton
          value={p.email}
          label={t.actions.copyEmail}
          copiedLabel={t.actions.copied}
        />
        <a href={cvHref(locale)} download className={buttonClass("secondary")}>
          <Icon glyph={ArrowDownBox} size="lg" />
          {t.actions.downloadCv}
        </a>
      </div>
      {linkedin && (
        <p className="mt-7 text-muted-foreground">
          {t.contact.linkedin}{" "}
          <ExternalLink
            href={linkedin.url}
            newTabLabel={t.labels.newTab}
            className="font-semibold text-foreground"
          >
            LinkedIn
          </ExternalLink>
        </p>
      )}
    </Section>
  );
}
