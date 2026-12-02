"use client";
/**
 * Files kept with an application or an activity: what was sent, and proofs.
 * A file can be listed before it is added (the internship evaluation, sent
 * with several applications): adding it once completes every application
 * that lists it.
 */
import { useRef, useState, useTransition } from "react";
import { cn } from "@/lib/cn";
import { deleteFile, renameFile, restoreFile, uploadFile } from "~/lib/actions";
import type { FileRecord } from "~/lib/types";
import { Icon } from "./icons";
import { Dialog, MenuItem, Popover, toast, toastError } from "./overlays";
import { Button, IconButton, Input } from "./ui";

/** Where a stored file is served; the URL ends with its clean name. */
export function fileUrl(file: Pick<FileRecord, "id" | "name">) {
  return `/api/files/${file.id}/${encodeURIComponent(file.name || "document.pdf")}`;
}

function formatSize(bytes: number) {
  if (!bytes) return "";
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} Ko`
    : `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} Mo`;
}

function upload(
  file: File,
  fields: Record<string, string>,
  start: (fn: () => Promise<void>) => void,
  message: (count: number) => string,
) {
  start(async () => {
    const form = new FormData();
    form.set("file", file);
    for (const [key, value] of Object.entries(fields)) form.set(key, value);
    try {
      toast(message(await uploadFile(form)));
    } catch (error) {
      toastError(error);
    }
  });
}

function RenameDialog({
  file,
  open,
  onClose,
}: {
  file: FileRecord;
  open: boolean;
  onClose: () => void;
}) {
  const [label, setLabel] = useState(file.label);
  const [pending, start] = useTransition();
  const save = () =>
    start(async () => {
      try {
        await renameFile(file.id, label);
        onClose();
      } catch (error) {
        toastError(error);
      }
    });
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Renommer"
      description="Le nom du fichier suit : Simon_Fontaine_<nom>."
      width="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Annuler
          </Button>
          <Button variant="primary" busy={pending} onClick={save}>
            Enregistrer
          </Button>
        </>
      }
    >
      <Input
        autoFocus
        value={label}
        className="w-full"
        onChange={(e) => setLabel(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && save()}
      />
    </Dialog>
  );
}

function FileRow({ file, waiting }: { file: FileRecord; waiting: number }) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  const [renaming, setRenaming] = useState(false);
  const toAdd = !file.sha;

  return (
    <li className="group flex items-center gap-3 py-2">
      <span
        className={cn(
          "flex size-8 shrink-0 items-center justify-center rounded-md",
          toAdd
            ? "border border-dashed border-line-strong text-ink-3"
            : "bg-sunken text-ink-3",
        )}
      >
        <Icon name={toAdd ? "upload" : "link"} size="sm" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium">{file.label}</div>
        <div className="truncate text-sm text-ink-3">
          {toAdd
            ? waiting > 1
              ? `PDF à ajouter, une fois pour ${waiting} candidatures`
              : "PDF à ajouter"
            : [file.name, formatSize(file.size)].filter(Boolean).join(" · ")}
        </div>
      </div>
      {toAdd ? (
        <>
          <input
            ref={input}
            type="file"
            hidden
            onChange={(e) => {
              const chosen = e.target.files?.[0];
              e.target.value = "";
              if (!chosen) return;
              upload(chosen, { fillId: file.id }, start, (count) =>
                count > 1
                  ? `Ajouté aux ${count} candidatures`
                  : "Fichier ajouté",
              );
            }}
          />
          <Button
            size="sm"
            icon="upload"
            busy={pending}
            onClick={() => input.current?.click()}
          >
            Ajouter le PDF
          </Button>
        </>
      ) : (
        <a
          href={fileUrl(file)}
          target="_blank"
          rel="noreferrer"
          title={`Ouvrir ${file.name}`}
          aria-label={`Ouvrir ${file.name}`}
          className="flex size-8 items-center justify-center rounded-md text-ink-3 transition-colors hover:bg-hover hover:text-ink"
        >
          <Icon name="external" />
        </a>
      )}
      <Popover
        align="end"
        button={(props) => (
          <IconButton icon="more" label="Plus d'actions" size="sm" {...props} />
        )}
      >
        {(close) => (
          <>
            {!file.documentId && (
              <MenuItem
                icon="pen"
                onSelect={() => {
                  close();
                  setRenaming(true);
                }}
              >
                Renommer
              </MenuItem>
            )}
            <MenuItem
              icon="trash"
              danger
              onSelect={() => {
                close();
                deleteFile(file.id)
                  .then((removed) =>
                    toast("Fichier retiré", {
                      action: {
                        label: "Annuler",
                        run: () => restoreFile(removed),
                      },
                    }),
                  )
                  .catch(toastError);
              }}
            >
              Retirer
            </MenuItem>
          </>
        )}
      </Popover>
      <RenameDialog
        key={renaming ? "open" : "closed"}
        file={file}
        open={renaming}
        onClose={() => setRenaming(false)}
      />
    </li>
  );
}

export function FileList({
  files,
  waitingByLabel,
  className,
}: {
  files: FileRecord[];
  /** How many records, in all the data, wait for a file with each label. */
  waitingByLabel: Record<string, number>;
  className?: string;
}) {
  if (!files.length) return null;
  return (
    <ul className={cn("divide-y divide-line", className)}>
      {files.map((file) => (
        <FileRow
          key={file.id}
          file={file}
          waiting={waitingByLabel[file.label] ?? 1}
        />
      ))}
    </ul>
  );
}

/** "Ajouter un fichier": what was sent, or a proof. */
export function AddFileButton({
  applicationId,
  activityId,
  date,
  label = "Ajouter un fichier",
}: {
  applicationId?: string;
  activityId?: string;
  date?: string;
  label?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const role = useRef<"sent" | "evidence">("evidence");
  const [pending, start] = useTransition();
  const choose = (r: "sent" | "evidence") => {
    role.current = r;
    input.current?.click();
  };
  return (
    <>
      <input
        ref={input}
        type="file"
        hidden
        onChange={(e) => {
          const chosen = e.target.files?.[0];
          e.target.value = "";
          if (!chosen) return;
          upload(
            chosen,
            {
              role: role.current,
              applicationId: applicationId ?? "",
              activityId: activityId ?? "",
              date: date ?? "",
            },
            start,
            () =>
              role.current === "sent" ? "Pièce ajoutée" : "Preuve ajoutée",
          );
        }}
      />
      {applicationId ? (
        <Popover
          button={(props) => (
            <Button
              size="sm"
              variant="ghost"
              icon="plus"
              busy={pending}
              {...props}
            >
              {label}
            </Button>
          )}
        >
          {(close) => (
            <>
              <MenuItem
                icon="send"
                hint="CV, lettre, évaluation de stage…"
                onSelect={() => {
                  close();
                  choose("sent");
                }}
              >
                Une pièce envoyée
              </MenuItem>
              <MenuItem
                icon="done"
                hint="Accusé de réception, e-mail, capture d'écran"
                onSelect={() => {
                  close();
                  choose("evidence");
                }}
              >
                Une preuve
              </MenuItem>
            </>
          )}
        </Popover>
      ) : (
        <Button
          size="sm"
          variant="ghost"
          icon="plus"
          busy={pending}
          onClick={() => choose("evidence")}
        >
          {label}
        </Button>
      )}
    </>
  );
}
