"use client";

import type { ActivityKind } from "@portfolio/core";
import {
  Button,
  Dialog,
  Input,
  Select,
  Textarea,
  useToast,
} from "@portfolio/ui";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { createActivityAction } from "@/actions/hub-actions";
import { useHubUI } from "./hub-context";

const ACTIVITY_KINDS: ActivityKind[] = [
  "forem",
  "session",
  "training",
  "test",
  "contact",
  "other",
];

function todayLocal(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export function QuickActivityModal() {
  const router = useRouter();
  const toast = useToast();
  const { dict, createActivityOpen, closeCreateActivity } = useHubUI();
  const [isPending, startTransition] = useTransition();

  const [date, setDate] = useState(todayLocal);
  const [kind, setKind] = useState<ActivityKind>("forem");
  const [organisation, setOrganisation] = useState("");
  const [title, setTitle] = useState("");
  const [detail, setDetail] = useState("");
  const [outcome, setOutcome] = useState("");

  useEffect(() => {
    if (!createActivityOpen) {
      setDate(todayLocal());
      setKind("forem");
      setOrganisation("");
      setTitle("");
      setDetail("");
      setOutcome("");
    }
  }, [createActivityOpen]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!organisation.trim() || !title.trim() || !date.trim()) return;
    startTransition(async () => {
      const res = await createActivityAction({
        date: date.trim(),
        kind,
        organisation: organisation.trim(),
        title: title.trim(),
        detail: detail.trim() || undefined,
        outcome: outcome.trim() || undefined,
      });
      if (!res.ok) {
        toast.push({
          message: `${dict.common.errorPrefix} ${res.error}`,
          tone: "danger",
        });
        return;
      }
      toast.push({ message: dict.common.saved, tone: "success" });
      closeCreateActivity();
      router.refresh();
    });
  }

  return (
    <Dialog
      open={createActivityOpen}
      onClose={closeCreateActivity}
      title={dict.activities.newActivity}
    >
      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="act-date"
              className="mb-1 block text-xs font-semi text-muted-foreground"
            >
              {dict.common.date} *
            </label>
            <Input
              id="act-date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
          <div>
            <label
              htmlFor="act-kind"
              className="mb-1 block text-xs font-semi text-muted-foreground"
            >
              {dict.common.kind}
            </label>
            <Select
              id="act-kind"
              value={kind}
              onChange={(e) => setKind(e.target.value as ActivityKind)}
            >
              {ACTIVITY_KINDS.map((k) => (
                <option key={k} value={k}>
                  {dict.activityKinds[k]}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div>
          <label
            htmlFor="act-org"
            className="mb-1 block text-xs font-semi text-muted-foreground"
          >
            {dict.activities.organisation} *
          </label>
          <Input
            id="act-org"
            required
            value={organisation}
            onChange={(e) => setOrganisation(e.target.value)}
          />
        </div>

        <div>
          <label
            htmlFor="act-title"
            className="mb-1 block text-xs font-semi text-muted-foreground"
          >
            {dict.activities.activityTitle} *
          </label>
          <Input
            id="act-title"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>

        <div>
          <label
            htmlFor="act-detail"
            className="mb-1 block text-xs font-semi text-muted-foreground"
          >
            {dict.activities.detail}
          </label>
          <Textarea
            id="act-detail"
            value={detail}
            onChange={(e) => setDetail(e.target.value)}
            className="min-h-16"
          />
        </div>

        <div>
          <label
            htmlFor="act-outcome"
            className="mb-1 block text-xs font-semi text-muted-foreground"
          >
            {dict.activities.outcome}
          </label>
          <Input
            id="act-outcome"
            value={outcome}
            onChange={(e) => setOutcome(e.target.value)}
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={closeCreateActivity}>
            {dict.common.cancel}
          </Button>
          <Button type="submit" disabled={isPending}>
            {dict.common.create}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
