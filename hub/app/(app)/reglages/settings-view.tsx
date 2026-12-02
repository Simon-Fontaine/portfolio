"use client";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { Icon } from "~/components/icons";
import { InlineDate, InlineField } from "~/components/inline-field";
import { Dialog, toast, toastError } from "~/components/overlays";
import { Button, ButtonLink, Card } from "~/components/ui";
import { backupNow, openDataFolder, updateSettings } from "~/lib/actions";
import { relative } from "~/lib/dates";
import type { Settings } from "~/lib/types";

function size(bytes: number) {
  return bytes < 1024 * 1024
    ? `${Math.round(bytes / 1024)} Ko`
    : `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} Mo`;
}

export function SettingsView({
  settings,
  dataDir,
  backups,
  counts,
}: {
  settings: Settings;
  dataDir: string;
  backups: { name: string; size: number; at: string }[];
  counts: {
    applications: number;
    activities: number;
    documents: number;
    files: number;
  };
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [restoreFile, setRestoreFile] = useState<File | null>(null);
  const [pending, start] = useTransition();
  const save = (patch: Partial<Settings>) => updateSettings(patch);

  const restore = () =>
    start(async () => {
      if (!restoreFile) return;
      const form = new FormData();
      form.set("file", restoreFile);
      const response = await fetch("/api/backup", {
        method: "POST",
        body: form,
      });
      const body = (await response.json()) as {
        error?: string;
        applications?: number;
      };
      if (!response.ok) {
        toastError(new Error(body.error ?? "Restauration impossible"));
        return;
      }
      setRestoreFile(null);
      toast(`Sauvegarde restaurée : ${body.applications} candidatures`);
      router.refresh();
    });

  return (
    <div className="flex flex-col gap-6">
      <Card
        title="Coordonnées privées"
        description="Imprimées sur les CV et lettres préparés ici. Jamais sur les CV du portfolio."
      >
        <div className="max-w-sm">
          <InlineField
            label="Téléphone"
            value={settings.phone}
            placeholder="+32 4…"
            onSave={(phone) => save({ phone })}
          />
        </div>
      </Card>

      <Card
        title="Relevé Forem"
        description="L'en-tête du relevé et sa période par défaut."
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-[12rem_1fr]">
          <InlineDate
            label="Inscrit au Forem le"
            value={settings.foremSince}
            onSave={(foremSince) => save({ foremSince })}
          />
          <InlineField
            label="Sous le nom"
            value={settings.reportSubtitle}
            placeholder="Bachelier en informatique (EPHEC, 2026)"
            onSave={(reportSubtitle) => save({ reportSubtitle })}
          />
        </div>
      </Card>

      <Card
        title="Suivi des candidatures"
        description="Une candidature envoyée sans réponse de l'employeur (un accusé de réception n'en est pas une) s'affiche « Sans réponse » après ce délai : dans les listes, sur Aujourd'hui et dans le relevé Forem."
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <InlineField
            label="« Sans réponse » après (jours)"
            value={String(settings.noResponseDays)}
            onSave={(v) => {
              const n = Number.parseInt(v, 10);
              if (!Number.isFinite(n) || n < 7)
                throw new Error("Un nombre de jours, au moins 7.");
              return save({ noResponseDays: n });
            }}
          />
          <InlineField
            label="Proposer une relance après (jours sans nouvelles)"
            value={String(settings.staleDays)}
            onSave={(v) => {
              const n = Number.parseInt(v, 10);
              if (!Number.isFinite(n) || n < 3)
                throw new Error("Un nombre de jours, au moins 3.");
              return save({ staleDays: n });
            }}
          />
        </div>
      </Card>

      <Card
        title="Vos données"
        description={`${counts.applications} candidatures, ${counts.activities} démarches, ${counts.documents} documents, ${counts.files} fichiers. Tout est dans un seul dossier, hors du dépôt Git.`}
      >
        <div className="flex flex-wrap items-center gap-3 rounded-md bg-sunken px-3 py-2">
          <code className="min-w-0 flex-1 truncate text-sm">{dataDir}</code>
          <Button
            size="sm"
            icon="folder"
            onClick={() => openDataFolder().catch(toastError)}
          >
            Ouvrir
          </Button>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2">
          <div>
            <div className="mb-1 font-medium">Sauvegarder</div>
            <p className="mb-3 text-sm text-ink-2">
              Une copie est faite automatiquement chaque jour (les 30 dernières
              sont gardées). Téléchargez-en une pour la mettre à l'abri
              ailleurs.
            </p>
            <div className="flex flex-wrap gap-2">
              <ButtonLink
                href="/api/backup"
                variant="primary"
                icon="download"
                download
              >
                Télécharger une sauvegarde
              </ButtonLink>
              <Button
                icon="archive"
                onClick={() =>
                  backupNow()
                    .then((name) => toast(`Sauvegarde ${name} écrite`))
                    .catch(toastError)
                }
              >
                Sauvegarder maintenant
              </Button>
            </div>
          </div>
          <div>
            <div className="mb-1 font-medium">Restaurer</div>
            <p className="mb-3 text-sm text-ink-2">
              Remplace vos données par celles d'une sauvegarde (.zip). L'état
              actuel est sauvegardé juste avant.
            </p>
            <input
              ref={input}
              type="file"
              accept=".zip,application/zip"
              hidden
              onChange={(e) => {
                setRestoreFile(e.target.files?.[0] ?? null);
                e.target.value = "";
              }}
            />
            <Button icon="upload" onClick={() => input.current?.click()}>
              Choisir une sauvegarde
            </Button>
          </div>
        </div>

        <div className="mt-6">
          <InlineField
            label="Copier aussi chaque sauvegarde dans ce dossier (OneDrive, clé USB…)"
            value={settings.backupMirror}
            placeholder="C:\Users\…\OneDrive\Carnet"
            onSave={(backupMirror) => save({ backupMirror })}
          />
        </div>

        {backups.length > 0 && (
          <div className="mt-6">
            <div className="mb-1 text-sm text-ink-3">Dernières sauvegardes</div>
            <ul className="divide-y divide-line text-sm">
              {backups.map((b) => (
                <li
                  key={b.name}
                  className="flex items-center justify-between gap-4 py-1.5"
                >
                  <span className="flex items-center gap-2">
                    <Icon name="archive" size="sm" className="text-ink-3" />
                    {b.name}
                  </span>
                  <span className="text-ink-3">
                    {size(b.size)} · {relative(b.at.slice(0, 10))}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Card>

      <Dialog
        open={Boolean(restoreFile)}
        onClose={() => setRestoreFile(null)}
        title="Restaurer cette sauvegarde ?"
        description={
          restoreFile
            ? `${restoreFile.name} remplacera vos données actuelles. Elles seront d'abord sauvegardées, vous pourrez donc revenir en arrière.`
            : ""
        }
        width="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setRestoreFile(null)}>
              Annuler
            </Button>
            <Button variant="primary" busy={pending} onClick={restore}>
              Restaurer
            </Button>
          </>
        }
      >
        <p className="text-sm text-ink-2">
          Le profil du portfolio (src/content/profile.json) est aussi remplacé
          s'il est dans la sauvegarde.
        </p>
      </Dialog>
    </div>
  );
}
