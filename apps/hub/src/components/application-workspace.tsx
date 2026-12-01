"use client";

import type {
  ApplicationKind,
  ApplicationStatus,
  AttachmentKind,
  DocumentProvenance,
  EventKind,
} from "@portfolio/core";
import {
  Badge,
  Button,
  Dialog,
  EmptyState,
  Input,
  Panel,
  Select,
  Table,
  TableContainer,
  Td,
  Textarea,
  Th,
  useToast,
} from "@portfolio/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  archiveApplicationAction,
  captureOfferSnapshotAction,
  createDocumentAction,
  createEventAction,
  duplicateDocumentAction,
  markAsAppliedAction,
  restoreApplicationAction,
  restoreDocumentAction,
  restoreEventAction,
  restoreEvidenceAction,
  softDeleteApplicationAction,
  softDeleteDocumentAction,
  softDeleteEventAction,
  softDeleteEvidenceAction,
  updateApplicationAction,
} from "@/actions/hub-actions";
import type { StudioCatalog } from "@/lib/studio-data";
import {
  formatBytes,
  formatShortDate,
  ProvenanceBadge,
  StatusBadge,
} from "./badges";
import { DocumentStudio, type StudioDocumentRecord } from "./document-studio";
import { useHubUI } from "./hub-context";

export interface WorkspaceDetail {
  id: number;
  companyId: number;
  contactId: number | null;
  date: string;
  datePrecision: string;
  dateUncertain: boolean;
  position: string;
  location: string | null;
  kind: ApplicationKind;
  language: "fr" | "en";
  channel: string | null;
  offerUrl: string | null;
  reference: string | null;
  offerText: string | null;
  offerSnapshotHtmlPath: string | null;
  status: ApplicationStatus;
  nextActionAt: string | null;
  nextActionNote: string | null;
  notes: string | null;
  verify: string | null;
  archivedAt: string | null;
  company: { id: number; name: string; aliases: string[] } | null;
  contact: {
    id: number;
    name: string;
    role: string | null;
    email: string | null;
  } | null;
  events: {
    id: number;
    date: string;
    datePrecision: string;
    dateUncertain: boolean;
    time: string | null;
    location: string | null;
    kind: EventKind;
    note: string | null;
  }[];
  documents: StudioDocumentRecord[];
  sentAttachments: {
    id: number;
    documentId: number | null;
    label: string;
    kind: AttachmentKind;
    fileRelPath: string | null;
    fileSha256: string | null;
    sizeBytes: number | null;
    provenance: DocumentProvenance;
    provenanceSource: string | null;
    provenanceNote: string | null;
    sentAt: string;
  }[];
  evidence: {
    id: number;
    label: string;
    originalFilename: string;
    mimeType: string;
    sizeBytes: number;
    createdAt: string;
  }[];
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

const EVENT_KINDS: EventKind[] = [
  "acknowledged",
  "reply",
  "invitation",
  "test",
  "interview",
  "followup",
  "message",
  "offer",
  "rejection",
  "withdrawal",
  "undelivered",
  "note",
];

function todayLocal(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

type TabKey = "timeline" | "documents" | "offer" | "evidence";

export function ApplicationWorkspace({
  detail,
  catalog,
}: {
  detail: WorkspaceDetail;
  catalog: StudioCatalog;
}) {
  const router = useRouter();
  const toast = useToast();
  const { dict, openEmailInbox } = useHubUI();
  const [isPending, startTransition] = useTransition();

  const [tab, setTab] = useState<TabKey>("timeline");
  const [activeDocId, setActiveDocId] = useState<number | null>(null);
  const [markModalOpen, setMarkModalOpen] = useState(false);

  // Inspector form state
  const [status, setStatus] = useState<ApplicationStatus>(detail.status);
  const [kind, setKind] = useState<ApplicationKind>(detail.kind);
  const [date, setDate] = useState(detail.date);
  const [position, setPosition] = useState(detail.position);
  const [location, setLocation] = useState(detail.location ?? "");
  const [channel, setChannel] = useState(detail.channel ?? "");
  const [language, setLanguage] = useState<"fr" | "en">(detail.language);
  const [reference, setReference] = useState(detail.reference ?? "");
  const [nextActionAt, setNextActionAt] = useState(detail.nextActionAt ?? "");
  const [nextActionNote, setNextActionNote] = useState(
    detail.nextActionNote ?? "",
  );
  const [verify, setVerify] = useState(detail.verify ?? "");

  // Offer & Notes tab state
  const [offerUrl, setOfferUrl] = useState(detail.offerUrl ?? "");
  const [offerText, setOfferText] = useState(detail.offerText ?? "");
  const [notes, setNotes] = useState(detail.notes ?? "");

  // New event form state
  const [evDate, setEvDate] = useState(todayLocal);
  const [evTime, setEvTime] = useState("");
  const [evLocation, setEvLocation] = useState("");
  const [evKind, setEvKind] = useState<EventKind>("reply");
  const [evNote, setEvNote] = useState("");
  const eventNoteRef = useRef<HTMLDivElement>(null);

  // Mark as applied dialog state
  const draftDocs = detail.documents.filter((d) => !d.locked);
  const [selectedDocIds, setSelectedDocIds] = useState<number[]>(() =>
    draftDocs.map((d) => d.id),
  );
  const [sentDate, setSentDate] = useState(todayLocal);
  const [sentChannel, setSentChannel] = useState(detail.channel ?? "");
  const [sentNote, setSentNote] = useState("");

  // Sync status if server changed it (e.g. after adding an interview event)
  useEffect(() => {
    setStatus(detail.status);
  }, [detail.status]);

  // `E` keyboard shortcut jumps to Timeline & focuses event note field
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLElement &&
        ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key.toLowerCase() === "e") {
        e.preventDefault();
        setTab("timeline");
        setTimeout(() => {
          eventNoteRef.current?.querySelector("input")?.focus();
        }, 30);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const activeDoc =
    activeDocId !== null
      ? (detail.documents.find((d) => d.id === activeDocId) ?? null)
      : null;

  function saveInspector(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await updateApplicationAction(detail.id, {
        status,
        statusManualOverride: status !== detail.status ? true : undefined,
        kind,
        date: date.trim(),
        position: position.trim(),
        location: location.trim() || null,
        channel: channel.trim() || null,
        language,
        reference: reference.trim() || null,
        nextActionAt: nextActionAt.trim() || null,
        nextActionNote: nextActionNote.trim() || null,
        verify: verify.trim() || null,
      });
      if (!res.ok) {
        toast.push({
          message: `${dict.common.errorPrefix} ${res.error}`,
          tone: "danger",
        });
        return;
      }
      toast.push({ message: dict.common.saved, tone: "success" });
      router.refresh();
    });
  }

