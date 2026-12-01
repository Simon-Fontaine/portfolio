"use client";

import type { AttachmentKind } from "@portfolio/core";
import { Badge, Button, Dialog, Select, useToast } from "@portfolio/ui";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { formatBytes } from "./badges";
import { useHubUI } from "./hub-context";

interface ParsedAttachmentItem {
  index: number;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  suggestedKind: AttachmentKind;
  base64: string;
}

interface ParsedEmailResponse {
  emailFilename: string;
  emailMimeType: string;
  emailBase64: string;
  parsed: {
    format: "eml" | "msg";
    dateIso: string | null;
    rawDate: string | null;
    from: string | null;
    to: string[];
    subject: string | null;
    textBody: string;
    sanitizedHtmlBody?: string | null;
    attachments: ParsedAttachmentItem[];
  };
  suggestions: {
    applicationId: number;
    companyName: string;
    position: string;
    date: string;
    score: number;
    reasons: string[];
  }[];
}

const ATTACHMENT_KINDS: AttachmentKind[] = [
  "cv",
  "letter",
  "internship_eval",
  "other",
];

export function EmailInboxModal() {
  const router = useRouter();
  const toast = useToast();
  const { dict, appsSummary, emailInboxOpen, emailInboxSeed, closeEmailInbox } =
    useHubUI();

  const [parsing, setParsing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [data, setData] = useState<ParsedEmailResponse | null>(null);
  const [targetAppId, setTargetAppId] = useState<string>("");
  const [attachEmail, setAttachEmail] = useState(true);
  const [populateLetter, setPopulateLetter] = useState(false);
  const [selectedAtts, setSelectedAtts] = useState<
    Record<number, { enabled: boolean; kind: AttachmentKind }>
  >({});

  const parseFile = useCallback(
    async (file: File, preselectedAppId?: number) => {
      setParsing(true);
      try {
        const form = new FormData();
        form.append("file", file);
        const res = await fetch("/api/inbox/parse-email", {
          method: "POST",
          body: form,
        });
        const json = await res.json();
        if (!res.ok) {
          toast.push({
            message: `${dict.common.errorPrefix} ${json.error || res.statusText}`,
            tone: "danger",
          });
          return;
        }
        const parsedRes = json as ParsedEmailResponse;
        setData(parsedRes);
        const defaultTarget =
          preselectedAppId ??
          parsedRes.suggestions[0]?.applicationId ??
          appsSummary[0]?.id;
        setTargetAppId(defaultTarget ? String(defaultTarget) : "");
        setAttachEmail(true);
        setPopulateLetter(false);
        const initSelected: Record<
          number,
          { enabled: boolean; kind: AttachmentKind }
        > = {};
        for (const att of parsedRes.parsed.attachments) {
          initSelected[att.index] = {
            enabled: true,
            kind: att.suggestedKind,
          };
        }
        setSelectedAtts(initSelected);
      } catch (error) {
        toast.push({
          message: `${dict.common.errorPrefix} ${error instanceof Error ? error.message : String(error)}`,
          tone: "danger",
        });
      } finally {
        setParsing(false);
      }
    },
    [appsSummary, dict.common.errorPrefix, toast],
  );

  useEffect(() => {
    if (!emailInboxOpen) {
      setData(null);
      setTargetAppId("");
      setSelectedAtts({});
      return;
    }
    if (emailInboxSeed?.applicationId) {
      setTargetAppId(String(emailInboxSeed.applicationId));
    }
    if (emailInboxSeed?.file) {
      void parseFile(emailInboxSeed.file, emailInboxSeed.applicationId);
    }
  }, [emailInboxOpen, emailInboxSeed, parseFile]);

  async function handleConfirm() {
    if (!data || !targetAppId) return;
    setSubmitting(true);
    try {
      const attachmentsToPromote = data.parsed.attachments
        .filter((att) => selectedAtts[att.index]?.enabled)
        .map((att) => ({
          filename: att.filename,
          kind: selectedAtts[att.index]?.kind ?? att.suggestedKind,
          base64: att.base64,
        }));

      const res = await fetch("/api/inbox/confirm-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          applicationId: Number.parseInt(targetAppId, 10),
          emailFilename: data.emailFilename,
          emailMimeType: data.emailMimeType,
          emailBase64: data.emailBase64,
          attachEmailAsEvidence: attachEmail,
          emailSubject: data.parsed.subject,
          emailDate: data.parsed.dateIso,
          emailFrom: data.parsed.from,
          attachmentsToPromote,
          populateLetterBody: populateLetter ? data.parsed.textBody : null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.push({
          message: `${dict.common.errorPrefix} ${json.error || res.statusText}`,
          tone: "danger",
        });
        return;
      }
      toast.push({ message: dict.emailInbox.importDone, tone: "success" });
      closeEmailInbox();
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      open={emailInboxOpen}
      onClose={closeEmailInbox}
      title={dict.emailInbox.title}
      description={dict.emailInbox.desc}
      className="w-[min(46rem,calc(100vw-2rem))]"
    >
      <div className="space-y-4">
        <label
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const file = e.dataTransfer.files?.[0];
            if (file) void parseFile(file, emailInboxSeed?.applicationId);
          }}
          className="flex cursor-pointer flex-col items-center justify-center rounded-tile border-2 border-dashed border-border bg-surface/50 px-4 py-6 text-center transition-colors hover:border-accent"
        >
          <span className="text-sm font-semi text-foreground">
            {parsing ? dict.common.loading : dict.emailInbox.dropHint}
          </span>
          <input
            type="file"
            accept=".eml,.msg,message/rfc822"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void parseFile(file, emailInboxSeed?.applicationId);
            }}
          />
        </label>

        {data && (
          <div className="space-y-4">
            <div className="rounded-tile border border-border bg-surface/40 p-3 text-xs space-y-1">
              <div className="font-bold text-sm text-foreground">
                {dict.emailInbox.parsedHeader} ({data.emailFilename})
              </div>
              {data.parsed.dateIso && (
                <div>
                  <span className="font-semi text-muted-foreground">
                    {dict.emailInbox.date}:{" "}
                  </span>
                  {data.parsed.dateIso}
                </div>
              )}
              {data.parsed.from && (
                <div>
                  <span className="font-semi text-muted-foreground">
                    {dict.emailInbox.from}:{" "}
                  </span>
                  {data.parsed.from}
                </div>
              )}
              {data.parsed.to.length > 0 && (
                <div>
                  <span className="font-semi text-muted-foreground">
                    {dict.emailInbox.to}:{" "}
                  </span>
                  {data.parsed.to.join(", ")}
                </div>
              )}
              {data.parsed.subject && (
                <div>
                  <span className="font-semi text-muted-foreground">
                    {dict.emailInbox.subject}:{" "}
                  </span>
                  {data.parsed.subject}
                </div>
              )}
            </div>

            {data.parsed.sanitizedHtmlBody && (
              <iframe
                data-testid="email-html-iframe"
                title={data.parsed.subject || data.emailFilename}
                sandbox=""
                srcDoc={data.parsed.sanitizedHtmlBody}
                className="h-44 w-full rounded-tile border border-border bg-white"
              />
            )}

            {data.suggestions.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs font-semi text-muted-foreground">
                  {dict.emailInbox.suggestedMatches}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {data.suggestions.map((s) => (
                    <button
                      key={s.applicationId}
                      type="button"
                      onClick={() => setTargetAppId(String(s.applicationId))}
                      className={`rounded-pill border px-2.5 py-1 text-xs font-semi transition-colors ${
                        targetAppId === String(s.applicationId)
                          ? "border-accent bg-accent-soft text-foreground"
                          : "border-border bg-background text-muted-foreground hover:border-border-hover"
                      }`}
                    >
                      {s.companyName} — {s.position || s.date} (
                      {s.reasons.join(", ")})
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <label
                htmlFor="inbox-target-app"
                className="mb-1 block text-xs font-semi text-muted-foreground"
              >
                {dict.emailInbox.targetApplication}
              </label>
              <Select
                id="inbox-target-app"
                value={targetAppId}
                onChange={(e) => setTargetAppId(e.target.value)}
              >
                <option value="">—</option>
                {appsSummary.map((app) => (
                  <option key={app.id} value={String(app.id)}>
                    {app.companyName} — {app.position || app.date} ({app.date})
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-2">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={attachEmail}
                  onChange={(e) => setAttachEmail(e.target.checked)}
                />
                <span>{dict.emailInbox.attachEmailEvidence}</span>
              </label>

              {data.parsed.textBody.trim().length > 0 && (
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={populateLetter}
                    onChange={(e) => setPopulateLetter(e.target.checked)}
                  />
                  <span>{dict.emailInbox.populateLetterText}</span>
                </label>
              )}
            </div>

            {data.parsed.attachments.length > 0 && (
              <div className="space-y-2 rounded-tile border border-border p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                    {dict.emailInbox.candidateAttachments}
                  </span>
                  <Badge tone="success">{dict.provenance.original}</Badge>
                </div>
                <p className="text-xs text-muted-foreground">
                  {dict.emailInbox.promoteOriginalHint}
                </p>
                <div className="space-y-2">
                  {data.parsed.attachments.map((att) => {
                    const st = selectedAtts[att.index] ?? {
                      enabled: true,
                      kind: att.suggestedKind,
                    };
                    return (
                      <div
                        key={att.index}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background px-3 py-2 text-xs"
                      >
                        <label className="flex items-center gap-2 font-semi">
                          <input
                            type="checkbox"
                            checked={st.enabled}
                            onChange={(e) =>
                              setSelectedAtts((prev) => ({
                                ...prev,
                                [att.index]: {
                                  ...st,
                                  enabled: e.target.checked,
                                },
                              }))
                            }
                          />
                          <span>{att.filename}</span>
                          <span className="font-normal text-muted-foreground">
                            ({formatBytes(att.sizeBytes)})
                          </span>
                        </label>
                        <Select
                          value={st.kind}
                          onChange={(e) =>
                            setSelectedAtts((prev) => ({
                              ...prev,
                              [att.index]: {
                                ...st,
                                kind: e.target.value as AttachmentKind,
                              },
                            }))
                          }
                          className="w-auto min-h-8 py-1 text-xs"
                        >
                          {ATTACHMENT_KINDS.map((k) => (
                            <option key={k} value={k}>
                              {dict.attachmentKinds[k]}
                            </option>
                          ))}
                        </Select>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={closeEmailInbox}>
                {dict.common.cancel}
              </Button>
              <Button
                type="button"
                disabled={submitting || !targetAppId}
                onClick={handleConfirm}
              >
                {dict.emailInbox.confirmImport}
              </Button>
            </div>
          </div>
        )}
      </div>
    </Dialog>
  );
}
