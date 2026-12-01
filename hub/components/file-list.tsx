"use client";
/**
 * Files kept with an application or an activity: what was sent (with its
 * provenance) and proofs. A file marked "missing" can be added later, and
 * the same upload can complete every other record missing the same file.
 */
import { useRef, useState, useTransition } from "react";
import { deleteFile, restoreFile, updateFile, uploadFile } from "~/lib/actions";
import type { FileRecord, Provenance } from "~/lib/types";
import { provenanceInfo } from "~/lib/vocab";
import { Icon } from "./icons";
import {
  MenuItem,
  MenuLabel,
  MenuSeparator,
  Popover,
  toast,
  toastError,
} from "./overlays";
import { Badge, Button, cn, IconButton } from "./ui";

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
      const count = await uploadFile(form);
      toast(message(count));
    } catch (error) {
      toastError(error);
    }
  });
}

function FileRow({
  file,
  sameMissing,
}: {
  file: FileRecord;
  /** Other records missing a file with the same label. */
  sameMissing: number;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  const [fillAll, setFillAll] = useState(true);
  const info = provenanceInfo[file.provenance];
  const missing = file.provenance === "missing";

  return (
    <li className="group flex items-center gap-3 py-2">
      <span
        className={cn(
          "flex size-8 shrink-0 items-center justify-center rounded-md",
          missing ? "bg-red-soft text-red" : "bg-sunken text-ink-3",
        )}
      >
        <Icon name={missing ? "warning" : "clip"} size={15} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate font-medium">
            {file.label || file.name}
          </span>
          {file.provenance !== "original" && (
            <span title={info.hint}>
              <Badge tone={info.tone}>{info.label}</Badge>
            </span>
          )}
        </div>
        <div className="truncate text-sm text-ink-3">
          {[
            file.name,
            formatSize(file.size),
            file.note || (missing ? "Le fichier n'est pas archivé" : ""),
          ]
            .filter(Boolean)
            .join(" · ")}
        </div>
      </div>
      {missing ? (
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
                  fillId: file.id,
                  fillAll: fillAll && sameMissing > 0 ? "1" : "",
                  provenance: "original",
                },
                start,
                (count) =>
                  count > 1
                    ? `Fichier ajouté à ${count} candidatures`
                    : "Fichier ajouté",
              );
            }}
          />
          {sameMissing > 0 ? (
            <Popover
              align="end"
              className="w-80 p-3"
              button={(props) => (
                <Button size="sm" icon="upload" busy={pending} {...props}>
                  Ajouter le fichier
                </Button>
              )}
            >
              {(close) => (
                <div className="flex flex-col gap-3">
                  <p className="text-base">
                    Ce fichier manque aussi pour{" "}
                    <strong>
                      {sameMissing} autre{sameMissing > 1 ? "s" : ""}{" "}
                      candidature
                      {sameMissing > 1 ? "s" : ""}
                    </strong>
                    .
                  </p>
                  <label className="flex items-center gap-2 text-base">
                    <input
                      type="checkbox"
                      checked={fillAll}
                      onChange={(e) => setFillAll(e.target.checked)}
                      className="size-4 accent-[var(--accent)]"
                    />
                    L'ajouter partout
                  </label>
                  <Button
                    variant="primary"
                    size="sm"
                    icon="upload"
                    onClick={() => {
                      close();
                      input.current?.click();
                    }}
                  >
                    Choisir le PDF envoyé
                  </Button>
                </div>
              )}
            </Popover>
          ) : (
            <Button
              size="sm"
              icon="upload"
              busy={pending}
              onClick={() => input.current?.click()}
            >
              Ajouter le fichier
            </Button>
          )}
        </>
      ) : (
        <a
          href={`/api/files/${file.id}`}
          target="_blank"
          rel="noreferrer"
          title="Ouvrir le fichier"
          className="flex size-8 items-center justify-center rounded-md text-ink-3 transition-colors hover:bg-hover hover:text-ink"
        >
          <Icon name="eye" size={16} />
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
            <MenuLabel>Provenance</MenuLabel>
            {(["original", "reconstructed", "missing"] as Provenance[])
              .filter((p) => (p === "missing" ? !file.sha : Boolean(file.sha)))
              .map((p) => (
                <MenuItem
                  key={p}
                  icon={file.provenance === p ? "check" : undefined}
                  hint={provenanceInfo[p].hint}
                  onSelect={() => {
                    close();
                    updateFile(file.id, { provenance: p }).catch(toastError);
                  }}
                >
                  {provenanceInfo[p].label}
                </MenuItem>
              ))}
            <MenuSeparator />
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
    </li>
  );
}

export function FileList({
  files,
  missingByLabel,
  className,
}: {
  files: FileRecord[];
  /** How many records in all the data miss each label. */
  missingByLabel: Record<string, number>;
  className?: string;
}) {
  if (!files.length) return null;
  return (
    <ul className={cn("divide-y divide-line", className)}>
      {files.map((file) => (
        <FileRow
          key={file.id}
          file={file}
          sameMissing={
            file.provenance === "missing"
              ? Math.max(0, (missingByLabel[file.label] ?? 1) - 1)
              : 0
          }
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
                icon="checkCircle"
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
