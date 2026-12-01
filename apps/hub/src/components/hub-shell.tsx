"use client";

import { Badge, Button, Kbd } from "@portfolio/ui";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useEffect, useTransition } from "react";
import { switchLanguageAction } from "@/actions/hub-actions";
import { CommandPalette } from "./command-palette";
import { EmailInboxModal } from "./email-inbox-modal";
import { useHubUI } from "./hub-context";
import { QuickActivityModal } from "./quick-activity-modal";
import { QuickCreateModal } from "./quick-create-modal";
import { ShortcutsModal } from "./shortcuts-modal";

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  return target.isContentEditable;
}

export function HubShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [switchingLang, startLangTransition] = useTransition();
  const {
    lang,
    dict,
    theme,
    toggleTheme,
    openCreateApplication,
    openCreateActivity,
    openCommandPalette,
    openShortcuts,
    openEmailInbox,
    closeCommandPalette,
    closeCreateApplication,
    closeCreateActivity,
    closeShortcuts,
    closeEmailInbox,
  } = useHubUI();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        openCommandPalette();
        return;
      }
      if (e.key === "Escape") {
        closeCommandPalette();
        closeCreateApplication();
        closeCreateActivity();
        closeShortcuts();
        closeEmailInbox();
        return;
      }
      if (isEditableTarget(e.target) || e.metaKey || e.ctrlKey || e.altKey) {
        return;
      }
      if (e.key === "?") {
        e.preventDefault();
        openShortcuts();
      } else if (e.key.toLowerCase() === "c") {
        e.preventDefault();
        openCreateApplication();
      } else if (e.key.toLowerCase() === "a") {
        e.preventDefault();
        openCreateActivity();
      } else if (e.key === "/") {
        const searchInput = document.querySelector<HTMLInputElement>(
          "[data-hub-search='true']",
        );
        if (searchInput) {
          e.preventDefault();
          searchInput.focus();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    openCommandPalette,
    openCreateApplication,
    openCreateActivity,
    openShortcuts,
    closeCommandPalette,
    closeCreateApplication,
    closeCreateActivity,
    closeShortcuts,
    closeEmailInbox,
  ]);

  const navItems = [
    { href: "/", label: dict.nav.dashboard },
    { href: "/applications", label: dict.nav.applications },
    { href: "/companies", label: dict.nav.companies },
    { href: "/activities", label: dict.nav.activities },
    { href: "/documents", label: dict.nav.documents },
    { href: "/forem", label: dict.nav.forem },
    { href: "/settings", label: dict.nav.settings },
  ];

  function handleSwitchLang() {
    const next = lang === "fr" ? "en" : "fr";
    startLangTransition(async () => {
      await switchLanguageAction(next);
      router.refresh();
    });
  }

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <aside className="hidden w-56 shrink-0 flex-col border-r-2 border-border bg-surface/50 px-3 py-4 md:flex print:hidden">
        <Link href="/" className="mb-4 block px-2">
          <div className="font-display text-lg font-extrabold tracking-tight">
            {dict.appName}
          </div>
          <Badge tone="outline" className="mt-1 text-[10px]">
            {dict.localOnlyBadge}
          </Badge>
        </Link>

        <nav className="flex-1 space-y-1" aria-label="Main navigation">
          {navItems.map((item) => {
            const active =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center rounded-xl px-3 py-2 text-sm font-semi transition-colors ${
                  active
                    ? "bg-accent text-accent-foreground"
                    : "text-muted-foreground hover:bg-surface hover:text-foreground"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="mt-4 border-t border-border pt-3 text-xs text-muted-foreground">
          <button
            type="button"
            onClick={openShortcuts}
            className="flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 hover:bg-surface hover:text-foreground"
          >
            <span>{dict.topbar.shortcuts}</span>
            <Kbd>?</Kbd>
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-2 border-b-2 border-border bg-background/95 px-4 py-2.5 backdrop-blur-sm print:hidden">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={openCommandPalette}
              className="flex items-center gap-3 rounded-xl border-2 border-border bg-surface/60 px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:border-border-hover hover:text-foreground"
            >
              <span>{dict.topbar.searchPlaceholder}</span>
              <Kbd>Ctrl+K</Kbd>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => openEmailInbox()}
            >
              {dict.topbar.inboxDrop}
            </Button>
            <Button type="button" size="sm" onClick={openCreateApplication}>
              {dict.topbar.newApplication}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={switchingLang}
              onClick={handleSwitchLang}
              aria-label={dict.topbar.switchLang}
            >
              {lang === "fr" ? "EN" : "FR"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={toggleTheme}
              aria-label={
                theme === "dark"
                  ? dict.topbar.themeLight
                  : dict.topbar.themeDark
              }
            >
              {theme === "dark"
                ? dict.topbar.themeLight
                : dict.topbar.themeDark}
            </Button>
          </div>
        </header>

        {/* Mobile quick nav */}
        <nav
          aria-label="Mobile navigation"
          className="flex gap-1 overflow-x-auto border-b border-border bg-surface/40 px-3 py-2 md:hidden print:hidden"
        >
          {navItems.map((item) => {
            const active =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`shrink-0 rounded-pill px-3 py-1 text-xs font-semi ${
                  active
                    ? "bg-accent text-accent-foreground"
                    : "text-muted-foreground"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">
          {children}
        </main>
      </div>

      <CommandPalette />
      <QuickCreateModal />
      <QuickActivityModal />
      <EmailInboxModal />
      <ShortcutsModal />
    </div>
  );
}
