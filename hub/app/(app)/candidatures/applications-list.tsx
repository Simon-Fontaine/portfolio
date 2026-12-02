"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { cn } from "@/lib/cn";
import { Icon } from "~/components/icons";
import { Badge, Button, Empty, Segmented } from "~/components/ui";
import { compact, describe, relative } from "~/lib/dates";
import type { ApplicationKind, NextStep, ShownStatus } from "~/lib/types";
import { kindInfo, statusInfo } from "~/lib/vocab";

export interface ApplicationRow {
  id: string;
  company: string;
  position: string;
  location: string;
  kind: ApplicationKind;
  channel: string;
  status: ShownStatus;
  open: boolean;
  appliedOn: string;
  last: { label: string; date: string; note: string } | null;
  next: NextStep | null;
  search: string;
}

type Filter = "open" | "closed" | "all";

/** Shared by the header and the rows, so the columns line up. */
const columns =
  "grid grid-cols-[minmax(0,2.2fr)_8.5rem_minmax(0,1.5fr)_minmax(0,1.3fr)] gap-4";

export function openNewApplication() {
  window.dispatchEvent(new CustomEvent("carnet:new-application"));
}

export function ApplicationsList({ rows }: { rows: ApplicationRow[] }) {
  const [filter, setFilter] = useState<Filter>("open");
  const [query, setQuery] = useState("");
  const counts = {
    open: rows.filter((r) => r.open).length,
    closed: rows.filter((r) => !r.open).length,
    all: rows.length,
  };
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (filter === "all" || (filter === "open") === r.open) &&
        (!q || r.search.includes(q)),
    );
  }, [rows, filter, query]);

  if (rows.length === 0)
    return (
      <Empty
        icon="applications"
        title="Aucune candidature pour l'instant"
        action={
          <Button variant="primary" icon="plus" onClick={openNewApplication}>
            Nouvelle candidature
          </Button>
        }
      >
        Repérez une offre, créez la candidature, préparez le CV et la lettre :
        tout reste ici, avec les PDF envoyés.
      </Empty>
    );

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Segmented
          value={filter}
          onChange={setFilter}
          options={[
            {
              value: "open",
              label: (
                <>
                  En cours <Count n={counts.open} />
                </>
              ),
            },
            {
              value: "closed",
              label: (
                <>
                  Clôturées <Count n={counts.closed} />
                </>
              ),
            },
            {
              value: "all",
              label: (
                <>
                  Toutes <Count n={counts.all} />
                </>
              ),
            },
          ]}
        />
        <label className="relative w-64">
          <Icon
            name="search"
            size="sm"
            className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-ink-3"
          />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher"
            className="h-8 w-full rounded-md border border-line bg-surface pr-2.5 pl-8 shadow-sm transition-colors hover:border-line-strong focus:border-accent focus:ring-2 focus:ring-accent-soft focus:outline-none"
          />
        </label>
      </div>

      {visible.length === 0 ? (
        <Empty
          icon="search"
          title={query ? `Rien pour « ${query} »` : "Aucune candidature ici"}
        >
          {query
            ? "Cherchez par entreprise, poste, lieu, contact ou référence."
            : filter === "open"
              ? "Toutes vos candidatures sont clôturées."
              : "Aucune candidature clôturée pour l'instant."}
        </Empty>
      ) : (
        <div className="overflow-hidden rounded-lg border border-line bg-surface shadow-sm">
          <div
            className={cn(
              columns,
              "border-b border-line bg-sunken/60 px-4 py-2 text-xs font-medium text-ink-3",
            )}
          >
            <span>Entreprise et poste</span>
            <span>Statut</span>
            <span>Dernière nouvelle</span>
            <span>Prochaine étape</span>
          </div>
          <ul className="divide-y divide-line">
            {visible.map((row) => (
              <li key={row.id}>
                <Link
                  href={`/candidatures/${row.id}`}
                  className={cn(
                    columns,
                    "items-center px-4 py-3 transition-colors hover:bg-bg",
                  )}
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium">{row.company}</div>
                    <div className="truncate text-sm text-ink-2">
                      {row.position || kindInfo[row.kind].label}
                      {row.location && (
                        <span className="text-ink-3"> · {row.location}</span>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-col items-start gap-0.5">
                    <Badge tone={statusInfo[row.status].tone}>
                      {statusInfo[row.status].label}
                    </Badge>
                    <span className="text-xs text-ink-3 tabular-nums">
                      {row.appliedOn
                        ? `envoyée le ${compact(row.appliedOn)}`
                        : ""}
                    </span>
                  </div>
                  <div className="min-w-0 text-sm">
                    {row.last ? (
                      <>
                        <div className="truncate">{row.last.label}</div>
                        <div className="truncate text-ink-3">
                          {relative(row.last.date)}
                        </div>
                      </>
                    ) : (
                      <span className="text-ink-3">
                        {row.appliedOn ? "Aucune" : "—"}
                      </span>
                    )}
                  </div>
                  <div
                    className={cn("min-w-0 text-sm", !row.next && "text-ink-3")}
                  >
                    {row.next ? (
                      <>
                        <div className="truncate">
                          {row.next.note || "À faire"}
                        </div>
                        <div className="truncate text-ink-3">
                          {describe(row.next.date, false)}
                        </div>
                      </>
                    ) : (
                      "—"
                    )}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

function Count({ n }: { n: number }) {
  return <span className="ml-1 text-ink-3 tabular-nums">{n}</span>;
}
