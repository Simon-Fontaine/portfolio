"use client";

import type { ApplicationKind, ApplicationStatus } from "@portfolio/core";
import {
  Badge,
  Button,
  Dialog,
  Input,
  Select,
  Textarea,
  useToast,
} from "@portfolio/ui";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import {
  checkDuplicateAction,
  createApplicationAction,
  fetchOfferUrlAction,
} from "@/actions/hub-actions";
import { useHubUI } from "./hub-context";

const KINDS: ApplicationKind[] = ["offer", "spontaneous", "agency", "inbound"];
const INITIAL_STATUSES: ApplicationStatus[] = [
  "draft",
  "sent",
  "in_progress",
  "on_hold",
];

function todayLocal(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function QuickCreateModal() {
  const router = useRouter();
  const toast = useToast();
  const { dict, createAppOpen, closeCreateApplication } = useHubUI();
  const [isPending, startTransition] = useTransition();

  const [offerUrl, setOfferUrl] = useState("");
  const [offerSnapshotHtml, setOfferSnapshotHtml] = useState<
    string | undefined
  >();
  const [fetchingUrl, setFetchingUrl] = useState(false);

  const [companyName, setCompanyName] = useState("");
  const [position, setPosition] = useState("");
  const [date, setDate] = useState(todayLocal);
  const [location, setLocation] = useState("");
  const [kind, setKind] = useState<ApplicationKind>("offer");
  const [status, setStatus] = useState<ApplicationStatus>("draft");
  const [language, setLanguage] = useState<"fr" | "en">("fr");
  const [channel, setChannel] = useState("");
  const [contactName, setContactName] = useState("");
  const [reference, setReference] = useState("");
  const [offerText, setOfferText] = useState("");
  const [nextActionAt, setNextActionAt] = useState("");
  const [nextActionNote, setNextActionNote] = useState("");
  const [notes, setNotes] = useState("");

  const [repeatInfo, setRepeatInfo] = useState<{
    previousCount: number;
    likelyDuplicate: { id: number; position: string; date: string } | null;
  } | null>(null);

  useEffect(() => {
    if (!createAppOpen) {
      setOfferUrl("");
      setOfferSnapshotHtml(undefined);
      setCompanyName("");
      setPosition("");
      setDate(todayLocal());
      setLocation("");
      setKind("offer");
      setStatus("draft");
      setLanguage("fr");
      setChannel("");
      setContactName("");
      setReference("");
      setOfferText("");
      setNextActionAt("");
      setNextActionNote("");
      setNotes("");
      setRepeatInfo(null);
    }
  }, [createAppOpen]);

  useEffect(() => {
    if (!createAppOpen || companyName.trim().length < 2) {
      setRepeatInfo(null);
      return;
    }
    let cancelled = false;
    const handle = setTimeout(async () => {
      const res = await checkDuplicateAction(
        companyName.trim(),
        position.trim() || undefined,
        date.trim() || undefined,
      );
      if (!cancelled && res.ok) {
        setRepeatInfo(
          res.data.previousApplications.length > 0
            ? {
                previousCount: res.data.previousApplications.length,
                likelyDuplicate: res.data.likelyDuplicate
                  ? {
                      id: res.data.likelyDuplicate.id,
                      position: res.data.likelyDuplicate.position,
                      date: res.data.likelyDuplicate.date,
                    }
                  : null,
              }
            : null,
        );
      }
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
  }, [createAppOpen, companyName, position, date]);

  async function handleFetchUrl() {
    if (!offerUrl.trim()) return;
    setFetchingUrl(true);
    try {
      const res = await fetchOfferUrlAction(offerUrl.trim());
      if (res.ok && res.data) {
        if (res.data.company && !companyName) setCompanyName(res.data.company);
        if (res.data.title && !position) setPosition(res.data.title);
        if (res.data.location && !location) setLocation(res.data.location);
        if (res.data.description && !offerText)
          setOfferText(res.data.description);
        setOfferSnapshotHtml(res.data.html);
        toast.push({
          message: dict.applications.fetchSuccess,
          tone: "success",
        });
      } else {
        toast.push({ message: dict.applications.fetchFailed, tone: "warning" });
      }
    } finally {
      setFetchingUrl(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!companyName.trim() || !date.trim()) return;
    startTransition(async () => {
      const res = await createApplicationAction({
        companyName: companyName.trim(),
        position: position.trim(),
        date: date.trim(),
        location: location.trim() || undefined,
        kind,
        status,
        language,
        channel: channel.trim() || undefined,
        offerUrl: offerUrl.trim() || undefined,
        reference: reference.trim() || undefined,
        offerText: offerText.trim() || undefined,
        contactName: contactName.trim() || undefined,
        nextActionAt: nextActionAt.trim() || undefined,
        nextActionNote: nextActionNote.trim() || undefined,
        notes: notes.trim() || undefined,
        offerSnapshotHtml,
      });
      if (!res.ok) {
        toast.push({
          message: `${dict.common.errorPrefix} ${res.error}`,
          tone: "danger",
        });
        return;
      }
      toast.push({ message: dict.common.saved, tone: "success" });
      closeCreateApplication();
      router.push(`/applications/${res.data.id}`);
      router.refresh();
    });
  }

  return (
    <Dialog
      open={createAppOpen}
      onClose={closeCreateApplication}
      title={dict.applications.newTitle}
      description={dict.applications.newDescription}
      className="w-[min(46rem,calc(100vw-2rem))]"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="rounded-tile border border-border bg-surface/60 p-3">
          <label
            htmlFor="quick-offer-url"
            className="mb-1.5 block text-xs font-semi text-muted-foreground"
          >
            {dict.applications.offerUrlLabel}
          </label>
          <div className="flex gap-2">
            <Input
              id="quick-offer-url"
              type="url"
              value={offerUrl}
              onChange={(e) => setOfferUrl(e.target.value)}
              placeholder="https://..."
            />
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={fetchingUrl || !offerUrl.trim()}
              onClick={handleFetchUrl}
              className="shrink-0"
            >
              {fetchingUrl
                ? dict.applications.fetchingUrl
                : dict.applications.fetchUrl}
            </Button>
          </div>
        </div>

        {repeatInfo && (
          <div
            role="status"
            className={`rounded-tile border-2 p-3 text-sm ${
              repeatInfo.likelyDuplicate
                ? "border-danger bg-danger-soft"
                : "border-warning bg-warning"
            }`}
          >
            <div className="flex items-center gap-2 font-bold">
              <Badge tone={repeatInfo.likelyDuplicate ? "danger" : "warning"}>
                {repeatInfo.likelyDuplicate
                  ? dict.applications.duplicateWarningTitle
                  : dict.applications.repeatHistoryTitle}
              </Badge>
              <span>({repeatInfo.previousCount})</span>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {repeatInfo.likelyDuplicate
                ? `${dict.applications.duplicateWarningBody} (${repeatInfo.likelyDuplicate.position} — ${repeatInfo.likelyDuplicate.date})`
                : dict.applications.duplicateWarningBody}
            </p>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="quick-company"
              className="mb-1 block text-xs font-semi text-muted-foreground"
            >
              {dict.common.company} *
            </label>
            <Input
              id="quick-company"
              required
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="Easi, Odoo, MeTech..."
            />
          </div>
          <div>
            <label
              htmlFor="quick-position"
              className="mb-1 block text-xs font-semi text-muted-foreground"
            >
              {dict.common.position}
            </label>
            <Input
              id="quick-position"
              value={position}
              onChange={(e) => setPosition(e.target.value)}
              placeholder="Junior Full-Stack Developer"
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label
              htmlFor="quick-date"
              className="mb-1 block text-xs font-semi text-muted-foreground"
            >
              {dict.common.date} *
            </label>
            <Input
              id="quick-date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              placeholder="2026-12-01"
            />
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              {dict.applications.dateHint}
            </p>
          </div>
          <div>
            <label
              htmlFor="quick-status"
              className="mb-1 block text-xs font-semi text-muted-foreground"
            >
              {dict.common.status}
            </label>
            <Select
              id="quick-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as ApplicationStatus)}
            >
              {INITIAL_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {dict.statuses[s]}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label
              htmlFor="quick-kind"
              className="mb-1 block text-xs font-semi text-muted-foreground"
            >
              {dict.common.kind}
            </label>
            <Select
              id="quick-kind"
              value={kind}
              onChange={(e) => setKind(e.target.value as ApplicationKind)}
            >
              {KINDS.map((k) => (
                <option key={k} value={k}>
                  {dict.applicationKinds[k]}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label
              htmlFor="quick-location"
              className="mb-1 block text-xs font-semi text-muted-foreground"
            >
              {dict.common.location}
            </label>
            <Input
              id="quick-location"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Louvain-la-Neuve"
            />
          </div>
          <div>
            <label
              htmlFor="quick-channel"
              className="mb-1 block text-xs font-semi text-muted-foreground"
            >
              {dict.common.channel}
            </label>
            <Input
              id="quick-channel"
              value={channel}
              onChange={(e) => setChannel(e.target.value)}
              placeholder="Email, LinkedIn, Workday..."
            />
          </div>
          <div>
            <label
              htmlFor="quick-lang"
              className="mb-1 block text-xs font-semi text-muted-foreground"
            >
              {dict.common.language}
            </label>
            <Select
              id="quick-lang"
              value={language}
              onChange={(e) => setLanguage(e.target.value as "fr" | "en")}
            >
              <option value="fr">FR</option>
              <option value="en">EN</option>
            </Select>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="quick-contact"
              className="mb-1 block text-xs font-semi text-muted-foreground"
            >
              {dict.common.contact}
            </label>
            <Input
              id="quick-contact"
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
            />
          </div>
          <div>
            <label
              htmlFor="quick-ref"
              className="mb-1 block text-xs font-semi text-muted-foreground"
            >
              {dict.applications.reference}
            </label>
            <Input
              id="quick-ref"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="quick-next-date"
              className="mb-1 block text-xs font-semi text-muted-foreground"
            >
              {dict.applications.nextActionDate}
            </label>
            <Input
              id="quick-next-date"
              value={nextActionAt}
              onChange={(e) => setNextActionAt(e.target.value)}
              placeholder="YYYY-MM-DD / YYYY-MM"
            />
          </div>
          <div>
            <label
              htmlFor="quick-next-note"
              className="mb-1 block text-xs font-semi text-muted-foreground"
            >
              {dict.applications.nextActionNote}
            </label>
            <Input
              id="quick-next-note"
              value={nextActionNote}
              onChange={(e) => setNextActionNote(e.target.value)}
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="quick-notes"
            className="mb-1 block text-xs font-semi text-muted-foreground"
          >
            {dict.common.notes} —{" "}
            <span className="font-normal">
              {dict.applications.privateNotesHint}
            </span>
          </label>
          <Textarea
            id="quick-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="min-h-16"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="ghost"
            onClick={closeCreateApplication}
          >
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
