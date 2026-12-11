import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { ui } from "../../content/ui.ts";
import { profile } from "../../lib/content.ts";
import type { Locale } from "../../lib/i18n.ts";
import { buttonClass } from "../ui/button.ts";
import { Paper } from "../ui/glyphs.ts";
import { Icon } from "../ui/icon.tsx";
import { ExternalLink, textLink } from "../ui/links.tsx";
import { Section } from "./section.tsx";

/** The label changes in place, so the button keeps its width. */
function CopyButton({
  value,
  label,
  done,
}: {
  value: string;
  label: string;
  done: string;
}) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = () =>
    navigator.clipboard.writeText(value).then(
      () => setCopied(true),
      // Without a clipboard, the address stays there to select.
      () => {},
    );
  return (
    <button type="button" onClick={copy} className={buttonClass("secondary")}>
      <span className="grid justify-items-center *:[grid-area:1/1]">
        <span className={copied ? "invisible" : undefined}>{label}</span>
        <span aria-hidden="true" className={copied ? undefined : "invisible"}>
          {done}
        </span>
      </span>
      <span className="sr-only" aria-live="polite">
        {copied ? done : ""}
      </span>
    </button>
  );
}

export function Contact({ locale }: { locale: Locale }) {
  const t = ui[locale];
  const { email, links } = profile.contact;
  return (
    <Section id="contact" title={t.sections.contact}>
      <p className="max-w-2xl text-lg">{t.contact.text}</p>
      <p className="mt-5">
        <a
          href={`mailto:${email}`}
          className={`font-display text-[clamp(1.25rem,6vw,2.5rem)] font-bold tracking-tight wrap-anywhere ${textLink}`}
        >
          {email}
        </a>
      </p>
      <div className="mt-6 flex flex-wrap gap-2">
        <CopyButton
          value={email}
          label={t.actions.copy}
          done={t.actions.copied}
        />
        <Link
          to="/$locale/cv"
          params={{ locale }}
          className={buttonClass("secondary")}
        >
          <Icon glyph={Paper} />
          {t.actions.viewCv}
        </Link>
      </div>
      <p className="mt-6 flex flex-wrap gap-x-6">
        {links.map((link) => (
          <ExternalLink
            key={link.url}
            href={link.url}
            newTab={t.labels.newTab}
            className="inline-block py-2"
          >
            {link.label}
          </ExternalLink>
        ))}
      </p>
    </Section>
  );
}
