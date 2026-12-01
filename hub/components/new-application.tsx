"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createApplication } from "~/lib/actions";
import { today } from "~/lib/dates";
import type { ApplicationKind, Lang } from "~/lib/types";
import { channelSuggestions } from "~/lib/vocab";
import { DateField } from "./date-field";
import { Icon } from "./icons";
import { Dialog, toast, toastError } from "./overlays";
import { Button, Checkbox, Field, Input, Segmented, Textarea } from "./ui";

/** Four fields to start; the rest can wait. */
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
  const [pending, start] = useTransition();
  const [company, setCompany] = useState("");
  const [position, setPosition] = useState("");
  const [offerUrl, setOfferUrl] = useState("");
  const [kind, setKind] = useState<ApplicationKind>("offer");
  const [sent, setSent] = useState(false);
  const [appliedOn, setAppliedOn] = useState(today());
  const [more, setMore] = useState(false);
  const [location, setLocation] = useState("");
  const [contact, setContact] = useState("");
  const [channel, setChannel] = useState("");
  const [lang, setLang] = useState<Lang>("fr");
  const [offerText, setOfferText] = useState("");

  const reset = () => {
    setCompany("");
    setPosition("");
    setOfferUrl("");
    setKind("offer");
    setSent(false);
    setAppliedOn(today());
    setMore(false);
    setLocation("");
    setContact("");
    setChannel("");
    setLang("fr");
    setOfferText("");
  };

  const submit = () =>
    start(async () => {
      try {
        const id = await createApplication({
          company,
          position,
          offerUrl,
          kind,
          location,
          contact,
          channel,
          lang,
          offerText,
          appliedOn: sent ? appliedOn : "",
        });
        onClose();
        reset();
        toast(
          sent
            ? "Candidature enregistrée"
            : "Candidature créée, en préparation",
        );
        router.push(`/candidatures/${id}`);
      } catch (error) {
        toastError(error);
      }
    });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Nouvelle candidature"
      description="L'essentiel suffit : le reste se complète ensuite."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Annuler
          </Button>
          <Button
            variant="primary"
            busy={pending}
            disabled={!company.trim()}
            onClick={submit}
          >
            {sent ? "Enregistrer" : "Créer"}
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (company.trim()) submit();
        }}
      >
        <div className="grid grid-cols-2 gap-3">
          <Field label="Entreprise">
            <Input
              autoFocus
              value={company}
              list="known-companies"
              placeholder="Nom usuel"
              onChange={(e) => setCompany(e.target.value)}
            />
            <datalist id="known-companies">
              {companies.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </Field>
          <Field label="Poste">
            <Input
              value={position}
              placeholder="Intitulé de l'offre"
              onChange={(e) => setPosition(e.target.value)}
            />
          </Field>
        </div>
        <Field label="Lien de l'offre" hint="Facultatif">
          <Input
            value={offerUrl}
            type="url"
            placeholder="https://…"
            onChange={(e) => setOfferUrl(e.target.value)}
          />
        </Field>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Segmented
            value={kind}
            onChange={setKind}
            options={[
              { value: "offer", label: "Offre" },
              { value: "spontaneous", label: "Spontanée" },
              { value: "agency", label: "Agence" },
            ]}
          />
          <Segmented
            value={lang}
            onChange={setLang}
            size="sm"
            options={[
              { value: "fr", label: "FR", title: "Candidature en français" },
              { value: "en", label: "EN", title: "Candidature en anglais" },
            ]}
          />
        </div>
        <div className="rounded-lg bg-sunken px-3 py-2.5">
          <Checkbox
            checked={sent}
            onChange={setSent}
            label="Je l'ai déjà envoyée"
          />
          {sent && (
            <div className="mt-3 grid grid-cols-2 gap-3">
              <Field label="Envoyée le">
                <DateField
                  value={appliedOn}
                  onChange={setAppliedOn}
                  prefer="past"
                />
              </Field>
              <Field label="Par">
                <Input
                  value={channel}
                  list="channel-suggestions"
                  placeholder="Site, Indeed, e-mail…"
                  onChange={(e) => setChannel(e.target.value)}
                />
              </Field>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => setMore(!more)}
          className="flex items-center gap-1 self-start text-sm text-ink-2 hover:text-ink"
        >
          <Icon name={more ? "chevronDown" : "chevronRight"} size={14} />
          Plus de détails
        </button>
        {more && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Lieu">
                <Input
                  value={location}
                  placeholder="Ville"
                  onChange={(e) => setLocation(e.target.value)}
                />
              </Field>
              <Field label="Contact">
                <Input
                  value={contact}
                  placeholder="Mme Dupont (RH)"
                  onChange={(e) => setContact(e.target.value)}
                />
              </Field>
            </div>
            {!sent && (
              <Field label="Canal prévu">
                <Input
                  value={channel}
                  list="channel-suggestions"
                  placeholder="Site, Indeed, e-mail…"
                  onChange={(e) => setChannel(e.target.value)}
                />
              </Field>
            )}
            <Field
              label="Texte de l'offre"
              hint="Collé ici, il reste disponible même si l'annonce disparaît."
            >
              <Textarea
                value={offerText}
                rows={4}
                className="max-h-60"
                onChange={(e) => setOfferText(e.target.value)}
              />
            </Field>
          </div>
        )}
        <datalist id="channel-suggestions">
          {channelSuggestions.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}
