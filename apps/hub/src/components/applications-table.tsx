"use client";

import type { ApplicationKind, ApplicationStatus } from "@portfolio/core";
import {
  Badge,
  Button,
  EmptyState,
  Input,
  Select,
  Table,
  TableContainer,
  Td,
  Th,
  useToast,
} from "@portfolio/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useMemo,
  useOptimistic,
  useState,
  useTransition,
} from "react";
import {
  archiveApplicationAction,
  restoreApplicationAction,
  softDeleteApplicationAction,
  updateApplicationAction,
} from "@/actions/hub-actions";
import { formatShortDate, StatusBadge } from "./badges";
import { useHubUI } from "./hub-context";

export interface ApplicationListItem {
  id: number;
  companyName: string;
  position: string;
  date: string;
  datePrecision: string;
  dateUncertain: boolean;
  kind: ApplicationKind;
  status: ApplicationStatus;
  channel: string | null;
  location: string | null;
  archivedAt: string | null;
  eventsCount: number;
}

const ALL_STATUSES: ApplicationStatus[] = [
  "draft",
  "sent",
  "in_progress",
  "on_hold",
  "offer",
  "accepted",
  "rejected",
  "declined",
  "withdrawn",
  "no_response",
  "undelivered",
];

const ALL_KINDS: ApplicationKind[] = [
  "offer",
  "spontaneous",
  "agency",
  "inbound",
];

