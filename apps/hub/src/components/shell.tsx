"use client";

import { Button, cn, Kbd } from "@portfolio/ui";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { STATUS_LABEL } from "@/lib/labels";
import type { ApplicationStatus } from "@/server/enums";
import { searchKey } from "@/server/normalize";
import { NewApplicationDialog } from "./new-application";
import { isTyping } from "./ui";

export interface ShellApp {
  id: number;
  company: string;
  position: string;
  status: ApplicationStatus;
}

const NAV = [
  { href: "/", label: "Aujourd'hui", key: "1" },
  { href: "/applications", label: "Candidatures", key: "2" },
  { href: "/activities", label: "Démarches", key: "3" },
  { href: "/documents", label: "CV & lettres", key: "4" },
  { href: "/forem", label: "Relevé Forem", key: "5" },
];

export function Shell({
  apps,
  companies,
  children,
}: {
  apps: ShellApp[];
  companies: string[];
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [palette, setPalette] = useState(false);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((open) => !open);
        return;
      }
      if (isTyping(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "n" || e.key === "N") {
        e.preventDefault();
        setCreating(true);
      }
      const nav = NAV.find((item) => item.key === e.key);
      if (nav && !document.querySelector("dialog[open]")) router.push(nav.href);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router]);

  const active = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);

  return (
    <div className="flex min-h-dvh">
      <aside className="sticky top-0 flex h-dvh w-56 shrink-0 flex-col border-r border-border bg-surface/40 px-3 py-4 print:hidden">
        <Link href="/" className="px-2 font-display text-lg font-bold">
          Recherche d'emploi
        </Link>
        <Button
          variant="primary"
          size="sm"
          className="mt-4 justify-between"
          onClick={() => setCreating(true)}
        >
          Nouvelle candidature <Kbd className="bg-transparent">N</Kbd>
        </Button>
        <nav aria-label="Navigation" className="mt-4 flex flex-col gap-0.5">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active(item.href) ? "page" : undefined}
              className={cn(
                "flex items-center justify-between rounded-lg px-2.5 py-1.5 text-sm font-nav text-muted-foreground hover:bg-surface-hover hover:text-foreground",
                active(item.href) && "bg-surface-hover text-foreground",
              )}
            >
              {item.label}
              <span className="text-xs opacity-50">{item.key}</span>
            </Link>
          ))}
        </nav>
        <div className="mt-auto flex flex-col gap-1">
          <button
            type="button"
            onClick={() => setPalette(true)}
            className="flex items-center justify-between rounded-lg px-2.5 py-1.5 text-sm text-muted-foreground hover:bg-surface-hover hover:text-foreground"
          >
            Rechercher <Kbd>Ctrl K</Kbd>
          </button>
          <Link
            href="/settings"
            aria-current={active("/settings") ? "page" : undefined}
            className={cn(
              "rounded-lg px-2.5 py-1.5 text-sm text-muted-foreground hover:bg-surface-hover hover:text-foreground",
              active("/settings") && "bg-surface-hover text-foreground",
            )}
          >
            Paramètres et sauvegardes
          </Link>
          <ThemeToggle />
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-6 py-6 lg:px-10">{children}</main>
      <CommandPalette
        open={palette}
        onClose={() => setPalette(false)}
        apps={apps}
        onNew={() => {
          setPalette(false);
          setCreating(true);
        }}
      />
      <NewApplicationDialog
        open={creating}
        onClose={() => setCreating(false)}
        companies={companies}
      />
    </div>
  );
}

function ThemeToggle() {
  const [dark, setDark] = useState<boolean | null>(null);
  useEffect(() => {
    setDark(document.documentElement.classList.contains("dark"));
  }, []);
  if (dark === null) return null;
  return (
    <button
      type="button"
      onClick={() => {
        const next = !dark;
        setDark(next);
        document.documentElement.classList.toggle("dark", next);
        try {
          localStorage.setItem("hub-theme", next ? "dark" : "light");
        } catch {
          // private mode
        }
      }}
      className="rounded-lg px-2.5 py-1.5 text-left text-sm text-muted-foreground hover:bg-surface-hover hover:text-foreground"
    >
      {dark ? "Thème clair" : "Thème sombre"}
    </button>
  );
}

interface PaletteItem {
  key: string;
  label: string;
  hint?: string;
  run: () => void;
}

function CommandPalette({
  open,
  onClose,
  apps,
  onNew,
}: {
  open: boolean;
  onClose: () => void;
  apps: ShellApp[];
  onNew: () => void;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open && !el.open) {
      setQuery("");
      setIndex(0);
      el.showModal();
    } else if (!open && el.open) el.close();
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    const go = (href: string) => () => {
      onClose();
      router.push(href);
    };
    const all: PaletteItem[] = [
      { key: "new", label: "Nouvelle candidature", hint: "N", run: onNew },
      ...NAV.map((n) => ({
        key: n.href,
        label: n.label,
        hint: "Page",
        run: go(n.href),
      })),
      {
        key: "profile",
        label: "Modifier le profil",
        hint: "Page",
        run: go("/documents/profile"),
      },
      {
        key: "settings",
        label: "Paramètres et sauvegardes",
        hint: "Page",
        run: go("/settings"),
      },
      ...apps.map((a) => ({
        key: `app-${a.id}`,
        label: a.position ? `${a.company} — ${a.position}` : a.company,
        hint: STATUS_LABEL[a.status],
        run: go(`/applications/${a.id}`),
      })),
    ];
    const words = searchKey(query).split(/\s+/).filter(Boolean);
    return all
      .filter((item) => {
        const text = searchKey(`${item.label} ${item.hint ?? ""}`);
        return words.every((w) => text.includes(w));
      })
      .slice(0, 12);
  }, [apps, query, onClose, onNew, router]);

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape closes the native dialog
    <dialog
      ref={dialog}
      aria-label="Rechercher"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="m-auto mt-[12vh] w-[min(34rem,calc(100vw-2rem))] rounded-tile border border-border bg-background p-0 text-foreground shadow-xl backdrop:bg-backdrop"
    >
      {open && (
        <div>
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setIndex((i) => Math.min(i + 1, items.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setIndex((i) => Math.max(i - 1, 0));
              } else if (e.key === "Enter") {
                e.preventDefault();
                items[index]?.run();
              }
            }}
            placeholder="Entreprise, poste, page…"
            aria-label="Rechercher"
            className="w-full border-b border-border bg-transparent px-4 py-3 text-sm outline-none"
          />
          <ul className="max-h-80 overflow-auto p-1.5">
            {items.map((item, i) => (
              <li key={item.key}>
                <button
                  type="button"
                  onMouseEnter={() => setIndex(i)}
                  onClick={item.run}
                  className={cn(
                    "flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm",
                    i === index && "bg-surface-hover",
                  )}
                >
                  <span className="truncate">{item.label}</span>
                  {item.hint && (
                    <span className="ml-3 shrink-0 text-xs text-muted-foreground">
                      {item.hint}
                    </span>
                  )}
                </button>
              </li>
            ))}
            {items.length === 0 && (
              <li className="px-3 py-4 text-sm text-muted-foreground">
                Aucun résultat.
              </li>
            )}
          </ul>
        </div>
      )}
    </dialog>
  );
}
