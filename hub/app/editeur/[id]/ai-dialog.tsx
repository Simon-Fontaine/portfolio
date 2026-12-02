"use client";
/**
 * "Adapter avec une IA": copy one block for any AI chat, paste its answer
 * back, review the changes one by one, and create the adapted version.
 * No key, no connection: everything goes through the clipboard.
 */
import { useMemo, useState, useTransition } from "react";
import type { Profile } from "@/content/types";
import { cn } from "@/lib/cn";
import { Icon } from "~/components/icons";
import { Dialog, toast, toastError } from "~/components/overlays";
import { Badge, Button, Checkbox, Select } from "~/components/ui";
import { createAdaptedVersion } from "~/lib/actions";
import {
  type AiCv,
  type AiLetter,
  applyCvChanges,
  applyLetterChanges,
  type CvChange,
  corpusOf,
  cvChanges,
  cvForAi,
  cvFromAi,
  cvRequest,
  type LetterChange,
  letterChanges,
  letterForAi,
  letterFromAi,
  letterRequest,
  readCvAnswer,
  readLetterAnswer,
  wordDiff,
} from "~/lib/ai";
import { sectionNames } from "~/lib/labels";
import type { Application, Doc } from "~/lib/types";

type Review =
  | { kind: "cv"; before: AiCv; changes: CvChange[]; notes: string[] }
  | {
      kind: "letter";
      before: AiLetter;
      answer: AiLetter;
      changes: LetterChange[];
      notes: string[];
    };

function Diff({ before, after }: { before: string; after: string }) {
  // Each piece is keyed by where it starts in the combined text.
  let at = 0;
  return (
    <p className="leading-relaxed">
      {wordDiff(before, after).map((piece) => {
        const key = `${piece.kind}:${at}`;
        at += piece.text.length;
        if (piece.kind === "same") return <span key={key}>{piece.text}</span>;
        if (piece.kind === "del")
          return (
            <del
              key={key}
              className="rounded-sm bg-red-soft px-0.5 text-red decoration-red/60"
            >
              {piece.text}
            </del>
          );
        return (
          <ins
            key={key}
            className="rounded-sm bg-green-soft px-0.5 text-green no-underline"
          >
            {piece.text}
          </ins>
        );
      })}
    </p>
  );
}

function describeCv(change: CvChange) {
  switch (change.type) {
    case "sectionOrder":
      return {
        title: "Nouvel ordre des sections",
        body: change.after.map((s) => sectionNames[s]).join(" → "),
      };
    case "section":
      return {
        title: change.on ? "Afficher la section" : "Masquer la section",
        body: sectionNames[change.section],
      };
    case "entryOrder":
      return {
        title: "Nouvel ordre",
        body: change.after.map((id) => change.labels[id] ?? id).join(" → "),
      };
    case "entry":
      return {
        title: change.on ? "Ajouter au CV" : "Retirer du CV",
        body: change.label,
      };
    case "bulletOrder":
      return {
        title: `Nouvel ordre des points · ${change.label}`,
        body: change.after.map((id) => change.labels[id] ?? id).join(" → "),
      };
    case "bullet":
      return {
        title: change.on ? "Afficher le point" : "Masquer le point",
        body: change.label,
      };
    case "newBullet":
      return { title: "Nouveau point", body: change.text };
    case "text":
      return { title: change.label, body: "" };
  }
}

function describeLetter(change: LetterChange) {
  switch (change.type) {
    case "field":
      return { title: change.label, body: "" };
    case "reworded":
      return { title: `Paragraphe ${change.from + 1} reformulé`, body: "" };
    case "added":
      return { title: "Nouveau paragraphe", body: change.text };
    case "removed":
      return {
        title: `Paragraphe ${change.from + 1} retiré`,
        body: change.text,
      };
    case "order":
      return {
        title: "Nouvel ordre des paragraphes",
        body: "Les paragraphes gardés suivent l'ordre proposé.",
      };
  }
}