export function ApplicationsTable({
  initialApps,
}: {
  initialApps: ApplicationListItem[];
}) {
  const router = useRouter();
  const toast = useToast();
  const { dict, openCreateApplication } = useHubUI();
  const [, startTransition] = useTransition();

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [kindFilter, setKindFilter] = useState<string>("all");
  const [showArchived, setShowArchived] = useState(false);
  const [selectedIdx, setSelectedIdx] = useState(-1);

  const [optimisticApps, applyOptimistic] = useOptimistic(
    initialApps,
    (
      state: ApplicationListItem[],
      action:
        | { type: "status"; id: number; status: ApplicationStatus }
        | { type: "remove"; id: number },
    ) => {
      if (action.type === "status") {
        return state.map((a) =>
          a.id === action.id ? { ...a, status: action.status } : a,
        );
      }
      return state.filter((a) => a.id !== action.id);
    },
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return optimisticApps.filter((a) => {
      if (!showArchived && a.archivedAt) return false;
      if (statusFilter !== "all" && a.status !== statusFilter) return false;
      if (kindFilter !== "all" && a.kind !== kindFilter) return false;
      if (!q) return true;
      return (
        a.companyName.toLowerCase().includes(q) ||
        a.position.toLowerCase().includes(q) ||
        (a.location ?? "").toLowerCase().includes(q) ||
        (a.channel ?? "").toLowerCase().includes(q)
      );
    });
  }, [optimisticApps, showArchived, statusFilter, kindFilter, query]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLElement &&
        ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "j" && filtered.length > 0) {
        e.preventDefault();
        setSelectedIdx((i) => Math.min(filtered.length - 1, i + 1));
      } else if (e.key === "k" && filtered.length > 0) {
        e.preventDefault();
        setSelectedIdx((i) => Math.max(0, i - 1));
      } else if (
        e.key === "Enter" &&
        selectedIdx >= 0 &&
        filtered[selectedIdx]
      ) {
        e.preventDefault();
        router.push(`/applications/${filtered[selectedIdx].id}`);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [filtered, selectedIdx, router]);

  function handleStatusChange(id: number, status: ApplicationStatus) {
    startTransition(async () => {
      applyOptimistic({ type: "status", id, status });
      const res = await updateApplicationAction(id, {
        status,
        statusManualOverride: true,
      });
      if (!res.ok) {
        toast.push({
          message: `${dict.common.errorPrefix} ${res.error}`,
          tone: "danger",
        });
      }
      router.refresh();
    });
  }

  function handleArchive(id: number) {
    startTransition(async () => {
      applyOptimistic({ type: "remove", id });
      const res = await archiveApplicationAction(id);
      if (!res.ok) {
        toast.push({
          message: `${dict.common.errorPrefix} ${res.error}`,
          tone: "danger",
        });
        return;
      }
      toast.push({
        message: dict.common.archivedUndo,
        action: {
          label: dict.common.undo,
          onClick: async () => {
            await restoreApplicationAction(id);
            toast.push({ message: dict.common.restored, tone: "success" });
            router.refresh();
          },
        },
      });
      router.refresh();
    });
  }

  function handleDelete(id: number) {
    startTransition(async () => {
      applyOptimistic({ type: "remove", id });
      const res = await softDeleteApplicationAction(id);
      if (!res.ok) {
        toast.push({
          message: `${dict.common.errorPrefix} ${res.error}`,
          tone: "danger",
        });
        return;
      }
      toast.push({
        message: dict.common.deletedUndo,
        action: {
          label: dict.common.undo,
          onClick: async () => {
            await restoreApplicationAction(id);
            toast.push({ message: dict.common.restored, tone: "success" });
            router.refresh();
          },
        },
      });
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight">
            {dict.applications.title}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {dict.applications.subtitle}
          </p>
        </div>
        <Button size="sm" onClick={openCreateApplication}>
          {dict.topbar.newApplication}
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Input
          data-hub-search="true"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={dict.common.search}
          className="max-w-xs"
        />
        <Select
          aria-label={dict.common.status}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="w-auto"
        >
          <option value="all">
            {dict.common.status}: {dict.common.all}
          </option>
          {ALL_STATUSES.map((s) => (
            <option key={s} value={s}>
              {dict.statuses[s]}
            </option>
          ))}
        </Select>
        <Select
          aria-label={dict.common.kind}
          value={kindFilter}
          onChange={(e) => setKindFilter(e.target.value)}
          className="w-auto"
        >
          <option value="all">
            {dict.common.kind}: {dict.common.all}
          </option>
          {ALL_KINDS.map((k) => (
            <option key={k} value={k}>
              {dict.applicationKinds[k]}
            </option>
          ))}
        </Select>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setShowArchived((v) => !v)}
        >
          {showArchived ? dict.common.hideArchived : dict.common.showArchived}
        </Button>
        <Badge tone="neutral">{filtered.length}</Badge>
      </div>

      {filtered.length === 0 ? (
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
                <Th>{dict.common.kind}</Th>
                <Th>{dict.common.status}</Th>
                <Th>{dict.common.events}</Th>
                <Th>{dict.common.actions}</Th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((app, idx) => (
                <tr
                  key={app.id}
                  className={`group/row transition-colors ${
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
                  <Td className="font-semi">
                    <Link
                      href={`/applications/${app.id}`}
                      className="hover:text-accent hover:underline"
                    >
                      {app.companyName}
                    </Link>
                    {app.location && (
                      <div className="text-xs font-normal text-muted-foreground">
                        {app.location}
                      </div>
                    )}
                  </Td>
                  <Td>
                    <Link
                      href={`/applications/${app.id}`}
                      className="hover:text-accent hover:underline"
                    >
                      {app.position || "—"}
                    </Link>
                  </Td>
                  <Td className="text-xs text-muted-foreground">
                    {dict.applicationKinds[app.kind]}
                  </Td>
                  <Td>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={app.status} dict={dict} />
                      <Select
                        aria-label={`${dict.common.status} ${app.companyName}`}
                        value={app.status}
                        onChange={(e) =>
                          handleStatusChange(
                            app.id,
                            e.target.value as ApplicationStatus,
                          )
                        }
                        className="w-auto min-h-7 py-0.5 text-xs"
                      >
                        {ALL_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {dict.statuses[s]}
                          </option>
                        ))}
                      </Select>
                    </div>
                  </Td>
                  <Td className="text-muted-foreground">{app.eventsCount}</Td>
                  <Td>
                    <div className="flex items-center gap-1">
                      <Link href={`/applications/${app.id}`}>
                        <Button size="sm" variant="ghost">
                          {dict.common.open}
                        </Button>
                      </Link>
                      {!app.archivedAt && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleArchive(app.id)}
                        >
                          {dict.common.archive}
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleDelete(app.id)}
                      >
                        {dict.common.delete}
                      </Button>
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </TableContainer>
      )}
    </div>
  );
}