  function saveOfferAndNotes(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await updateApplicationAction(detail.id, {
        offerUrl: offerUrl.trim() || null,
        offerText: offerText.trim() || null,
        notes: notes.trim() || null,
      });
      if (!res.ok) {
        toast.push({
          message: `${dict.common.errorPrefix} ${res.error}`,
          tone: "danger",
        });
        return;
      }
      toast.push({ message: dict.common.saved, tone: "success" });
      router.refresh();
    });
  }

  function handleCaptureSnapshot() {
    if (!offerUrl.trim()) return;
    startTransition(async () => {
      const res = await captureOfferSnapshotAction(detail.id, offerUrl.trim());
      if (!res.ok) {
        toast.push({
          message: `${dict.common.errorPrefix} ${res.error}`,
          tone: "danger",
        });
        return;
      }
      toast.push({ message: dict.workspace.snapshotSaved, tone: "success" });
      router.refresh();
    });
  }

  function handleAddEvent(e: React.FormEvent) {
    e.preventDefault();
    if (!evDate.trim()) return;
    startTransition(async () => {
      const res = await createEventAction({
        applicationId: detail.id,
        date: evDate.trim(),
        time: evTime.trim() || undefined,
        location: evLocation.trim() || undefined,
        kind: evKind,
        note: evNote.trim() || undefined,
      });
      if (!res.ok) {
        toast.push({
          message: `${dict.common.errorPrefix} ${res.error}`,
          tone: "danger",
        });
        return;
      }
      setEvTime("");
      setEvLocation("");
      setEvNote("");
      toast.push({ message: dict.common.saved, tone: "success" });
      router.refresh();
    });
  }

  function handleDeleteEvent(eventId: number) {
    startTransition(async () => {
      const res = await softDeleteEventAction(eventId, detail.id);
      if (!res.ok) return;
      toast.push({
        message: dict.common.deletedUndo,
        action: {
          label: dict.common.undo,
          onClick: async () => {
            await restoreEventAction(eventId, detail.id);
            toast.push({ message: dict.common.restored, tone: "success" });
            router.refresh();
          },
        },
      });
      router.refresh();
    });
  }

  function handleNewDocument(docKind: "cv" | "letter") {
    startTransition(async () => {
      const companySlug = (detail.company?.name ?? "Candidature").replace(
        /[^a-zA-Z0-9]+/g,
        "_",
      );
      const isCv = docKind === "cv";
      const contentJson = isCv
        ? JSON.stringify({
            variant:
              catalog.variants.find((v) => v.publish)?.id ??
              catalog.variants[0]?.id ??
              "generic",
          })
        : JSON.stringify({
            name: `Simon_Fontaine_LM_${companySlug}`,
            date: todayLocal(),
            company: detail.company?.name ?? "",
            contact: detail.contact?.name ?? "",
            role: detail.position || "",
            paragraphs: [
              detail.language === "en"
                ? `Dear hiring team,\n\nI am applying for the ${detail.position || "Software Developer"} position at ${detail.company?.name ?? "your company"}.`
                : `Madame, Monsieur,\n\nJe vous soumets ma candidature pour le poste de ${detail.position || "développeur"} au sein de ${detail.company?.name ?? "votre entreprise"}.`,
            ],
          });
      const res = await createDocumentAction({
        applicationId: detail.id,
        kind: docKind,
        lang: detail.language,
        title: isCv
          ? `Simon_Fontaine_CV_${detail.language.toUpperCase()}_${companySlug}`
          : `Simon_Fontaine_LM_${companySlug}`,
        contentJson,
      });
      if (!res.ok) {
        toast.push({
          message: `${dict.common.errorPrefix} ${res.error}`,
          tone: "danger",
        });
        return;
      }
      setActiveDocId(res.data.id);
      setTab("documents");
      router.refresh();
    });
  }

  function handleDuplicateDoc(docId: number) {
    startTransition(async () => {
      const res = await duplicateDocumentAction(docId, detail.id);
      if (!res.ok) return;
      setActiveDocId(res.data.id);
      router.refresh();
    });
  }

  function handleDeleteDoc(docId: number) {
    startTransition(async () => {
      const res = await softDeleteDocumentAction(docId, detail.id);
      if (!res.ok) return;
      if (activeDocId === docId) setActiveDocId(null);
      toast.push({
        message: dict.common.deletedUndo,
        action: {
          label: dict.common.undo,
          onClick: async () => {
            await restoreDocumentAction(docId, detail.id);
            toast.push({ message: dict.common.restored, tone: "success" });
            router.refresh();
          },
        },
      });
      router.refresh();
    });
  }

  function openMarkDialog() {
    setSelectedDocIds(
      detail.documents.filter((d) => !d.locked).map((d) => d.id),
    );
    setSentDate(todayLocal());
    setSentChannel(channel);
    setSentNote("");
    setMarkModalOpen(true);
  }

  function handleConfirmMarkApplied(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await markAsAppliedAction({
        applicationId: detail.id,
        sentDate: sentDate.trim() || todayLocal(),
        channel: sentChannel.trim() || undefined,
        documentIds: selectedDocIds,
        note: sentNote.trim() || undefined,
      });
      if (!res.ok) {
        toast.push({
          message: `${dict.common.errorPrefix} ${res.error}`,
          tone: "danger",
        });
        return;
      }
      setMarkModalOpen(false);
      toast.push({
        message: dict.workspace.markAsAppliedDone,
        tone: "success",
      });
      router.refresh();
    });
  }

  async function handleFileDropOrPick(files: FileList | null) {
    if (!files || files.length === 0) return;
    for (const file of Array.from(files)) {
      const lower = file.name.toLowerCase();
      if (lower.endsWith(".eml") || lower.endsWith(".msg")) {
        openEmailInbox({ applicationId: detail.id, file });
        continue;
      }
      const form = new FormData();
      form.append("file", file);
      form.append("applicationId", String(detail.id));
      form.append("label", file.name);
      const res = await fetch("/api/evidence", { method: "POST", body: form });
      if (res.ok) {
        toast.push({ message: dict.common.saved, tone: "success" });
      } else {
        const json = await res.json().catch(() => ({}));
        toast.push({
          message: `${dict.common.errorPrefix} ${json.error || res.statusText}`,
          tone: "danger",
        });
      }
    }
    router.refresh();
  }

  function handleDeleteEvidence(evId: number) {
    startTransition(async () => {
      const res = await softDeleteEvidenceAction(evId, detail.id);
      if (!res.ok) return;
      toast.push({
        message: dict.common.deletedUndo,
        action: {
          label: dict.common.undo,
          onClick: async () => {
            await restoreEvidenceAction(evId, detail.id);
            toast.push({ message: dict.common.restored, tone: "success" });
            router.refresh();
          },
        },
      });
      router.refresh();
    });
  }

  function handleArchiveApp() {
    startTransition(async () => {
      const res = await archiveApplicationAction(detail.id);
      if (!res.ok) return;
      toast.push({
        message: dict.common.archivedUndo,
        action: {
          label: dict.common.undo,
          onClick: async () => {
            await restoreApplicationAction(detail.id);
            router.refresh();
          },
        },
      });
      router.push("/applications");
      router.refresh();
    });
  }

  function handleDeleteApp() {
    startTransition(async () => {
      const res = await softDeleteApplicationAction(detail.id);
      if (!res.ok) return;
      toast.push({
        message: dict.common.deletedUndo,
        action: {
          label: dict.common.undo,
          onClick: async () => {
            await restoreApplicationAction(detail.id);
            router.refresh();
          },
        },
      });
      router.push("/applications");
      router.refresh();
    });
  }

  const tabs: { key: TabKey; label: string; count?: number }[] = [
    {
      key: "timeline",
      label: dict.workspace.tabTimeline,
      count: detail.events.length,
    },
    {
      key: "documents",
      label: dict.workspace.tabDocuments,
      count: detail.documents.length,
    },
    { key: "offer", label: dict.workspace.tabOffer },
    {
      key: "evidence",
      label: dict.workspace.tabEvidence,
      count: detail.evidence.length + detail.sentAttachments.length,
    },
  ];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link
            href="/applications"
            className="text-xs font-semi text-muted-foreground hover:text-accent"
          >
            ← {dict.workspace.backToList}
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-2xl font-extrabold tracking-tight">
              {detail.company?.name ?? "—"}
            </h1>
            <StatusBadge status={detail.status} dict={dict} />
            <Badge tone="outline">{detail.language.toUpperCase()}</Badge>
          </div>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {detail.position || dict.applicationKinds[detail.kind]} ·{" "}
            {formatShortDate(
              detail.date,
              detail.datePrecision,
              detail.dateUncertain,
            )}
            {detail.location ? ` · ${detail.location}` : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" onClick={openMarkDialog}>
            {dict.workspace.markAsApplied}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => openEmailInbox({ applicationId: detail.id })}
          >
            {dict.topbar.inboxDrop}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={handleArchiveApp}
          >
            {dict.common.archive}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={handleDeleteApp}
          >
            {dict.common.delete}
          </Button>
        </div>
      </div>

      {/* Main Grid: Tabbed workspace + Inspector rail */}
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-4">
          {/* Tabs */}
          <div
            role="tablist"
            className="flex flex-wrap gap-1 border-b-2 border-border pb-2"
          >
            {tabs.map((t) => (
              <button
                key={t.key}
                role="tab"
                type="button"
                aria-selected={tab === t.key}
                onClick={() => setTab(t.key)}
                className={`flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-sm font-semi transition-colors ${
                  tab === t.key
                    ? "bg-accent text-accent-foreground"
                    : "text-muted-foreground hover:bg-surface hover:text-foreground"
                }`}
              >
                <span>{t.label}</span>
                {t.count !== undefined && (
                  <span className="rounded-pill bg-background/30 px-1.5 text-xs">
                    {t.count}
                  </span>
                )}
              </button>
            ))}
          </div>

          {/* Tab 1: Timeline */}
          {tab === "timeline" && (
            <div className="space-y-4">
              <Panel className="p-4">
                <h2 className="mb-3 font-display text-base font-bold">
                  {dict.workspace.addEvent}
                </h2>
                <form onSubmit={handleAddEvent} className="space-y-3">
                  <div className="grid gap-2.5 sm:grid-cols-4">
                    <Input
                      required
                      aria-label={dict.common.date}
                      value={evDate}
                      onChange={(e) => setEvDate(e.target.value)}
                      placeholder="YYYY-MM-DD"
                    />
                    <Input
                      aria-label={dict.workspace.eventTime}
                      value={evTime}
                      onChange={(e) => setEvTime(e.target.value)}
                      placeholder={dict.workspace.eventTime}
                    />
                    <Input
                      aria-label={dict.workspace.eventLocation}
                      value={evLocation}
                      onChange={(e) => setEvLocation(e.target.value)}
                      placeholder={dict.workspace.eventLocation}
                    />
                    <Select
                      aria-label={dict.common.kind}
                      value={evKind}
                      onChange={(e) => setEvKind(e.target.value as EventKind)}
                    >
                      {EVENT_KINDS.map((k) => (
                        <option key={k} value={k}>
                          {dict.eventKinds[k]}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div ref={eventNoteRef} className="flex gap-2">
                    <Input
                      aria-label={dict.workspace.eventNote}
                      value={evNote}
                      onChange={(e) => setEvNote(e.target.value)}
                      placeholder={dict.workspace.eventNote}
                    />
                    <Button type="submit" size="sm" disabled={isPending}>
                      {dict.common.add}
                    </Button>
                  </div>
                </form>
              </Panel>

              {detail.events.length === 0 ? (
                <EmptyState title={dict.workspace.noEvents} />
              ) : (
                <Panel className="divide-y divide-border p-0">
                  {detail.events.map((ev) => (
                    <div
                      key={ev.id}
                      className="flex items-start justify-between gap-3 px-4 py-3 text-sm"
                    >
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semi text-muted-foreground">
                            {formatShortDate(
                              ev.date,
                              ev.datePrecision,
                              ev.dateUncertain,
                            )}
                          </span>
                          {ev.time && <Badge tone="outline">{ev.time}</Badge>}
                          {ev.location && (
                            <Badge tone="neutral">{ev.location}</Badge>
                          )}
                          <Badge tone="accent">
                            {dict.eventKinds[ev.kind]}
                          </Badge>
                        </div>
                        {ev.note && (
                          <p className="text-sm text-foreground">{ev.note}</p>
                        )}
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => handleDeleteEvent(ev.id)}
                      >
                        {dict.common.delete}
                      </Button>
                    </div>
                  ))}
                </Panel>
              )}
            </div>
          )}

          {/* Tab 2: Documents & WYSIWYG Studio */}
          {tab === "documents" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-lg font-bold">
                  {dict.workspace.documentsTitle}
                </h2>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={isPending}
                    onClick={() => handleNewDocument("cv")}
                  >
                    + {dict.workspace.newCvDraft}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={isPending}
                    onClick={() => handleNewDocument("letter")}
                  >
                    + {dict.workspace.newLetterDraft}
                  </Button>
                </div>
              </div>

              {detail.documents.length === 0 ? (
                <EmptyState title={dict.workspace.noDocuments} />
              ) : (
                <div className="space-y-2">
                  {detail.documents.map((doc) => (
                    <Panel
                      key={doc.id}
                      className="flex flex-wrap items-center justify-between gap-3 p-3.5"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semi text-sm">{doc.title}</span>
                          <Badge tone="outline">
                            {doc.kind.toUpperCase()} v{doc.version} (
                            {doc.lang.toUpperCase()})
                          </Badge>
                          <Badge tone={doc.locked ? "neutral" : "accent"}>
                            {doc.locked
                              ? dict.workspace.lockedBadge
                              : dict.workspace.draftBadge}
                          </Badge>
                          <ProvenanceBadge
                            provenance={doc.provenance}
                            dict={dict}
                            title={doc.provenanceSource ?? undefined}
                          />
                        </div>
                        {(doc.provenanceSource || doc.provenanceNote) && (
                          <div className="text-xs text-muted-foreground">
                            {[doc.provenanceSource, doc.provenanceNote]
                              .filter(Boolean)
                              .join(" — ")}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant={
                            activeDocId === doc.id ? "primary" : "secondary"
                          }
                          onClick={() =>
                            setActiveDocId(
                              activeDocId === doc.id ? null : doc.id,
                            )
                          }
                        >
                          {dict.workspace.openStudio}
                        </Button>
                        <a
                          href={`/api/documents/${doc.id}/pdf`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <Button type="button" size="sm" variant="ghost">
                            PDF
                          </Button>
                        </a>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => handleDuplicateDoc(doc.id)}
                        >
                          {dict.workspace.duplicateVersion}
                        </Button>
                        {!doc.locked && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => handleDeleteDoc(doc.id)}
                          >
                            {dict.common.delete}
                          </Button>
                        )}
                      </div>
                    </Panel>
                  ))}
                </div>
              )}

              {activeDoc && (
                <DocumentStudio
                  key={`${activeDoc.id}-${activeDoc.locked}`}
                  doc={activeDoc}
                  catalog={catalog}
                  onClose={() => setActiveDocId(null)}
                  onDuplicated={(newId) => setActiveDocId(newId)}
                />
              )}
            </div>
          )}

          {/* Tab 3: Offer & Private Notes */}
          {tab === "offer" && (
            <Panel className="p-5">
              <form onSubmit={saveOfferAndNotes} className="space-y-4">
                <div>
                  <label
                    htmlFor="ws-offer-url"
                    className="mb-1 block text-xs font-semi text-muted-foreground"
                  >
                    {dict.applications.offerUrlLabel}
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <Input
                      id="ws-offer-url"
                      type="url"
                      value={offerUrl}
                      onChange={(e) => setOfferUrl(e.target.value)}
                      placeholder="https://..."
                      className="flex-1"
                    />
                    {offerUrl && (
                      <a
                        href={offerUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <Button type="button" size="sm" variant="ghost">
                          {dict.common.open} ↗
                        </Button>
                      </a>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={isPending || !offerUrl.trim()}
                      onClick={handleCaptureSnapshot}
                    >
                      {dict.workspace.fetchSnapshot}
                    </Button>
                  </div>
                  {detail.offerSnapshotHtmlPath && (
                    <div className="mt-3 space-y-2">
                      <Badge tone="success">
                        {dict.workspace.snapshotSaved}
                      </Badge>
                      <iframe
                        data-testid="offer-snapshot-iframe"
                        title={dict.workspace.snapshotSaved}
                        sandbox=""
                        src={`/api/applications/${detail.id}/snapshot`}
                        className="h-80 w-full rounded-tile border-2 border-border bg-white"
                      />
                    </div>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="ws-offer-text"
                    className="mb-1 block text-xs font-semi text-muted-foreground"
                  >
                    {dict.applications.offerText}
                  </label>
                  <Textarea
                    id="ws-offer-text"
                    value={offerText}
                    onChange={(e) => setOfferText(e.target.value)}
                    className="min-h-40"
                  />
                </div>

                <div>
                  <label
                    htmlFor="ws-notes"
                    className="mb-1 block text-xs font-semi text-muted-foreground"
                  >
                    {dict.common.notes} —{" "}
                    <span className="font-normal">
                      {dict.applications.privateNotesHint}
                    </span>
                  </label>
                  <Textarea
                    id="ws-notes"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="min-h-28"
                  />
                </div>

                <div className="flex justify-end">
                  <Button type="submit" size="sm" disabled={isPending}>
                    {dict.common.save}
                  </Button>
                </div>
              </form>
            </Panel>
          )}

          {/* Tab 4: Evidence & Sent Attachments */}
          {tab === "evidence" && (
            <div className="space-y-5">
              {/* Dropzone */}
              <label
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  void handleFileDropOrPick(e.dataTransfer.files);
                }}
                className="flex cursor-pointer flex-col items-center justify-center rounded-panel border-2 border-dashed border-border bg-surface/50 px-6 py-8 text-center transition-colors hover:border-accent"
              >
                <span className="text-sm font-semi text-foreground">
                  {dict.workspace.evidenceDropHint}
                </span>
                <input
                  type="file"
                  multiple
                  className="sr-only"
                  onChange={(e) => {
                    void handleFileDropOrPick(e.target.files);
                    e.currentTarget.value = "";
                  }}
                />
              </label>

              {/* Sent attachments */}
              <section className="space-y-2">
                <h2 className="font-display text-base font-bold">
                  {dict.workspace.sentAttachmentsTitle}
                </h2>
                {detail.sentAttachments.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    {dict.workspace.noDocuments}
                  </p>
                ) : (
                  <TableContainer>
                    <Table>
                      <thead>
                        <tr>
                          <Th>File</Th>
                          <Th>{dict.common.kind}</Th>
                          <Th>Provenance</Th>
                          <Th>Size / SHA-256</Th>
                          <Th>{dict.common.actions}</Th>
                        </tr>
                      </thead>
                      <tbody>
                        {detail.sentAttachments.map((att) => (
                          <tr key={att.id} className="group/row">
                            <Td className="font-semi">
                              {att.label}
                              {(att.provenanceSource || att.provenanceNote) && (
                                <div className="text-xs font-normal text-muted-foreground">
                                  {[att.provenanceSource, att.provenanceNote]
                                    .filter(Boolean)
                                    .join(" — ")}
                                </div>
                              )}
                            </Td>
                            <Td className="text-xs">
                              {dict.attachmentKinds[att.kind]}
                            </Td>
                            <Td>
                              <ProvenanceBadge
                                provenance={att.provenance}
                                dict={dict}
                              />
                            </Td>
                            <Td className="font-mono text-xs text-muted-foreground">
                              {formatBytes(att.sizeBytes)}
                              {att.fileSha256 && (
                                <div>{att.fileSha256.slice(0, 12)}…</div>
                              )}
                            </Td>
                            <Td>
                              {att.fileRelPath ? (
                                <a
                                  href={`/api/attachments/${att.id}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                  >
                                    {dict.common.download}
                                  </Button>
                                </a>
                              ) : (
                                <span className="text-xs text-muted-foreground">
                                  —
                                </span>
                              )}
                            </Td>
                          </tr>
                        ))}
                      </tbody>
                    </Table>
                  </TableContainer>
                )}
              </section>

              {/* Evidence */}
              <section className="space-y-2">
                <h2 className="font-display text-base font-bold">
                  {dict.workspace.evidenceTitle}
                </h2>
                {detail.evidence.length === 0 ? (
                  <EmptyState title={dict.workspace.evidenceEmpty} />
                ) : (
                  <Panel className="divide-y divide-border p-0">
                    {detail.evidence.map((ev) => (
                      <div
                        key={ev.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
                      >
                        <div>
                          <div className="font-semi">{ev.label}</div>
                          <div className="text-xs text-muted-foreground">
                            {ev.originalFilename} · {formatBytes(ev.sizeBytes)}
                          </div>
                        </div>
                        <div className="flex gap-1">
                          <a
                            href={`/api/evidence/${ev.id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <Button type="button" size="sm" variant="ghost">
                              {dict.common.download}
                            </Button>
                          </a>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => handleDeleteEvidence(ev.id)}
                          >
                            {dict.common.delete}
                          </Button>
                        </div>
                      </div>
                    ))}
                  </Panel>
                )}
              </section>
            </div>
          )}
        </div>

        {/* Right Inspector Rail */}
        <aside className="space-y-4">
          <Panel className="p-4">
            <h2 className="mb-3 font-display text-base font-bold">
              {dict.workspace.inspectorTitle}
            </h2>
            <form onSubmit={saveInspector} className="space-y-3 text-xs">
              <div>
                <label
                  htmlFor="insp-status"
                  className="mb-1 block font-semi text-muted-foreground"
                >
                  {dict.common.status}
                </label>
                <Select
                  id="insp-status"
                  value={status}
                  onChange={(e) =>
                    setStatus(e.target.value as ApplicationStatus)
                  }
                >
                  {ALL_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {dict.statuses[s]}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <label
                  htmlFor="insp-kind"
                  className="mb-1 block font-semi text-muted-foreground"
                >
                  {dict.common.kind}
                </label>
                <Select
                  id="insp-kind"
                  value={kind}
                  onChange={(e) => setKind(e.target.value as ApplicationKind)}
                >
                  {ALL_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {dict.applicationKinds[k]}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label
                    htmlFor="insp-date"
                    className="mb-1 block font-semi text-muted-foreground"
                  >
                    {dict.common.date}
                  </label>
                  <Input
                    id="insp-date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </div>
                <div>
                  <label
                    htmlFor="insp-lang"
                    className="mb-1 block font-semi text-muted-foreground"
                  >
                    {dict.common.language}
                  </label>
                  <Select
                    id="insp-lang"
                    value={language}
                    onChange={(e) => setLanguage(e.target.value as "fr" | "en")}
                  >
                    <option value="fr">FR</option>
                    <option value="en">EN</option>
                  </Select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="insp-pos"
                  className="mb-1 block font-semi text-muted-foreground"
                >
                  {dict.common.position}
                </label>
                <Input
                  id="insp-pos"
                  value={position}
                  onChange={(e) => setPosition(e.target.value)}
                />
              </div>

              <div>
                <label
                  htmlFor="insp-loc"
                  className="mb-1 block font-semi text-muted-foreground"
                >
                  {dict.common.location}
                </label>
                <Input
                  id="insp-loc"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                />
              </div>

              <div>
                <label
                  htmlFor="insp-channel"
                  className="mb-1 block font-semi text-muted-foreground"
                >
                  {dict.common.channel}
                </label>
                <Input
                  id="insp-channel"
                  value={channel}
                  onChange={(e) => setChannel(e.target.value)}
                />
              </div>

              <div>
                <label
                  htmlFor="insp-ref"
                  className="mb-1 block font-semi text-muted-foreground"
                >
                  {dict.applications.reference}
                </label>
                <Input
                  id="insp-ref"
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                />
              </div>

              {detail.contact && (
                <div className="rounded-xl border border-border bg-surface/50 p-2.5">
                  <div className="font-semi text-muted-foreground">
                    {dict.common.contact}
                  </div>
                  <div className="font-bold text-foreground">
                    {detail.contact.name}
                  </div>
                  {detail.contact.role && (
                    <div className="text-muted-foreground">
                      {detail.contact.role}
                    </div>
                  )}
                  {detail.contact.email && (
                    <div className="text-muted-foreground">
                      {detail.contact.email}
                    </div>
                  )}
                </div>
              )}

              <div>
                <label
                  htmlFor="insp-next-at"
                  className="mb-1 block font-semi text-muted-foreground"
                >
                  {dict.applications.nextActionDate}
                </label>
                <Input
                  id="insp-next-at"
                  value={nextActionAt}
                  onChange={(e) => setNextActionAt(e.target.value)}
                  placeholder="YYYY-MM-DD / YYYY-MM"
                />
              </div>

              <div>
                <label
                  htmlFor="insp-next-note"
                  className="mb-1 block font-semi text-muted-foreground"
                >
                  {dict.applications.nextActionNote}
                </label>
                <Input
                  id="insp-next-note"
                  value={nextActionNote}
                  onChange={(e) => setNextActionNote(e.target.value)}
                />
              </div>

              <div>
                <label
                  htmlFor="insp-verify"
                  className="mb-1 block font-semi text-muted-foreground"
                >
                  {dict.applications.verifyFlag}
                </label>
                <Input
                  id="insp-verify"
                  value={verify}
                  onChange={(e) => setVerify(e.target.value)}
                />
              </div>

              <Button
                type="submit"
                size="sm"
                disabled={isPending}
                className="w-full"
              >
                {dict.common.save}
              </Button>
            </form>
          </Panel>
        </aside>
      </div>

      {/* Atomic "Mark as applied" Dialog */}
      <Dialog
        open={markModalOpen}
        onClose={() => setMarkModalOpen(false)}
        title={dict.workspace.markAsAppliedTitle}
        description={dict.workspace.markAsAppliedDesc}
      >
        <form onSubmit={handleConfirmMarkApplied} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="mark-date"
                className="mb-1 block text-xs font-semi text-muted-foreground"
              >
                {dict.common.date}
              </label>
              <Input
                id="mark-date"
                required
                value={sentDate}
                onChange={(e) => setSentDate(e.target.value)}
              />
            </div>
            <div>
              <label
                htmlFor="mark-channel"
                className="mb-1 block text-xs font-semi text-muted-foreground"
              >
                {dict.common.channel}
              </label>
              <Input
                id="mark-channel"
                value={sentChannel}
                onChange={(e) => setSentChannel(e.target.value)}
              />
            </div>
          </div>

          {draftDocs.length > 0 && (
            <div className="space-y-2 rounded-tile border border-border p-3">
              <div className="text-xs font-semi text-muted-foreground">
                {dict.workspace.documentsTitle}
              </div>
              {draftDocs.map((doc) => (
                <label key={doc.id} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={selectedDocIds.includes(doc.id)}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setSelectedDocIds((prev) => [...prev, doc.id]);
                      } else {
                        setSelectedDocIds((prev) =>
                          prev.filter((id) => id !== doc.id),
                        );
                      }
                    }}
                  />
                  <span className="font-semi">{doc.title}</span>
                  <Badge tone="outline">
                    {doc.kind.toUpperCase()} v{doc.version}
                  </Badge>
                </label>
              ))}
            </div>
          )}

          <div>
            <label
              htmlFor="mark-note"
              className="mb-1 block text-xs font-semi text-muted-foreground"
            >
              {dict.workspace.eventNote}
            </label>
            <Input
              id="mark-note"
              value={sentNote}
              onChange={(e) => setSentNote(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setMarkModalOpen(false)}
            >
              {dict.common.cancel}
            </Button>
            <Button type="submit" disabled={isPending}>
              {dict.workspace.markAsAppliedConfirm}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
