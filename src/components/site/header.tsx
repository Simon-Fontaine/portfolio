import { Link, useRouterState } from "@tanstack/react-router";
import type { MouseEvent } from "react";

import { ui } from "../../content/ui.ts";
import { profile } from "../../lib/content.ts";
import { type Locale, localeInfo, otherLocale } from "../../lib/i18n.ts";
import { buttonClass, iconButtonClass } from "../ui/button.ts";
import { Cross, Globe, Menu, Moon, Paper, Sun } from "../ui/glyphs.ts";
import { Icon } from "../ui/icon.tsx";

const sections = ["work", "experience", "skills", "contact"] as const;

/** The section being read: the last one to start above a third of the screen. */
function currentSection() {
  let current = "";
  for (const section of document.querySelectorAll("main section[id]"))
    if (section.getBoundingClientRect().top <= window.innerHeight / 3)
      current = section.id;
  return current === "top" ? "" : current;
}

/** The same page in the other language, on the same section. */
function LanguageSwitch({ locale }: { locale: Locale }) {
  const other = otherLocale(locale);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const href = pathname.replace(/^\/(fr|en)(?=\/|$)/, `/${other}`);
  const keepPlace = (event: MouseEvent<HTMLAnchorElement>) => {
    const id = currentSection();
    event.currentTarget.href = id ? `${href}#${id}` : href;
  };
  return (
    <a
      href={href}
      hrefLang={other}
      lang={other}
      aria-label={ui[locale].nav.language}
      title={localeInfo[other].name}
      onClick={keepPlace}
      className={buttonClass("ghost", "gap-1.5 px-2.5")}
    >
      <Icon glyph={Globe} />
      {other.toUpperCase()}
    </a>
  );
}

function ThemeToggle({ label }: { label: string }) {
  const toggle = () => {
    const dark = !document.documentElement.classList.contains("dark");
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (document.startViewTransition && !still)
      document.startViewTransition(() => window.setTheme(dark));
    else window.setTheme(dark);
  };
  return (
    <button
      type="button"
      aria-label={label}
      onClick={toggle}
      className={iconButtonClass("ghost")}
    >
      {/* The icon shows the theme you would switch to. */}
      <Icon glyph={Moon} className="dark:hidden" />
      <Icon glyph={Sun} className="hidden dark:block" />
    </button>
  );
}

const closeMenu = () => document.getElementById("menu")?.hidePopover();

export function Header({ locale }: { locale: Locale }) {
  const t = ui[locale];
  const links = (className: string) =>
    sections.map((id) => (
      <li key={id}>
        <Link
          to="/$locale"
          params={{ locale }}
          hash={id}
          onClick={closeMenu}
          className={className}
        >
          {t.nav[id]}
        </Link>
      </li>
    ));
  const cv = (className: string) => (
    <Link
      to="/$locale/cv"
      params={{ locale }}
      onClick={closeMenu}
      aria-label={t.actions.viewCv}
      className={buttonClass("secondary", className)}
    >
      <Icon glyph={Paper} className="size-4" />
      {t.actions.cv}
    </Link>
  );

  return (
    <header
      data-chrome
      className="sticky top-0 z-40 border-b border-line bg-bg/90 backdrop-blur-md [view-transition-name:header]"
    >
      <a
        href="#main"
        className="absolute top-2 left-2 z-50 -translate-y-24 rounded-full bg-accent px-4 py-2 font-semibold text-accent-ink focus:translate-y-0"
      >
        {t.nav.skip}
      </a>
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-1 px-5 sm:px-8">
        <Link
          to="/$locale"
          params={{ locale }}
          className="mr-auto inline-flex h-11 press items-center font-display text-lg font-bold tracking-tight whitespace-nowrap sm:text-xl"
        >
          {profile.name}
        </Link>
        {/* From `lg`: the French labels do not fit a tablet held upright. */}
        <nav aria-label={t.nav.label} className="mr-2 hidden lg:block">
          <ul className="flex">{links(buttonClass("ghost", "px-3.5"))}</ul>
        </nav>
        {cv("hidden sm:inline-flex")}
        <LanguageSwitch locale={locale} />
        <ThemeToggle label={t.nav.theme} />
        <button
          type="button"
          popoverTarget="menu"
          aria-label={t.nav.open}
          className={iconButtonClass("ghost", "-mr-2 lg:hidden")}
        >
          <Icon glyph={Menu} />
        </button>
      </div>
      <div
        id="menu"
        popover="auto"
        className="fixed inset-x-0 top-16 bottom-auto m-0 w-full max-w-none border-b border-line bg-bg px-5 py-3 text-ink shadow-paper lg:hidden"
      >
        <nav aria-label={t.nav.label}>
          <ul>
            {links(
              "press flex h-12 items-center rounded-xl text-lg font-semibold",
            )}
          </ul>
        </nav>
        <div className="mt-2 flex gap-2 border-t border-line pt-3">
          {cv("flex-1")}
          <button
            type="button"
            popoverTarget="menu"
            popoverTargetAction="hide"
            aria-label={t.nav.close}
            className={iconButtonClass("secondary")}
          >
            <Icon glyph={Cross} />
          </button>
        </div>
      </div>
    </header>
  );
}
