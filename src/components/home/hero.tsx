import { Link } from "@tanstack/react-router";

import { ui } from "../../content/ui.ts";
import { say } from "../../cv/text.ts";
import {
  entries,
  headline,
  profile,
  site,
  skillGroups,
} from "../../lib/content.ts";
import type { Locale } from "../../lib/i18n.ts";
import { buttonClass, iconButtonClass } from "../ui/button.ts";
import { GitHub, LinkedIn, Mail, Paper } from "../ui/glyphs.ts";
import { Icon } from "../ui/icon.tsx";
import { textLink } from "../ui/links.tsx";
import { container } from "./section.tsx";

/** "French – Native" and "English – C1, …" → "French, English (C1)". */
function spokenLanguages(locale: Locale) {
  const items = skillGroups().find((g) => g.id === "languages")?.items ?? [];
  return items
    .map((item, index) => {
      const [name, level = ""] = say(item, locale).split(" – ");
      const cefr = /\b[ABC][12]\b/.exec(level)?.[0];
      // French writes a language's name in lower case inside a list.
      const shown = index && locale === "fr" ? name.toLowerCase() : name;
      return cefr ? `${shown} (${cefr})` : shown;
    })
    .join(", ");
}

export function Hero({ locale }: { locale: Locale }) {
  const t = ui[locale];
  const { role, field } = headline(locale);
  const internship = entries("experience")[0];

  return (
    <section
      id="top"
      aria-labelledby="top-title"
      tabIndex={-1}
      className={`${container} pt-7 pb-8 sm:py-14 lg:py-12`}
    >
      <p className="flex flex-wrap items-center gap-x-2 text-meta font-semibold">
        <span aria-hidden="true" className="size-2.5 rounded-full bg-green" />
        {site.availability[locale]}
        <span className="font-normal text-ink-2">
          · {say(profile.contact.location.city, locale)}
        </span>
      </p>
      <h1
        id="top-title"
        className="mt-3 text-[clamp(2.75rem,11vw,5.5rem)] leading-none font-extrabold sm:mt-5"
      >
        {profile.name}
      </h1>
      {/* From `lg`, what I do and what I offer sit side by side, so the first
          project shows without scrolling. */}
      <div className="lg:mt-8 lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-12">
        <p className="mt-3 font-display text-xl leading-snug font-semibold tracking-tight sm:mt-5 sm:text-3xl lg:mt-0">
          {role}
          <span className="block text-ink-2">{field}</span>
        </p>
        <div>
          <p className="mt-4 max-w-2xl sm:mt-6 sm:text-xl lg:mt-0">
            {site.pitch[locale]}
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-2 sm:mt-8 sm:gap-3">
            <Link
              to="/$locale/cv"
              params={{ locale }}
              className={buttonClass("primary", "px-4 sm:px-5")}
            >
              <Icon glyph={Paper} className="max-sm:hidden" />
              {t.actions.viewCv}
            </Link>
            <a
              href={`mailto:${profile.contact.email}`}
              className={buttonClass("secondary", "px-4 sm:px-5")}
            >
              <Icon glyph={Mail} className="max-sm:hidden" />
              {t.actions.email}
            </a>
            <span className="flex gap-2 sm:gap-3">
              {profile.contact.links.map((link) => {
                const linkedin = /linkedin/.test(link.url);
                return (
                  <a
                    key={link.url}
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`${linkedin ? "LinkedIn" : "GitHub"} ${t.labels.newTab}`}
                    className={iconButtonClass("secondary")}
                  >
                    <Icon glyph={linkedin ? LinkedIn : GitHub} />
                  </a>
                );
              })}
            </span>
          </div>

          <p className="mt-5 text-meta text-ink-2 sm:mt-7">
            <a href="#experience" className={`text-ink ${textLink}`}>
              {t.labels.internshipAt} {say(internship.subtitle, locale)}
            </a>{" "}
            ({internship.period?.start.slice(0, 4)}) · {spokenLanguages(locale)}
          </p>
        </div>
      </div>
    </section>
  );
}
