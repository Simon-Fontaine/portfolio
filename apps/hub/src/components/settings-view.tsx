"use client";

import { Button, buttonVariants, useToast } from "@portfolio/ui";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  backupNowAction,
  restoreBackupAction,
  updateSettingsAction,
} from "@/actions/documents";
import type { BackupInfo } from "@/server/backup";
import { formatDate } from "@/server/dates";
import type { SettingsRow } from "@/server/schema";
import { control, Field, PageHeader, Section } from "./ui";

const size = (bytes: number) =>
  bytes > 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} Mo`
    : `${Math.round(bytes / 1024)} Ko`;
const when = (iso: string | null) =>
  iso
    ? new Intl.DateTimeFormat("fr-BE", {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(iso))
    : "jamais";

export function SettingsView({
  settings,
  backups,
  dataDir,
}: {
  settings: SettingsRow;
  backups: BackupInfo[];
  dataDir: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [confirmRestore, setConfirmRestore] = useState(false);
  const stale =
    !settings.lastBackupAt ||
    Date.now() - Date.parse(settings.lastBackupAt) > 7 * 86_400_000;

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Paramètres et sauvegardes" />
      <div className="flex flex-col gap-5">
        <Section title="Relevé Forem">
          <form
            action={(form) =>
              start(async () => {
                const res = await updateSettingsAction(
                  Object.fromEntries(form),
                );
                toast.push(
                  res.ok
                    ? { message: "Enregistré", tone: "success" }
                    : { message: res.error, tone: "danger" },
                );
                router.refresh();
              })
            }
            className="grid gap-3 sm:grid-cols-2"
          >
            <Field label="Nom">
              {(id) => (
                <input
                  id={id}
                  name="ownerName"
                  defaultValue={settings.ownerName}
                  required
                  className={control}
                />
              )}
            </Field>
            <Field
              label="Inscrit au Forem le"
              hint="Début par défaut de la période du relevé."
            >
              {(id) => (
                <input
                  id={id}
                  name="foremRegisteredOn"
                  defaultValue={formatDate(settings.foremRegisteredOn)}
                  placeholder="JJ/MM/AAAA"
                  className={control}
                />
              )}
            </Field>
            <Field
              label="Présentation (en tête du relevé)"
              hint="Une ligne : diplôme et situation."
              className="sm:col-span-2"
            >
              {(id) => (
                <input
                  id={id}
                  name="ownerIntro"
                  defaultValue={settings.ownerIntro}
                  className={control}
                />
              )}
            </Field>
            <Field label="« Sans nouvelles » après (jours)">
              {(id) => (
                <input
                  id={id}
                  name="staleAfterDays"
                  type="number"
                  min={3}
                  max={120}
                  defaultValue={settings.staleAfterDays}
                  className={control}
                />
              )}
            </Field>
            <Field
              label="Copier les sauvegardes dans"
              hint="Un dossier synchronisé (OneDrive…) ou une clé USB. Facultatif."
            >
              {(id) => (
                <input
                  id={id}
                  name="backupDir"
                  defaultValue={settings.backupDir ?? ""}
                  placeholder="C:\Users\…\OneDrive\Sauvegardes hub"
                  className={control}
                />
              )}
            </Field>
            <div className="flex justify-end sm:col-span-2">
              <Button
                type="submit"
                variant="primary"
                size="sm"
                disabled={pending}
              >
                Enregistrer
              </Button>
            </div>
          </form>
        </Section>

        <Section
          title="Sauvegardes"
          hint={`Une sauvegarde est un seul fichier .sqlite : toutes les données, fichiers compris. Une copie est faite chaque jour dans ${dataDir}\backups (30 jours gardés).`}
        >
          <p
            className={`mb-3 text-sm ${stale ? "text-danger" : "text-muted-foreground"}`}
          >
            Dernière sauvegarde : {when(settings.lastBackupAt)}
            {stale && " — plus d'une semaine."}
          </p>
          <div className="mb-4 flex flex-wrap gap-2">
            <a
              href="/api/backup"
              className={buttonVariants({ size: "sm", variant: "primary" })}
            >
              Télécharger une sauvegarde
            </a>
            {settings.backupDir && (
              <Button
                size="sm"
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    const res = await backupNowAction();
                    toast.push(
                      res.ok
                        ? {
                            message:
                              "Copie faite dans le dossier de sauvegarde",
                            tone: "success",
                          }
                        : { message: res.error, tone: "danger" },
                    );
                    router.refresh();
                  })
                }
              >
                Copier maintenant dans le dossier
              </Button>
            )}
          </div>
          {backups.length > 0 && (
            <ul className="mb-4 divide-y divide-border rounded-lg border border-border text-sm">
              {backups.map((b) => (
                <li key={b.name} className="flex justify-between px-3 py-1.5">
                  <span className="font-mono text-xs">{b.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {size(b.size)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <form
            action={(form) =>
              start(async () => {
                const res = await restoreBackupAction(form);
                if (!res.ok)
                  return toast.push({ message: res.error, tone: "danger" });
                toast.push({
                  message: `Restauré : ${res.data.summary.applications} candidatures, ${res.data.summary.activities} démarches. L'ancienne base est gardée dans backups.`,
                  tone: "success",
                });
                setConfirmRestore(false);
                router.refresh();
              })
            }
            className="grid gap-2 rounded-lg bg-surface p-3"
          >
            <span className="text-sm font-semi">Restaurer une sauvegarde</span>
            <input
              type="file"
              name="file"
              accept=".sqlite"
              required
              aria-label="Fichier de sauvegarde"
              className="text-sm"
            />
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={confirmRestore}
                onChange={(e) => setConfirmRestore(e.target.checked)}
              />
              Remplacer toutes les données actuelles (une copie de sécurité est
              faite avant).
            </label>
            <div>
              <Button
                type="submit"
                size="sm"
                variant="danger"
                disabled={!confirmRestore || pending}
              >
                Restaurer
              </Button>
            </div>
          </form>
        </Section>
      </div>
    </div>
  );
}
