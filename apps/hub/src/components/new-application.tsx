"use client";

import { Button, Dialog, useToast } from "@portfolio/ui";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createApplicationAction, repeatsAction } from "@/actions/applications";
import { KIND_LABEL, STATUS_LABEL } from "@/lib/labels";
import { formatDate } from "@/server/dates";
import { APPLICATION_KINDS, CHANNELS } from "@/server/enums";
import { control, Field } from "./ui";

const today = () => {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
};

type Repeat = { id: number; position: string; date: string; status: string };

/** "I found an offer": the minimum to start, everything else on the next page. */
export function NewApplicationDialog({
  open,
  onClose,
  companies,
}: {
  open: boolean;
  onClose: () => void;
  companies: string[];
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [repeats, setRepeats] = useState<Repeat[]>([]);
  const [alreadySent, setAlreadySent] = useState(false);

  async function checkRepeats(company: string) {
    if (!company.trim()) return setRepeats([]);
    const res = await repeatsAction(company);
    setRepeats(res.ok ? (res.data as Repeat[]) : []);
  }

  function submit(form: FormData) {
    const value = (k: string) => String(form.get(k) ?? "");
    start(async () => {
      const res = await createApplicationAction({
        company: value("company"),
        position: value("position"),
        location: value("location"),
        kind: value("kind") as (typeof APPLICATION_KINDS)[number],
        channel: (value("channel") || null) as (typeof CHANNELS)[number] | null,
        language: value("language") === "en" ? "en" : "fr",
        offerUrl: value("offerUrl"),
        offerText: value("offerText"),
        date: value("date") || today(),
        status: alreadySent ? "sent" : "draft",
      });
      if (!res.ok) {
        toast.push({ message: res.error, tone: "danger" });
        return;
      }
      onClose();
      setRepeats([]);
      router.push(`/applications/${res.data.id}`);
    });
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Nouvelle candidature"
      description="L'essentiel suffit : le reste se complète sur la page de la candidature."
    >
      <form action={submit} className="grid gap-3 sm:grid-cols-2">
        <Field
          label="Entreprise"
          hint="Nom usuel, sans forme juridique (ex. Acme, pas Acme S.A.)."
        >
          {(id) => (
            <>
              <input
                id={id}
                name="company"
                required
                list="hub-companies"
                autoComplete="off"
                className={control}
                onBlur={(e) => void checkRepeats(e.target.value)}
              />
              <datalist id="hub-companies">
                {companies.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </>
          )}
        </Field>
        <Field label="Poste" hint="Intitulé exact de l'offre.">
          {(id) => <input id={id} name="position" className={control} />}
        </Field>
        {repeats.length > 0 && (
          <p className="rounded-lg bg-warning px-3 py-2 text-sm text-warning-foreground sm:col-span-2">
            Déjà postulé chez cette entreprise :{" "}
            {repeats
              .map(
                (r) =>
                  `${r.position || "sans intitulé"} (${formatDate(r.date)}, ${STATUS_LABEL[r.status as keyof typeof STATUS_LABEL]})`,
              )
              .join(" ; ")}
          </p>
        )}
        <Field label="Type">
          {(id) => (
            <select
              id={id}
              name="kind"
              className={control}
              defaultValue="offer"
            >
              {APPLICATION_KINDS.map((k) => (
                <option key={k} value={k}>
                  {KIND_LABEL[k]}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Canal" hint="Par où la candidature est envoyée.">
          {(id) => (
            <select id={id} name="channel" className={control} defaultValue="">
              <option value="">—</option>
              {CHANNELS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Lieu" hint="Ville seulement.">
          {(id) => <input id={id} name="location" className={control} />}
        </Field>
        <Field label="Langue de la candidature">
          {(id) => (
            <select
              id={id}
              name="language"
              className={control}
              defaultValue="fr"
            >
              <option value="fr">Français</option>
              <option value="en">Anglais</option>
            </select>
          )}
        </Field>
        <Field label="Lien de l'offre" className="sm:col-span-2">
          {(id) => (
            <input
              id={id}
              name="offerUrl"
              type="url"
              placeholder="https://"
              className={control}
            />
          )}
        </Field>
        <Field
          label="Texte de l'offre (facultatif)"
          hint="Collez l'annonce : elle sert de référence pour adapter le CV et de preuve que l'offre existait."
          className="sm:col-span-2"
        >
          {(id) => (
            <textarea id={id} name="offerText" rows={4} className={control} />
          )}
        </Field>
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={alreadySent}
              onChange={(e) => setAlreadySent(e.target.checked)}
            />
            Déjà envoyée (hors du hub)
          </label>
          {alreadySent && (
            <input
              name="date"
              aria-label="Date d'envoi"
              defaultValue={today()}
              placeholder="JJ/MM/AAAA"
              className={`${control} w-36`}
            />
          )}
        </div>
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button variant="ghost" size="sm" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" variant="primary" size="sm" disabled={pending}>
            Créer
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
