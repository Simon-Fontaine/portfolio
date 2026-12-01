"use client";

import { cn, Kbd } from "@portfolio/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { STATUS_GROUP } from "@/lib/labels";
import type { ApplicationListItem } from "@/server/applications";
import { formatDate } from "@/server/dates";
import { searchKey } from "@/server/normalize";
import { isTyping, PageHeader, StatusBadge } from "./ui";

const TABS = [
  { id: "open", label: "En cours" },
  { id: "draft", label: "À envoyer" },
  { id: "closed", label: "Terminées" },
  { id: "all", label: "Toutes" },
] as const;
type Tab = (typeof TABS)[number]["id"];

export function ApplicationsList({ apps }: { apps: ApplicationListItem[] }) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("open");
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const search = useRef<HTMLInputElement>(null);

  const counts = useMemo(() => {
    const c = { open: 0, draft: 0, closed: 0, all: apps.length };
    for (const a of apps) c[STATUS_GROUP[a.status]]++;
    return c;
  }, [apps]);

  const shown = useMemo(() => {
    const words = searchKey(query).split(/\s+/).filter(Boolean);
    return apps.filter(
      (a) =>
        (tab === "all" || STATUS_GROUP[a.status] === tab) &&
        words.every((w) =>
          searchKey(
            `${a.company} ${a.position} ${a.location ?? ""} ${a.channel ?? ""}`,
          ).includes(w),
        ),
    );
  }, [apps, tab, query]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "/" && !isTyping(e.target)) {
        e.preventDefault();
        search.current?.focus();
        return;
      }
      if (isTyping(e.target) && e.target !== search.current) return;
      if (e.key === "j" || e.key === "ArrowDown") {
        if (e.key === "j" && isTyping(e.target)) return;
        e.preventDefault();
        setCursor((i) => Math.min(i + 1, shown.length - 1));
      } else if (e.key === "k" || e.key === "ArrowUp") {
        if (e.key === "k" && isTyping(e.target)) return;
        e.preventDefault();
        setCursor((i) => Math.max(i - 1, 0));
      } else if (e.key === "Enter" && shown[cursor]) {
        e.preventDefault();
        router.push(`/applications/${shown[cursor].id}`);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shown, cursor, router]);

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title="Candidatures"
        description={
          <>
            <Kbd>J</Kbd> <Kbd>K</Kbd> pour se déplacer, <Kbd>Entrée</Kbd> pour
            ouvrir, <Kbd>/</Kbd> pour filtrer.
          </>
        }
      />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label="Statut" className="flex gap-1">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => {
                setTab(t.id);
                setCursor(0);
              }}
              className={cn(
                "rounded-lg px-3 py-1.5 text-sm text-muted-foreground hover:bg-surface-hover",
                tab === t.id && "bg-surface-hover font-semi text-foreground",
              )}
            >
              {t.label} <span className="opacity-60">{counts[t.id]}</span>
            </button>
          ))}
        </div>
        <input
          ref={search}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setCursor(0);
          }}
          placeholder="Filtrer…"
          aria-label="Filtrer les candidatures"
          className="ml-auto min-h-9 w-56 rounded-lg border border-border bg-background px-3 text-sm outline-none focus:border-accent"
        />
      </div>
      {shown.length === 0 ? (
        <p className="rounded-tile border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
          Aucune candidature ici.
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-tile border border-border">
          {shown.map((a, i) => (
            <li key={a.id}>
              <Link
                href={`/applications/${a.id}`}
                aria-current={i === cursor ? "true" : undefined}
                className={cn(
                  "grid grid-cols-[6.5rem_1fr_auto] items-center gap-4 px-4 py-2.5 hover:bg-surface",
                  i === cursor && "bg-surface",
                )}
              >
                <span className="text-xs text-muted-foreground tabular-nums">
                  {formatDate(a.date)}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semi">
                    {a.company}
                  </span>
                  <span className="block truncate text-sm text-muted-foreground">
                    {[a.position, a.location, a.channel]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
                <StatusBadge status={a.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
