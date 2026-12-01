import Link from "next/link";
import type { ReactNode } from "react";
import { PageHeader } from "@/components/ui";
import { getHub } from "@/lib/hub";
import { formatDate, getToday, type TodayItem } from "@/server";

export const dynamic = "force-dynamic";

function List({
  title,
  items,
  empty,
}: {
  title: string;
  items: TodayItem[];
  empty?: string;
}) {
  if (items.length === 0 && !empty) return null;
  return (
    <section aria-label={title} className="mb-6">
      <h2 className="mb-2 flex items-center gap-2 text-sm font-semi">
        {title}
        <span className="text-muted-foreground">{items.length}</span>
      </h2>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="divide-y divide-border rounded-tile border border-border">
          {items.map((item) => (
            <li key={item.key}>
              <Link
                href={item.href}
                className="flex items-baseline justify-between gap-4 px-4 py-2.5 hover:bg-surface"
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semi">
                    {item.title}
                  </span>
                  {item.detail && (
                    <span className="block truncate text-sm text-muted-foreground">
                      {item.detail}
                    </span>
                  )}
                </span>
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                  {formatDate(item.date)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="rounded-tile border border-border px-4 py-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="font-display text-2xl font-bold tabular-nums">
        {value}
      </div>
    </div>
  );
}

export default function TodayPage() {
  const t = getToday(getHub());
  const nothing =
    t.due.length + t.stale.length + t.drafts.length + t.toComplete.length === 0;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Aujourd'hui"
        description={new Intl.DateTimeFormat("fr-BE", {
          weekday: "long",
          day: "numeric",
          month: "long",
          year: "numeric",
        }).format(new Date(`${t.today}T12:00:00`))}
      />
      <div className="mb-8 grid grid-cols-3 gap-3">
        <Stat label="Candidatures en cours" value={t.counts.open} />
        <Stat label="Envoyées ce mois-ci" value={t.counts.sentThisMonth} />
        <Stat
          label="Démarches ce mois-ci"
          value={t.counts.activitiesThisMonth}
        />
      </div>
      {nothing && (
        <p className="mb-6 text-sm text-muted-foreground">
          Rien à traiter. Ajoutez une candidature avec N.
        </p>
      )}
      <List title="À venir" items={t.upcoming} />
      <List title="Relances prévues" items={t.due} />
      <List title="Sans nouvelles" items={t.stale} />
      <List title="Brouillons" items={t.drafts} />
      <List title="Démarches à compléter" items={t.toComplete} />
    </div>
  );
}
