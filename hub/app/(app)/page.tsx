import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "~/components/icons";
import { Page } from "~/components/shell";
import { Badge, ButtonLink, dotTones } from "~/components/ui";
import {
  compact,
  daysBetween,
  describe,
  relative,
  startOf,
  today,
} from "~/lib/dates";
import { attention, thisMonth } from "~/lib/insights";
import { readProfile } from "~/lib/profile";
import { readStore } from "~/lib/store";
import { activityInfo, statusInfo } from "~/lib/vocab";
import {
  DueActions,
  NewApplicationButton,
  QuietActions,
} from "./today-actions";

export const metadata = { title: "Aujourd'hui" };

function Group({
  title,
  count,
  children,
}: {
  title: string;
  count: number;
  children: ReactNode;
}) {
  if (count === 0) return null;
  return (
    <section className="mb-8">
      <h2 className="mb-2 flex items-center gap-2 px-1 text-sm font-semibold text-ink-2">
        {title}
        <span className="rounded-full bg-sunken px-1.5 text-xs text-ink-3 tabular-nums">
          {count}
        </span>
      </h2>
      <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface shadow-sm">
        {children}
      </ul>
    </section>
  );
}

function Row({
  href,
  title,
  meta,
  actions,
  tone,
}: {
  href: string;
  title: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
  tone?: keyof typeof dotTones;
}) {
  return (
    <li className="group flex items-center gap-4 px-4 py-3 transition-colors hover:bg-bg">
      {tone && (
        <span className={`size-2 shrink-0 rounded-full ${dotTones[tone]}`} />
      )}
      <Link href={href} className="min-w-0 flex-1">
        <div className="truncate font-medium">{title}</div>
        {meta && (
          <div className="mt-0.5 truncate text-sm text-ink-2">{meta}</div>
        )}
      </Link>
      {actions}
    </li>
  );
}

function DayBadge({ date, time }: { date: string; time: string }) {
  const days = daysBetween(today(), startOf(date));
  const label =
    days === 0 ? "Aujourd'hui" : days === 1 ? "Demain" : compact(date);
  return (
    <div className="w-24 shrink-0">
      <div className={days <= 1 ? "font-semibold text-accent" : "font-medium"}>
        {label}
      </div>
      <div className="text-sm text-ink-3 tabular-nums">
        {time || (days > 1 ? relative(date) : "")}
      </div>
    </div>
  );
}

