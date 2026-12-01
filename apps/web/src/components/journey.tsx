"use client";

import type { Locale } from "@portfolio/content";
import { buttonVariants, cn } from "@portfolio/ui";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { brandLink, containerPage } from "@/lib/styles";
import {
  CloseIcon,
  DownloadIcon,
  MenuIcon,
  type StepId,
  sectionIcons,
} from "./icons";
import { LanguageSwitch } from "./language-switch";
import { ThemeToggle } from "./theme-toggle";

export interface Step {
  id: StepId;
  label: string;
}

/**
 * Interpolates between section start positions at a reading line placed at
 * 30% of the viewport, so the progress track fills continuously while scrolling.
 */
export function getScrollProgress(
  starts: number[],
  scroll: number,
  viewport: number,
  page: number,
) {
  if (starts.length === 0 || scroll <= 1) return { active: 0, progress: 0 };
  if (scroll + viewport >= page - 2)
    return { active: starts.length - 1, progress: 1 };
  const marker = scroll + viewport * 0.3;
  let active = 0;
  for (let i = 0; i < starts.length; i++) if (marker >= starts[i]) active = i;
  const next = starts[active + 1];
  const fraction =
    next === undefined
      ? 0
      : Math.min(
          1,
          Math.max(0, (marker - starts[active]) / (next - starts[active])),
        );
  return {
    active,
    progress: starts.length < 2 ? 1 : (active + fraction) / (starts.length - 1),
  };
}

