"use client";

import type { Text } from "@portfolio/content";
import { Badge, Button, buttonVariants, useToast } from "@portfolio/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  createLetterAction,
  deleteSnippetAction,
  publishPublicCvsAction,
  saveSnippetAction,
} from "@/actions/documents";
import type { Result } from "@/actions/result";
import type { Language } from "@/server/enums";
import { control, Empty, PageHeader, Section } from "./ui";

type Doc = {
  id: number;
  applicationId: number | null;
  kind: "cv" | "letter";
  title: string;
  lang: Language;
  lockedAt: string | null;
  updatedAt: string;
  company: string | null;
  position: string | null;
};
type Snippet = { id: number; lang: Language; title: string; text: string };

const fr = (t: Text) => (typeof t === "string" ? t : t.fr);

export function DocumentsHome({
  profile,
  variants,
  documents,
  snippets,
  status,
}: {
  profile: { name: string; headline: Text };
  variants: { id: string; name: string; fileName: string; publish: boolean }[];
  documents: Doc[];
  snippets: Snippet[];
  status: {
    uncommitted: string[];
    publicCvUpToDate: boolean;
    publicCvReason: string | null;
  };
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState<Snippet | "new" | null>(null);
  const run = <T,>(
    fn: () => Promise<Result<T>>,
    success?: string,
    then?: (d: T) => void,
  ) =>
    start(async () => {
      const res = await fn();
      if (!res.ok) return toast.push({ message: res.error, tone: "danger" });
      if (success) toast.push({ message: success, tone: "success" });
      then?.(res.data);
      router.refresh();
    });

  const letters = documents.filter((d) => d.kind === "letter");
  const cvs = documents.filter((d) => d.kind === "cv");

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title="CV & lettres"
        description="Le profil et les variantes de CV sont dans le dépôt (site web et CV publics). Les CV adaptés, les lettres et la bibliothèque restent sur cet ordinateur."
      />
      <div className="grid gap-5 lg:grid-cols-2">
        <Section
          title="Profil"
          hint="Source unique : site web, CV publics, toutes les variantes."
          actions={
            <Link
              href="/documents/profile"
              className={buttonVariants({ size: "sm", variant: "primary" })}
            >
              Modifier
            </Link>
          }
        >
          <p className="text-sm font-semi">{profile.name}</p>
          <p className="text-sm text-muted-foreground">
            {fr(profile.headline)}
          </p>
          <div className="mt-3 grid gap-1 text-xs">
            <p
              className={
                status.publicCvUpToDate
                  ? "text-muted-foreground"
                  : "text-danger"
              }
            >
              CV publics (site web, sans téléphone) :{" "}
              {status.publicCvUpToDate ? "à jour" : "à régénérer"}
            </p>
            {status.uncommitted.length > 0 && (
              <p className="text-muted-foreground">
                À committer : {status.uncommitted.join(", ")}
              </p>
            )}
            {!status.publicCvUpToDate && (
              <div>
                <Button
                  size="sm"
                  disabled={pending}
                  onClick={() =>
                    run(() => publishPublicCvsAction(), "CV publics régénérés")
                  }
                >
                  Régénérer les CV publics
                </Button>
              </div>
            )}
          </div>
        </Section>

        <Section
          title="Variantes de CV"
          hint="Points de départ des CV adaptés. Une seule est publiée sur le site."
        >
          <ul className="divide-y divide-border rounded-lg border border-border">
            {variants.map((v) => (
              <li
                key={v.id}
                className="flex items-center gap-2 px-3 py-2 text-sm"
              >
                <Link
                  href={`/documents/variants/${v.id}`}
                  className="min-w-0 flex-1 truncate font-semi hover:underline"
                >
                  {v.name}
                </Link>
                {v.publish && <Badge tone="accent">Public</Badge>}
                <a
                  href={`/api/variants/${v.id}?lang=fr`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-accent hover:underline"
                >
                  PDF FR
                </a>
                <a
                  href={`/api/variants/${v.id}?lang=en`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-accent hover:underline"
                >
                  PDF EN
                </a>
              </li>
            ))}
          </ul>
        </Section>

        <Section
          title="Lettres"
          actions={
            <Button
              size="sm"
              variant="ghost"
              disabled={pending}
              onClick={() =>
                run(
                  () => createLetterAction(null),
                  undefined,
                  (d) => router.push(`/documents/${d.id}`),
                )
              }
            >
              + Lettre sans candidature
            </Button>
          }
        >
          <DocList docs={letters} empty="Aucune lettre." />
        </Section>

        <Section
          title="CV adaptés"
          hint="Créés depuis une candidature (« Préparer le CV »)."
        >
          <DocList docs={cvs} empty="Aucun CV adapté." />
        </Section>

        <Section
          title="Bibliothèque de paragraphes"
          hint="Paragraphes réutilisables, à insérer dans une lettre."
          className="lg:col-span-2"
          actions={
            <Button size="sm" variant="ghost" onClick={() => setEditing("new")}>
              + Paragraphe
            </Button>
          }
        >
          {editing && (
            <form
              action={(form) =>
                run(
                  () =>
                    saveSnippetAction(
                      editing === "new" ? null : editing.id,
                      Object.fromEntries(form),
                    ),
                  "Enregistré",
                  () => setEditing(null),
                )
              }
              className="mb-3 grid gap-2 rounded-lg bg-surface p-3"
            >
              <div className="grid grid-cols-[1fr_6rem] gap-2">
                <input
                  name="title"
                  required
                  placeholder="Nom (ex. Stage 3D-Side)"
                  defaultValue={editing === "new" ? "" : editing.title}
                  aria-label="Nom"
                  className={control}
                />
                <select
                  name="lang"
                  defaultValue={editing === "new" ? "fr" : editing.lang}
                  aria-label="Langue"
                  className={control}
                >
                  <option value="fr">FR</option>
                  <option value="en">EN</option>
                </select>
              </div>
              <textarea
                name="text"
                required
                rows={4}
                defaultValue={editing === "new" ? "" : editing.text}
                aria-label="Texte"
                className={control}
              />
              <div className="flex justify-end gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setEditing(null)}
                >
                  Annuler
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  variant="primary"
                  disabled={pending}
                >
                  Enregistrer
                </Button>
              </div>
            </form>
          )}
          {snippets.length === 0 ? (
            <Empty>
              Vide. Enregistrez un paragraphe depuis une lettre ou ajoutez-en un
              ici.
            </Empty>
          ) : (
            <ul className="grid gap-2 sm:grid-cols-2">
              {snippets.map((s) => (
                <li
                  key={s.id}
                  className="rounded-lg border border-border p-3 text-sm"
                >
                  <div className="mb-1 flex items-center gap-2">
                    <span className="font-semi">{s.title}</span>
                    <Badge tone="outline">{s.lang.toUpperCase()}</Badge>
                    <button
                      type="button"
                      className="ml-auto text-xs text-muted-foreground hover:text-foreground"
                      onClick={() => setEditing(s)}
                    >
                      Modifier
                    </button>
                    <button
                      type="button"
                      className="text-xs text-muted-foreground hover:text-danger"
                      onClick={() =>
                        window.confirm("Supprimer ce paragraphe ?") &&
                        run(() => deleteSnippetAction(s.id), "Supprimé")
                      }
                    >
                      Supprimer
                    </button>
                  </div>
                  <p className="line-clamp-3 text-muted-foreground">{s.text}</p>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </div>
  );
}

function DocList({ docs, empty }: { docs: Doc[]; empty: string }) {
  if (docs.length === 0) return <Empty>{empty}</Empty>;
  return (
    <ul className="max-h-80 divide-y divide-border overflow-auto rounded-lg border border-border">
      {docs.map((d) => (
        <li key={d.id} className="flex items-center gap-2 px-3 py-2 text-sm">
          <Link
            href={`/documents/${d.id}`}
            className="min-w-0 flex-1 hover:underline"
          >
            <span className="block truncate font-semi">{d.title}</span>
            <span className="block truncate text-xs text-muted-foreground">
              {d.company ?? "Sans candidature"}
            </span>
          </Link>
          <span className="text-xs text-muted-foreground">
            {d.lang.toUpperCase()}
          </span>
          {d.lockedAt ? (
            <Badge tone="success">Envoyé</Badge>
          ) : (
            <Badge tone="accent">Brouillon</Badge>
          )}
        </li>
      ))}
    </ul>
  );
}
