"use client";
/**
 * Mark an application as sent: date, channel, what was attached. The CV and
 * the letter are frozen and their PDFs kept with the application.
 */
import { useState, useTransition } from "react";
import { DateField } from "~/components/date-field";
import { Dialog, toast, toastError } from "~/components/overlays";
import {
  Button,
  ChannelSelect,
  Checkbox,
  Field,
  Select,
} from "~/components/ui";
import { markSent } from "~/lib/actions";
import { addDays, describe, today } from "~/lib/dates";
import type { Application } from "~/lib/types";
import type { Attachment, DocCard } from "./application-view";

export function SendDialog({
  open,
  onClose,
  application,
  docs,
  library,
  cvTemplates,
}: {
  open: boolean;
  onClose: () => void;
  application: Application;
  docs: DocCard[];
  library: Attachment[];
  cvTemplates: { id: string; title: string; lang: string; isPublic: boolean }[];
}) {
  const unsent = docs.filter((d) => !d.sentAt);
  const hasCv = docs.some((d) => d.kind === "cv");
  const [date, setDate] = useState(today());
  const [channel, setChannel] = useState(application.channel);
  // The newest CV and the newest letter: earlier versions stay unticked.
  const newest = (kind: DocCard["kind"]) =>
    unsent
      .filter((d) => d.kind === kind)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]?.id;
  const [selected, setSelected] = useState<string[]>(
    [newest("cv"), newest("letter")].filter((id): id is string => Boolean(id)),
  );
  const [template, setTemplate] = useState(
    hasCv
      ? ""
      : (cvTemplates.find((t) => t.isPublic)?.id ?? cvTemplates[0]?.id ?? ""),
  );
  const [attachments, setAttachments] = useState<string[]>([]);
  const [remind, setRemind] = useState(true);
  const [pending, start] = useTransition();
  const remindOn = addDays(
    date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : today(),
    14,
  );

  const toggle = (list: string[], id: string) =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

  const submit = () =>
    start(async () => {
      try {
        await markSent(application.id, {
          date,
          channel,
          documentIds: selected,
          cvTemplateId: template || undefined,
          attachments: library.filter((a) => attachments.includes(a.sha)),
          remindOn: remind ? remindOn : "",
        });
        onClose();
        const pdfs = selected.length + (template ? 1 : 0);
        toast(
          pdfs
            ? `Candidature envoyée · ${pdfs} PDF archivé${pdfs > 1 ? "s" : ""}`
            : "Candidature envoyée",
        );
      } catch (error) {
        toastError(error);
      }
    });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Marquer comme envoyée"
      description="Les documents cochés sont figés tels quels, et leur PDF est gardé avec la candidature."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Annuler
          </Button>
          <Button variant="primary" icon="send" busy={pending} onClick={submit}>
            {pending ? "Création des PDF…" : "Marquer comme envoyée"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Envoyée le">
            <DateField value={date} onChange={setDate} prefer="past" />
          </Field>
          <Field label="Par">
            <ChannelSelect value={channel} onChange={setChannel} />
          </Field>
        </div>

        <div>
          <div className="mb-2 text-sm font-medium text-ink-2">
            Pièces envoyées
          </div>
          <div className="flex flex-col gap-2 rounded-lg border border-line p-3">
            {unsent.map((doc) => (
              <Checkbox
                key={doc.id}
                checked={selected.includes(doc.id)}
                onChange={() => setSelected((s) => toggle(s, doc.id))}
                label={
                  <>
                    {doc.title}{" "}
                    <span className="text-ink-3">
                      · {doc.lang.toUpperCase()}
                    </span>
                  </>
                }
              />
            ))}
            {!hasCv && (
              <div className="flex items-center gap-3">
                <Checkbox
                  checked={Boolean(template)}
                  onChange={(on) =>
                    setTemplate(on ? (cvTemplates[0]?.id ?? "") : "")
                  }
                  label="CV"
                  disabled={cvTemplates.length === 0}
                />
                {template && (
                  <Select
                    value={template}
                    onChange={(e) => setTemplate(e.target.value)}
                    className="flex-1"
                  >
                    {cvTemplates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title} ({t.lang.toUpperCase()})
                      </option>
                    ))}
                  </Select>
                )}
              </div>
            )}
            {library.map((attachment) => (
              <Checkbox
                key={attachment.sha}
                checked={attachments.includes(attachment.sha)}
                onChange={() =>
                  setAttachments((a) => toggle(a, attachment.sha))
                }
                label={attachment.label}
              />
            ))}
            {unsent.length === 0 && hasCv && library.length === 0 && (
              <p className="text-ink-3">Aucun document à figer.</p>
            )}
          </div>
          {!hasCv && template && (
            <p className="mt-1.5 text-sm text-ink-3">
              Une copie de ce CV est créée pour cette candidature, puis figée.
            </p>
          )}
        </div>

        <Checkbox
          checked={remind}
          onChange={setRemind}
          label={
            <>
              Me rappeler de relancer le{" "}
              <strong className="font-medium">
                {describe(remindOn, false)}
              </strong>
            </>
          }
        />
      </div>
    </Dialog>
  );
}
