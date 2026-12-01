"use client";

import type { ActivityKind } from "@portfolio/core";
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
import { useMemo, useState, useTransition } from "react";
import {
  convertActivityAction,
  restoreActivityAction,
  softDeleteActivityAction,
} from "@/actions/hub-actions";
import { formatShortDate } from "./badges";
import { useHubUI } from "./hub-context";

export interface ActivityRowItem {
  id: number;
  date: string;
  datePrecision: string;
  dateUncertain: boolean;
  kind: ActivityKind;
  organisation: string;
  title: string;
  detail: string | null;
  outcome: string | null;
  convertedApplicationId: number | null;
}

const KINDS: ActivityKind[] = [
  "forem",
  "session",
  "training",
  "test",
  "contact",
  "other",
];

export function ActivitiesView({
  activities,
}: {
  activities: ActivityRowItem[];
}) {
  const router = useRouter();
  const toast = useToast();
  const { dict, openCreateActivity } = useHubUI();
  const [isPending, startTransition] = useTransition();

  const [query, setQuery] = useState("");
  const [kindFilter, setKindFilter] = useState("all");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return activities.filter((a) => {
      if (kindFilter !== "all" && a.kind !== kindFilter) return false;
      if (!q) return true;
      return (
        a.organisation.toLowerCase().includes(q) ||
        a.title.toLowerCase().includes(q) ||
        (a.detail ?? "").toLowerCase().includes(q) ||
        (a.outcome ?? "").toLowerCase().includes(q)
      );
    });
  }, [activities, query, kindFilter]);

  function handleConvert(id: number) {
    startTransition(async () => {
      const res = await convertActivityAction(id);
      if (!res.ok) {
        toast.push({
          message: `${dict.common.errorPrefix} ${res.error}`,
          tone: "danger",
        });
        return;
      }
      toast.push({ message: dict.common.saved, tone: "success" });
      router.push(`/applications/${res.data.id}`);
      router.refresh();
    });
  }

  function handleDelete(id: number) {
    startTransition(async () => {
      const res = await softDeleteActivityAction(id);
      if (!res.ok) return;
      toast.push({
        message: dict.common.deletedUndo,
        action: {
          label: dict.common.undo,
          onClick: async () => {
            await restoreActivityAction(id);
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
            {dict.activities.title}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {dict.activities.subtitle}
          </p>
        </div>
        <Button size="sm" onClick={openCreateActivity}>
          + {dict.activities.newActivity}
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
          aria-label={dict.common.kind}
          value={kindFilter}
          onChange={(e) => setKindFilter(e.target.value)}
          className="w-auto"
        >
          <option value="all">
            {dict.common.kind}: {dict.common.all}
          </option>
          {KINDS.map((k) => (
            <option key={k} value={k}>
              {dict.activityKinds[k]}
            </option>
          ))}
        </Select>
        <Badge tone="neutral">{filtered.length}</Badge>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title={dict.activities.emptyTitle}
          action={
            <Button size="sm" onClick={openCreateActivity}>
              + {dict.activities.newActivity}
            </Button>
          }
        />
      ) : (
        <TableContainer>
          <Table>
            <thead>
              <tr>
                <Th>{dict.common.date}</Th>
                <Th>{dict.common.kind}</Th>
                <Th>{dict.activities.organisation}</Th>
                <Th>{dict.activities.activityTitle}</Th>
                <Th>{dict.activities.outcome}</Th>
                <Th>{dict.common.actions}</Th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((act) => (
                <tr key={act.id} className="group/row">
                  <Td className="whitespace-nowrap font-mono text-xs">
                    {formatShortDate(
                      act.date,
                      act.datePrecision,
                      act.dateUncertain,
                    )}
                  </Td>
                  <Td>
                    <Badge tone="outline">{dict.activityKinds[act.kind]}</Badge>
                  </Td>
                  <Td className="font-semi">{act.organisation}</Td>
                  <Td>
                    <div className="font-semi">{act.title}</div>
                    {act.detail && (
                      <div className="text-xs text-muted-foreground">
                        {act.detail}
                      </div>
                    )}
                  </Td>
                  <Td className="text-xs text-muted-foreground">
                    {act.outcome || "—"}
                  </Td>
                  <Td>
                    <div className="flex flex-wrap items-center gap-1">
                      {act.convertedApplicationId ? (
                        <Link
                          href={`/applications/${act.convertedApplicationId}`}
                        >
                          <Badge tone="success">
                            {dict.activities.convertedBadge}
                          </Badge>
                        </Link>
                      ) : (
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={isPending}
                          onClick={() => handleConvert(act.id)}
                        >
                          {dict.activities.convertToApp}
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleDelete(act.id)}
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
