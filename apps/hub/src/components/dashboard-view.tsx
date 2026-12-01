"use client";

import type { ApplicationStatus, TriageItem } from "@portfolio/core";
import {
  Badge,
  Button,
  EmptyState,
  Panel,
  Table,
  TableContainer,
  Td,
  Th,
} from "@portfolio/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { formatShortDate, StatusBadge } from "./badges";
import { useHubUI } from "./hub-context";

export interface DashboardAppRow {
  id: number;
  companyName: string;
  position: string;
  date: string;
  datePrecision: string;
  dateUncertain: boolean;
  status: ApplicationStatus;
  channel: string | null;
  eventsCount: number;
}

export function DashboardView({
  kpis,
  triage,
  recentApps,
  backupStale,
}: {
  kpis: {
    totalApplications: number;
    draftsCount: number;
    activeCount: number;
    responsesCount: number;
    interviewsCount: number;
    activitiesCount: number;
    triageCount: number;
  };
  triage: TriageItem[];
  recentApps: DashboardAppRow[];
  backupStale: boolean;
}) {
  const router = useRouter();
  const { dict, openCreateApplication, openEmailInbox } = useHubUI();
  const [selectedIdx, setSelectedIdx] = useState(-1);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLElement &&
        ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "j" && recentApps.length > 0) {
        e.preventDefault();
        setSelectedIdx((i) => Math.min(recentApps.length - 1, i + 1));
      } else if (e.key === "k" && recentApps.length > 0) {
        e.preventDefault();
        setSelectedIdx((i) => Math.max(0, i - 1));
      } else if (
        e.key === "Enter" &&
        selectedIdx >= 0 &&
        recentApps[selectedIdx]
      ) {
        e.preventDefault();
        router.push(`/applications/${recentApps[selectedIdx].id}`);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [recentApps, selectedIdx, router]);

  const kpiCards = [
    { label: dict.dashboard.kpiTotal, value: kpis.totalApplications },
    { label: dict.dashboard.kpiActive, value: kpis.activeCount },
    { label: dict.dashboard.kpiResponses, value: kpis.responsesCount },
    { label: dict.dashboard.kpiInterviews, value: kpis.interviewsCount },
    { label: dict.dashboard.kpiDrafts, value: kpis.draftsCount },
    { label: dict.dashboard.kpiTriage, value: kpis.triageCount },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight">
            {dict.dashboard.title}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {dict.dashboard.subtitle}
          </p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" onClick={openCreateApplication}>
            {dict.topbar.newApplication}
          </Button>
          <Link href="/forem">
            <Button size="sm" variant="secondary">
              {dict.nav.forem}
            </Button>
          </Link>
        </div>
      </div>

      {backupStale && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-panel border-2 border-warning bg-warning px-4 py-3 text-sm"
        >
          <span className="font-semi">{dict.settings.backupStaleWarning}</span>
          <Link href="/settings">
            <Button size="sm" variant="secondary">
              {dict.nav.settings}
            </Button>
          </Link>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {kpiCards.map((card) => (
          <Panel key={card.label} className="p-4">
            <div className="text-xs font-semi text-muted-foreground">
              {card.label}
            </div>
            <div className="mt-1 font-display text-2xl font-extrabold">
              {card.value}
            </div>
          </Panel>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Panel className="p-5 lg:col-span-2">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-lg font-bold">
              {dict.dashboard.triageTitle}
            </h2>
            <Badge tone={triage.length > 0 ? "warning" : "success"}>
              {triage.length}
            </Badge>
          </div>
          {triage.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {dict.dashboard.triageEmpty}
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {triage.map((item) => {
                const href =
                  item.entityType === "application"
                    ? `/applications/${item.entityId}`
                    : "/activities";
                const tone =
                  item.kind === "next_action"
                    ? "accent"
                    : item.kind === "stale"
                      ? "warning"
                      : "danger";
                const badgeText =
                  item.kind === "next_action"
                    ? dict.dashboard.triageDue
                    : item.kind === "stale"
                      ? dict.dashboard.triageStale
                      : dict.dashboard.triageVerify;
                return (
                  <li
                    key={`${item.kind}-${item.entityType}-${item.entityId}-${item.subtitle}`}
                    className="flex items-start justify-between gap-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <Link
                        href={href}
                        className="font-semi text-sm text-foreground hover:text-accent hover:underline"
                      >
                        {item.title}
                      </Link>
                      <p className="text-xs text-muted-foreground">
                        {item.subtitle}
                      </p>
                    </div>
                    <Badge tone={tone} className="shrink-0">
                      {badgeText}
                    </Badge>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <Panel className="flex flex-col justify-between p-5">
          <div>
            <h2 className="font-display text-lg font-bold">
              {dict.dashboard.inboxTitle}
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              {dict.dashboard.inboxHint}
            </p>
          </div>

          <label
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const file = e.dataTransfer.files?.[0];
              if (file) openEmailInbox({ file });
            }}
            className="mt-4 flex cursor-pointer flex-col items-center justify-center rounded-tile border-2 border-dashed border-border bg-surface/50 px-4 py-8 text-center transition-colors hover:border-accent"
          >
            <span className="text-sm font-semi text-foreground">
              {dict.emailInbox.dropHint}
            </span>
            <input
              type="file"
              accept=".eml,.msg,message/rfc822"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) openEmailInbox({ file });
                e.currentTarget.value = "";
              }}
            />
          </label>
        </Panel>
      </div>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold">
            {dict.dashboard.recentApps}
          </h2>
          <Link
            href="/applications"
            className="text-xs font-semi text-accent hover:underline"
          >
            {dict.dashboard.viewAll} →
          </Link>
        </div>

        {recentApps.length === 0 ? (
          <EmptyState
            title={dict.applications.emptyTitle}
            description={dict.applications.emptyBody}
            action={
              <Button size="sm" onClick={openCreateApplication}>
                {dict.topbar.newApplication}
              </Button>
            }
          />
        ) : (
          <TableContainer>
            <Table>
              <thead>
                <tr>
                  <Th>{dict.common.date}</Th>
                  <Th>{dict.common.company}</Th>
                  <Th>{dict.common.position}</Th>
                  <Th>{dict.common.status}</Th>
                  <Th>{dict.common.channel}</Th>
                  <Th>{dict.common.events}</Th>
                </tr>
              </thead>
              <tbody>
                {recentApps.map((app, idx) => (
                  <tr
                    key={app.id}
                    onClick={() => router.push(`/applications/${app.id}`)}
                    className={`group/row cursor-pointer transition-colors ${
                      idx === selectedIdx
                        ? "bg-accent-soft/70"
                        : "hover:bg-surface/60"
                    }`}
                  >
                    <Td className="whitespace-nowrap font-mono text-xs">
                      {formatShortDate(
                        app.date,
                        app.datePrecision,
                        app.dateUncertain,
                      )}
                    </Td>
                    <Td className="font-semi">{app.companyName}</Td>
                    <Td>{app.position || "—"}</Td>
                    <Td>
                      <StatusBadge status={app.status} dict={dict} />
                    </Td>
                    <Td className="text-muted-foreground">
                      {app.channel || "—"}
                    </Td>
                    <Td className="text-muted-foreground">{app.eventsCount}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </TableContainer>
        )}
      </section>
    </div>
  );
}
