"use client";

import type { SearchHit } from "@portfolio/core";
import { Badge, Dialog, Input, Kbd } from "@portfolio/ui";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { searchHubAction } from "@/actions/hub-actions";
import { useHubUI } from "./hub-context";

interface PaletteItem {
  id: string;
  label: string;
  sublabel?: string;
  badge?: string;
  onSelect: () => void;
}

export function CommandPalette() {
  const router = useRouter();
  const {
    dict,
    commandPaletteOpen,
    closeCommandPalette,
    openCreateApplication,
    openCreateActivity,
    openEmailInbox,
    openShortcuts,
  } = useHubUI();

  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!commandPaletteOpen) {
      setQuery("");
      setHits([]);
      setSelectedIndex(0);
      return;
    }
    const timer = setTimeout(() => {
      containerRef.current?.querySelector("input")?.focus();
    }, 20);
    return () => clearTimeout(timer);
  }, [commandPaletteOpen]);

  useEffect(() => {
    if (!commandPaletteOpen) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setHits([]);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const handle = setTimeout(async () => {
      const res = await searchHubAction(trimmed);
      if (!cancelled) {
        setHits(res.ok ? res.data : []);
        setLoading(false);
        setSelectedIndex(0);
      }
    }, 100);
    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
  }, [commandPaletteOpen, query]);

  const items = useMemo<PaletteItem[]>(() => {
    const go = (href: string) => () => {
      closeCommandPalette();
      router.push(href);
    };

    const actions: PaletteItem[] = [
      {
        id: "act-new-app",
        label: dict.topbar.newApplication,
        badge: "C",
        onSelect: () => {
          closeCommandPalette();
          openCreateApplication();
        },
      },
      {
        id: "act-new-act",
        label: dict.activities.newActivity,
        badge: "A",
        onSelect: () => {
          closeCommandPalette();
          openCreateActivity();
        },
      },
      {
        id: "act-email",
        label: dict.topbar.inboxDrop,
        onSelect: () => {
          closeCommandPalette();
          openEmailInbox();
        },
      },
      {
        id: "act-shortcuts",
        label: dict.shortcuts.title,
        badge: "?",
        onSelect: () => {
          closeCommandPalette();
          openShortcuts();
        },
      },
      {
        id: "nav-dash",
        label: `${dict.commandPalette.goTo}: ${dict.nav.dashboard}`,
        onSelect: go("/"),
      },
      {
        id: "nav-apps",
        label: `${dict.commandPalette.goTo}: ${dict.nav.applications}`,
        onSelect: go("/applications"),
      },
      {
        id: "nav-comp",
        label: `${dict.commandPalette.goTo}: ${dict.nav.companies}`,
        onSelect: go("/companies"),
      },
      {
        id: "nav-acts",
        label: `${dict.commandPalette.goTo}: ${dict.nav.activities}`,
        onSelect: go("/activities"),
      },
      {
        id: "nav-docs",
        label: `${dict.commandPalette.goTo}: ${dict.nav.documents}`,
        onSelect: go("/documents"),
      },
      {
        id: "nav-forem",
        label: `${dict.commandPalette.goTo}: ${dict.nav.forem}`,
        onSelect: go("/forem"),
      },
      {
        id: "nav-settings",
        label: `${dict.commandPalette.goTo}: ${dict.nav.settings}`,
        onSelect: go("/settings"),
      },
    ];

    if (!query.trim()) return actions;

    const searchItems: PaletteItem[] = hits.map((hit) => ({
      id: `hit-${hit.entityType}-${hit.entityId}`,
      label: hit.title,
      sublabel: hit.snippet,
      badge: hit.entityType,
      onSelect: go(
        hit.entityType === "application"
          ? `/applications/${hit.entityId}`
          : hit.entityType === "company"
            ? "/companies"
            : "/activities",
      ),
    }));

    const q = query.trim().toLowerCase();
    const filteredActions = actions.filter((a) =>
      a.label.toLowerCase().includes(q),
    );
    return [...searchItems, ...filteredActions];
  }, [
    query,
    hits,
    dict,
    router,
    closeCommandPalette,
    openCreateApplication,
    openCreateActivity,
    openEmailInbox,
    openShortcuts,
  ]);

  return (
    <Dialog
      open={commandPaletteOpen}
      onClose={closeCommandPalette}
      title={dict.commandPalette.title}
      className="w-[min(42rem,calc(100vw-2rem))]"
    >
      <div ref={containerRef} className="space-y-3">
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={dict.commandPalette.placeholder}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setSelectedIndex((i) => Math.min(items.length - 1, i + 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setSelectedIndex((i) => Math.max(0, i - 1));
            } else if (e.key === "Enter" && items[selectedIndex]) {
              e.preventDefault();
              items[selectedIndex].onSelect();
            }
          }}
        />

        <div className="max-h-80 overflow-y-auto rounded-tile border border-border divide-y divide-border">
          {loading ? (
            <div className="px-4 py-6 text-center text-sm text-muted-foreground">
              {dict.common.loading}
            </div>
          ) : items.length === 0 ? (
            <div className="px-4 py-6 text-center text-sm text-muted-foreground">
              {dict.common.noResults}
            </div>
          ) : (
            items.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onClick={item.onSelect}
                onMouseEnter={() => setSelectedIndex(idx)}
                className={`flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm transition-colors ${
                  idx === selectedIndex
                    ? "bg-accent-soft text-foreground"
                    : "hover:bg-surface"
                }`}
              >
                <div className="min-w-0">
                  <div className="truncate font-semi">{item.label}</div>
                  {item.sublabel && (
                    <div className="truncate text-xs text-muted-foreground">
                      {item.sublabel}
                    </div>
                  )}
                </div>
                {item.badge &&
                  (item.badge.length <= 2 ? (
                    <Kbd>{item.badge}</Kbd>
                  ) : (
                    <Badge tone="outline">{item.badge}</Badge>
                  ))}
              </button>
            ))
          )}
        </div>
      </div>
    </Dialog>
  );
}