export function AiDialog({
  open,
  onClose,
  doc,
  profile,
  application,
  applications,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  doc: Doc;
  profile: Profile;
  application: Application | null;
  applications: Application[];
  onCreated: (id: string) => void;
}) {
  const [appId, setAppId] = useState(
    application?.id ?? applications[0]?.id ?? "",
  );
  const [copied, setCopied] = useState(false);
  const [pasted, setPasted] = useState("");
  const [error, setError] = useState("");
  const [review, setReview] = useState<Review | null>(null);
  const [accepted, setAccepted] = useState<Set<string>>(new Set());
  const [adopt, setAdopt] = useState<Set<string>>(new Set());
  const [pending, start] = useTransition();
  const target =
    application ?? applications.find((a) => a.id === appId) ?? null;
  const what = doc.kind === "cv" ? "CV" : "lettre";

  const copy = async () => {
    const request =
      doc.kind === "cv"
        ? cvRequest(cvForAi(doc, profile, doc.lang), target)
        : letterRequest(letterForAi(doc), profile, target);
    try {
      await navigator.clipboard.writeText(request);
      setCopied(true);
      toast("Demande copiée : collez-la dans votre IA");
    } catch {
      toastError(new Error("Le presse-papiers n'est pas accessible."));
    }
  };

  const importAnswer = () => {
    setError("");
    const corpus = corpusOf(
      profile,
      doc,
      target?.company,
      target?.position,
      target?.description,
    );
    if (doc.kind === "cv") {
      const read = readCvAnswer(pasted, doc.lang);
      if (!read.ok) return setError(read.error);
      const before = cvForAi(doc, profile, read.value.lang);
      const notes = [...read.warnings];
      const changes = cvChanges(before, read.value, corpus, notes);
      if (!changes.length)
        return setError(notes[0] ?? "La réponse ne propose aucun changement.");
      setReview({ kind: "cv", before, changes, notes });
      setAccepted(
        new Set(changes.filter((c) => !c.flags.length).map((c) => c.id)),
      );
    } else {
      const read = readLetterAnswer(pasted, doc.lang);
      if (!read.ok) return setError(read.error);
      const before = letterForAi(doc);
      const changes = letterChanges(before, read.value, corpus);
      if (!changes.length)
        return setError("La réponse ne propose aucun changement.");
      setReview({
        kind: "letter",
        before,
        answer: read.value,
        changes,
        notes: read.warnings,
      });
      setAccepted(
        new Set(changes.filter((c) => !c.flags.length).map((c) => c.id)),
      );
    }
    setAdopt(new Set());
  };

  const apply = () =>
    start(async () => {
      if (!review || !target) return;
      try {
        let id: string;
        if (review.kind === "cv" && doc.kind === "cv") {
          const result = applyCvChanges(
            review.before,
            review.changes,
            accepted,
          );
          const cv = cvFromAi(doc, profile, result);
          const adopted = review.changes
            .filter(
              (c) =>
                c.type === "text" &&
                c.adoptable &&
                accepted.has(c.id) &&
                adopt.has(c.id),
            )
            .map((c) => ({
              key: (c as { key: string }).key,
              lang: result.lang,
              text: (c as { after: string }).after,
            }));
          id = await createAdaptedVersion({
            sourceId: doc.id,
            applicationId: target.id,
            cv,
            adopt: adopted,
          });
        } else if (review.kind === "letter") {
          const result = applyLetterChanges(
            review.before,
            review.answer,
            review.changes,
            accepted,
          );
          id = await createAdaptedVersion({
            sourceId: doc.id,
            applicationId: target.id,
            letter: letterFromAi(result),
            adopt: [],
          });
        } else return;
        onClose();
        onCreated(id);
      } catch (e) {
        toastError(e);
      }
    });

  const changes: (CvChange | LetterChange)[] = review?.changes ?? [];
  const groups = useMemo(() => {
    const map = new Map<string, (CvChange | LetterChange)[]>();
    for (const c of changes) map.set(c.group, [...(map.get(c.group) ?? []), c]);
    return [...map.entries()];
  }, [changes]);
  const flagged = changes.filter((c) => c.flags.length).length;
  const toggle = (set: Set<string>, id: string) => {
    const next = new Set(set);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      width={review ? "xl" : "lg"}
      title={review ? "Vérifier les changements" : "Adapter avec une IA"}
      description={
        review
          ? `${changes.length} changement${changes.length > 1 ? "s" : ""} proposé${changes.length > 1 ? "s" : ""}${flagged ? `, dont ${flagged} à vérifier (décochés)` : ""}. Une nouvelle version est créée : l'original et votre profil ne changent pas.`
          : `Avec ChatGPT, Claude ou une autre IA : rien n'est envoyé d'ici, tout passe par le presse-papiers.`
      }
      footer={
        review ? (
          <>
            <Button
              variant="ghost"
              className="mr-auto"
              onClick={() => setReview(null)}
            >
              Retour
            </Button>
            <Button
              variant="primary"
              icon="check"
              busy={pending}
              disabled={!accepted.size}
              onClick={apply}
            >
              Créer la version adaptée ({accepted.size})
            </Button>
          </>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose}>
              Fermer
            </Button>
            <Button
              variant="primary"
              icon="sparkles"
              disabled={!pasted.trim() || !target}
              onClick={importAnswer}
            >
              Importer la réponse de l'IA
            </Button>
          </>
        )
      }
    >
      {!review ? (
        <ol className="flex flex-col gap-5">
          <li className="flex gap-3">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-sm font-semibold text-accent">
              1
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-medium">Copier la demande</p>
              <p className="mt-0.5 text-sm text-ink-2">
                Elle contient les consignes, l'offre, votre {what} en JSON et le
                format de réponse attendu.
              </p>
              {!application && (
                <div className="mt-2">
                  <Select
                    value={appId}
                    onChange={(e) => setAppId(e.target.value)}
                  >
                    {applications.length === 0 && (
                      <option value="">Aucune candidature</option>
                    )}
                    {applications.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.company} · {a.position}
                      </option>
                    ))}
                  </Select>
                  <p className="mt-1 text-sm text-ink-3">
                    La version adaptée sera liée à cette candidature.
                  </p>
                </div>
              )}
              {target && (
                <p className="mt-2 rounded-md bg-sunken px-3 py-2 text-sm text-ink-2">
                  <strong className="font-medium text-ink">
                    {target.company}
                  </strong>
                  {target.position && ` · ${target.position}`}
                  {target.description
                    ? ` — ${target.description}`
                    : " — sans description : ajoutez-en une sur la candidature pour une meilleure adaptation."}
                </p>
              )}
              <Button
                className="mt-3"
                icon={copied ? "check" : "copy"}
                disabled={!target}
                onClick={copy}
              >
                {copied ? "Copiée" : "Copier la demande"}
              </Button>
            </div>
          </li>
          <li className="flex gap-3">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-sm font-semibold text-accent">
              2
            </span>
            <p className="pt-0.5 font-medium">
              La coller dans votre IA, puis copier toute sa réponse
            </p>
          </li>
          <li className="flex gap-3">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-sm font-semibold text-accent">
              3
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-medium">Coller la réponse ici</p>
              <textarea
                value={pasted}
                onChange={(e) => {
                  setPasted(e.target.value);
                  setError("");
                }}
                rows={6}
                spellCheck={false}
                placeholder='{ "version": 1, … } — le texte autour et les balises ```json sont acceptés'
                className="mt-2 w-full resize-y rounded-md border border-line bg-surface px-2.5 py-2 font-mono text-sm shadow-sm focus:border-accent focus:ring-2 focus:ring-accent-soft focus:outline-none"
              />
              {error && (
                <p className="mt-2 flex items-start gap-2 rounded-md bg-red-soft px-3 py-2 text-sm text-red">
                  <Icon name="warning" size="sm" className="mt-0.5" />
                  {error}
                </p>
              )}
            </div>
          </li>
        </ol>
      ) : (
        <div className="flex flex-col gap-5">
          {review.notes.length > 0 && (
            <ul className="rounded-md bg-sunken px-3 py-2 text-sm text-ink-2">
              {review.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          )}
          <div className="flex justify-end gap-2">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setAccepted(new Set(changes.map((c) => c.id)))}
            >
              Tout accepter
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setAccepted(new Set())}
            >
              Tout refuser
            </Button>
          </div>
          {groups.map(([group, items]) => (
            <section key={group}>
              <h3 className="mb-2 text-sm font-semibold text-ink-2">{group}</h3>
              <ul className="flex flex-col gap-2">
                {items.map((change) => {
                  const info =
                    review.kind === "cv"
                      ? describeCv(change as CvChange)
                      : describeLetter(change as LetterChange);
                  const on = accepted.has(change.id);
                  const before =
                    "before" in change && typeof change.before === "string"
                      ? change.before
                      : null;
                  const after =
                    "after" in change && typeof change.after === "string"
                      ? change.after
                      : null;
                  const adoptable =
                    change.type === "text" &&
                    (change as { adoptable: boolean }).adoptable;
                  return (
                    <li
                      key={change.id}
                      className={cn(
                        "rounded-lg border p-3 transition-colors",
                        change.flags.length
                          ? "border-amber/50 bg-amber-soft/40"
                          : "border-line",
                        !on && "opacity-60",
                      )}
                    >
                      <div className="flex items-start gap-3">
                        <Checkbox
                          checked={on}
                          onChange={() =>
                            setAccepted((s) => toggle(s, change.id))
                          }
                          className="mt-0.5"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium">{info.title}</p>
                          {before !== null && after !== null ? (
                            <div className="mt-1 text-sm">
                              <Diff before={before} after={after} />
                            </div>
                          ) : (
                            info.body && (
                              <p
                                className={cn(
                                  "mt-1 text-sm text-ink-2",
                                  change.type === "removed" && "line-through",
                                )}
                              >
                                {info.body}
                              </p>
                            )
                          )}
                          {change.flags.length > 0 && (
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {change.flags.map((f) => (
                                <Badge key={f} tone="amber">
                                  <Icon name="warning" size="xs" />
                                  {f}
                                </Badge>
                              ))}
                            </div>
                          )}
                          {adoptable && on && (
                            <Checkbox
                              checked={adopt.has(change.id)}
                              onChange={() =>
                                setAdopt((s) => toggle(s, change.id))
                              }
                              className="mt-2 text-sm text-ink-2"
                              label="Reprendre dans le profil"
                            />
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </Dialog>
  );
}
