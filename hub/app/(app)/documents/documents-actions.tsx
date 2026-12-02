"use client";
import { useRouter } from "next/navigation";
import { useRef, useTransition } from "react";
import { FileList } from "~/components/file-list";
import { Icon } from "~/components/icons";
import {
  MenuItem,
  MenuLabel,
  MenuSeparator,
  Popover,
  toast,
  toastError,
} from "~/components/overlays";
import { Button } from "~/components/ui";
import {
  createCv,
  createLetter,
  publishPublicCvs,
  uploadFile,
} from "~/lib/actions";
import type { FileRecord } from "~/lib/types";

export function DocumentsActions({
  cvTemplates,
  letters,
}: {
  cvTemplates: { id: string; title: string }[];
  letters: { id: string; title: string }[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const open = (create: () => Promise<string>) =>
    start(async () => {
      try {
        router.push(`/editeur/${await create()}`);
      } catch (error) {
        toastError(error);
      }
    });
  return (
    <>
      <Popover
        align="end"
        button={(props) => (
          <Button icon="filePlus" busy={pending} {...props}>
            Nouvelle lettre
          </Button>
        )}
      >
        {(close) => (
          <div className="max-h-80 overflow-y-auto">
            <MenuItem
              hint="Pour une candidature, partez plutôt de sa page"
              onSelect={() => {
                close();
                open(() => createLetter({}));
              }}
            >
              Lettre vierge
            </MenuItem>
            {letters.length > 0 && (
              <>
                <MenuSeparator />
                <MenuLabel>Repartir d'une lettre</MenuLabel>
                {letters.map((l) => (
                  <MenuItem
                    key={l.id}
                    onSelect={() => {
                      close();
                      open(() => createLetter({ fromId: l.id }));
                    }}
                  >
                    {l.title}
                  </MenuItem>
                ))}
              </>
            )}
          </div>
        )}
      </Popover>
      <Popover
        align="end"
        button={(props) => (
          <Button variant="primary" icon="filePlus" busy={pending} {...props}>
            Nouveau CV
          </Button>
        )}
      >
        {(close) => (
          <>
            <MenuLabel>À partir de</MenuLabel>
            {cvTemplates.map((t) => (
              <MenuItem
                key={t.id}
                onSelect={() => {
                  close();
                  open(() =>
                    createCv({ fromId: t.id, title: `${t.title} (variante)` }),
                  );
                }}
              >
                {t.title}
              </MenuItem>
            ))}
            <MenuSeparator />
            <MenuItem
              hint="Tout le profil, à trier"
              onSelect={() => {
                close();
                open(() => createCv({ title: "Nouveau CV" }));
              }}
            >
              Mon profil complet
            </MenuItem>
          </>
        )}
      </Popover>
    </>
  );
}

export function PublicCvStatus({ upToDate }: { upToDate: boolean }) {
  const [pending, start] = useTransition();
  if (upToDate)
    return (
      <span className="flex items-center gap-1.5 text-sm text-ink-3">
        <Icon name="checkCircle" size={14} className="text-green" />
        PDF du portfolio à jour
      </span>
    );
  return (
    <span className="flex items-center gap-2 text-sm text-ink-2">
      PDF du portfolio à mettre à jour
      <Button
        size="sm"
        icon="refresh"
        busy={pending}
        onClick={() =>
          start(async () => {
            try {
              await publishPublicCvs();
              toast("PDF du portfolio mis à jour : pensez à les commiter");
            } catch (error) {
              toastError(error);
            }
          })
        }
      >
        Mettre à jour
      </Button>
    </span>
  );
}

export function LibrarySection({ files }: { files: FileRecord[] }) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  return (
    <section>
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h2 className="text-md font-semibold">
            Pièces jointes réutilisables
          </h2>
          <p className="text-sm text-ink-3">
            Proposées à chaque envoi : évaluation de stage, diplôme, lettre de
            recommandation…
          </p>
        </div>
        <input
          ref={input}
          type="file"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            start(async () => {
              const form = new FormData();
              form.set("file", file);
              form.set("role", "library");
              try {
                await uploadFile(form);
                toast("Pièce jointe ajoutée");
              } catch (error) {
                toastError(error);
              }
            });
          }}
        />
        <Button
          icon="upload"
          busy={pending}
          onClick={() => input.current?.click()}
        >
          Ajouter
        </Button>
      </div>
      {files.length ? (
        <div className="rounded-lg border border-line bg-surface px-4 shadow-sm">
          <FileList files={files} missingByLabel={{}} />
        </div>
      ) : (
        <p className="rounded-lg border border-dashed border-line-strong px-4 py-5 text-center text-ink-3">
          Aucune pièce jointe pour l'instant.
        </p>
      )}
    </section>
  );
}