export default function TodayPage() {
  const store = readStore();
  const firstName = readProfile().name.split(" ")[0];
  const now = today();
  const { upcoming, due, quiet, toComplete, preparing } = attention(store, now);
  const month = thisMonth(store, now);
  const todo = due.length + quiet.length + toComplete.length;
  const soon = upcoming.filter(
    (u) => daysBetween(now, startOf(u.date)) <= 7,
  ).length;
  const dayName = describe(now);

  const summary =
    todo === 0 && soon === 0
      ? "Rien d'urgent. Une bonne journée pour chercher de nouvelles offres."
      : [
          todo > 0 && `${todo} chose${todo > 1 ? "s" : ""} à faire`,
          soon > 0 && `${soon} rendez-vous cette semaine`,
        ]
          .filter(Boolean)
          .join(" · ");

  return (
    <Page>
      <header className="mb-10">
        <p className="text-sm font-medium text-ink-3 first-letter:uppercase">
          {dayName}
        </p>
        <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">
          Bonjour {firstName}
        </h1>
        <p className="mt-1 text-md text-ink-2">{summary}</p>
      </header>

      <Group title="À venir" count={upcoming.length}>
        {upcoming.slice(0, 6).map((item) => (
          <li
            key={`${item.href}-${item.date}-${item.title}`}
            className="flex items-center gap-4 px-4 py-3 transition-colors hover:bg-bg"
          >
            <DayBadge date={item.date} time={item.time} />
            <Link href={item.href} className="min-w-0 flex-1">
              <div className="truncate font-medium">{item.title}</div>
              <div className="mt-0.5 truncate text-sm text-ink-2">
                {[item.subtitle, item.place].filter(Boolean).join(" · ")}
              </div>
            </Link>
          </li>
        ))}
      </Group>

      <Group title="À faire" count={todo}>
        {due.map((a) => (
          <Row
            key={`due-${a.id}`}
            href={`/candidatures/${a.id}`}
            tone="accent"
            title={
              <>
                {a.next?.note || "Prochaine étape"}{" "}
                <span className="font-normal text-ink-2">· {a.company}</span>
              </>
            }
            meta={`Prévu ${a.next?.date && /^\d{4}-\d{2}$/.test(a.next.date) ? `en ${describe(a.next.date)}` : `le ${describe(a.next?.date ?? "", false)}`} · ${a.position}`}
            actions={a.next && <DueActions id={a.id} next={a.next} />}
          />
        ))}
        {quiet.map(({ application: a, days }) => (
          <Row
            key={`quiet-${a.id}`}
            href={`/candidatures/${a.id}`}
            tone="blue"
            title={
              <>
                {a.company}{" "}
                <span className="font-normal text-ink-2">· {a.position}</span>
              </>
            }
            meta={`Sans nouvelles depuis ${days} jours · envoyée le ${compact(a.appliedOn)}`}
            actions={<QuietActions id={a.id} />}
          />
        ))}
        {toComplete.map((activity) => (
          <Row
            key={`act-${activity.id}`}
            href={`/demarches#${activity.id}`}
            tone="amber"
            title={
              <>
                Suite à noter{" "}
                <span className="font-normal text-ink-2">
                  · {activity.title}
                </span>
              </>
            }
            meta={`${activityInfo[activity.kind].label} du ${compact(activity.date)} · ${activity.organisation}`}
            actions={
              <ButtonLink
                href={`/demarches#${activity.id}`}
                size="sm"
                variant="ghost"
              >
                Compléter
              </ButtonLink>
            }
          />
        ))}
      </Group>

      <Group title="En préparation" count={preparing.length}>
        {preparing.map((a) => {
          const docs = store.documents.filter((d) => d.applicationId === a.id);
          const hasCv = docs.some((d) => d.kind === "cv");
          const hasLetter = docs.some((d) => d.kind === "letter");
          return (
            <Row
              key={a.id}
              href={`/candidatures/${a.id}`}
              title={
                <>
                  {a.company}{" "}
                  <span className="font-normal text-ink-2">· {a.position}</span>
                </>
              }
              meta={
                hasCv || hasLetter
                  ? `${[hasCv && "CV", hasLetter && "lettre"].filter(Boolean).join(" et ")} en cours · créée ${relative(a.createdAt.slice(0, 10))}`
                  : "Pas encore de CV ni de lettre"
              }
              actions={
                <Badge tone={statusInfo[a.status].tone}>
                  {statusInfo[a.status].label}
                </Badge>
              }
            />
          );
        })}
      </Group>

      {todo === 0 && upcoming.length === 0 && preparing.length === 0 && (
        <div className="mb-8 rounded-lg border border-dashed border-line-strong px-6 py-10 text-center">
          <span className="mx-auto mb-3 flex size-10 items-center justify-center rounded-full bg-green-soft text-green">
            <Icon name="check" size="lg" />
          </span>
          <p className="text-md font-medium">Tout est à jour</p>
          <p className="mt-1 text-base text-ink-2">
            Une offre repérée ? Créez la candidature : le CV et la lettre
            suivront.
          </p>
          <div className="mt-4">
            <NewApplicationButton />
          </div>
        </div>
      )}

      <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-sunken px-5 py-4">
        <div>
          <div className="text-sm font-medium text-ink-2">Ce mois-ci</div>
          <div className="mt-0.5 text-md">
            <strong className="font-semibold tabular-nums">{month.sent}</strong>{" "}
            candidature
            {month.sent > 1 ? "s" : ""} envoyée{month.sent > 1 ? "s" : ""} ·{" "}
            <strong className="font-semibold tabular-nums">
              {month.activities}
            </strong>{" "}
            démarche
            {month.activities > 1 ? "s" : ""}
          </div>
        </div>
        <ButtonLink href="/forem" icon="report" variant="secondary">
          Relevé Forem
        </ButtonLink>
      </section>
    </Page>
  );
}