function useScrollProgress(idList: string, enabled: boolean) {
  const [state, setState] = useState({ active: 0, progress: 0 });
  useEffect(() => {
    if (!enabled) return setState({ active: 0, progress: 0 });
    const ids = idList.split(",");
    let frame = 0;
    let starts: number[] = [];
    const measure = () => {
      starts = ids.flatMap((id) => {
        const el = document.getElementById(id);
        return el ? [el.getBoundingClientRect().top + window.scrollY] : [];
      });
    };
    const update = () => {
      frame = 0;
      const next = getScrollProgress(
        starts,
        window.scrollY,
        window.innerHeight,
        document.documentElement.scrollHeight,
      );
      setState((prev) =>
        prev.active === next.active &&
        Math.abs(prev.progress - next.progress) < 0.002
          ? prev
          : next,
      );
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const resize = () => {
      measure();
      schedule();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(document.body);
    resize();
    window.addEventListener("scroll", schedule, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("scroll", schedule);
    };
  }, [idList, enabled]);
  return state;
}

function Steps({
  steps,
  locale,
  home,
  active,
  progress,
  onNavigate,
}: {
  steps: Step[];
  locale: Locale;
  home: boolean;
  active: number;
  progress: number;
  onNavigate?: (id: string) => void;
}) {
  return (
    <div className="relative pl-3.5">
      <span
        className="absolute inset-y-2 left-0 w-0.5 overflow-hidden rounded-[1px] bg-border"
        aria-hidden="true"
      >
        <span
          className="block h-full origin-top bg-accent"
          style={{ transform: `scaleY(${home ? progress : 0})` }}
        />
      </span>
      <ol className="grid gap-0.5">
        {steps.map((step, index) => {
          const Icon = sectionIcons[step.id];
          return (
            <li key={step.id}>
              <a
                href={`/${locale}#${step.id}`}
                aria-current={home && index === active ? "location" : undefined}
                onClick={() => onNavigate?.(step.id)}
                className="flex min-h-11 items-center gap-3 rounded-tile px-3 font-[550] text-muted-foreground transition-[background-color,color] duration-120 ease-linear hover:bg-surface hover:text-foreground aria-[current]:bg-accent-soft aria-[current]:text-foreground aria-[current]:[&_svg]:text-accent [&_svg]:size-5 [&_svg]:shrink-0"
              >
                <Icon aria-hidden="true" />
                {step.label}
              </a>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function Journey({
  locale,
  name,
  steps,
  cv,
  labels,
}: {
  locale: Locale;
  name: string;
  steps: Step[];
  cv: { href: string; label: string };
  labels: {
    nav: string;
    open: string;
    close: string;
    menu: string;
    theme: string;
    language: string;
  };
}) {
  const pathname = usePathname();
  const home = pathname === `/${locale}`;
  const { active, progress } = useScrollProgress(
    steps.map((step) => step.id).join(","),
    home,
  );
  const dialog = useRef<HTMLDialogElement>(null);
  const brand = (
    <a href={`/${locale}`} className={brandLink}>
      {name}
    </a>
  );
  const download = (
    <a
      href={cv.href}
      download
      className={buttonVariants({ variant: "secondary" })}
    >
      <DownloadIcon aria-hidden="true" />
      {cv.label}
    </a>
  );

  const closeAndFocus = (id: string) => {
    dialog.current?.close();
    // Move focus to the section so keyboard users continue from there.
    setTimeout(
      () => document.getElementById(id)?.focus({ preventScroll: true }),
      0,
    );
  };

  return (
    <>
      {/* Large screens: fixed rail */}
      <aside className="hidden xl:fixed xl:inset-y-0 xl:left-0 xl:z-40 xl:flex xl:w-rail xl:flex-col xl:justify-between xl:gap-8 xl:overflow-y-auto xl:px-5 xl:pt-7 xl:pb-5 print:hidden">
        {brand}
        <nav aria-label={labels.nav}>
          <Steps
            steps={steps}
            locale={locale}
            home={home}
            active={active}
            progress={progress}
          />
        </nav>
        <div className="grid gap-2">
          {download}
          <div className="flex items-center justify-between">
            <LanguageSwitch locale={locale} label={labels.language} />
            <ThemeToggle label={labels.theme} />
          </div>
        </div>
      </aside>

      {/* Smaller screens: sticky top bar with a progress line */}
      <header className="sticky top-0 z-40 h-topbar bg-[color-mix(in_oklch,var(--background)_90%,transparent)] backdrop-blur-md xl:hidden print:hidden">
        <div className={cn(containerPage, "flex h-full items-center")}>
          <span className="-ml-3">{brand}</span>
          <div className="-mr-3 ml-auto flex items-center">
            <LanguageSwitch locale={locale} label={labels.language} compact />
            <ThemeToggle label={labels.theme} />
            <button
              type="button"
              className={buttonVariants({ variant: "ghost", size: "icon" })}
              aria-label={labels.open}
              aria-haspopup="dialog"
              onClick={() => dialog.current?.showModal()}
            >
              <MenuIcon aria-hidden="true" />
            </button>
          </div>
        </div>
        <span
          className="absolute inset-x-0 bottom-0 h-0.5 bg-border"
          aria-hidden="true"
        >
          <span
            className="block h-full origin-left bg-accent"
            style={{ transform: `scaleX(${home ? progress : 0})` }}
          />
        </span>
      </header>

      {/* biome-ignore lint/a11y/useKeyWithClickEvents: backdrop click is a mouse shortcut; keyboard users have Escape (native) and the close button. */}
      <dialog
        ref={dialog}
        className="menu-dialog m-0 ml-auto h-dvh max-h-none w-[min(21rem,100vw)] max-w-none bg-background text-foreground"
        aria-label={labels.menu}
        onClick={(event) => {
          // A click on the backdrop (outside the panel) closes the menu.
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
      >
        <div className="flex h-full flex-col gap-6 p-5">
          <div className="flex items-center justify-between">
            <span className="-ml-3">{brand}</span>
            <button
              type="button"
              className={buttonVariants({
                variant: "ghost",
                size: "icon",
                className: "-mr-2",
              })}
              aria-label={labels.close}
              onClick={() => dialog.current?.close()}
            >
              <CloseIcon aria-hidden="true" />
            </button>
          </div>
          <nav aria-label={labels.nav}>
            <Steps
              steps={steps}
              locale={locale}
              home={home}
              active={active}
              progress={progress}
              onNavigate={closeAndFocus}
            />
          </nav>
          <div className="mt-auto grid">{download}</div>
        </div>
      </dialog>
    </>
  );
}
