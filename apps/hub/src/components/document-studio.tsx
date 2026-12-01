"use client";

import type { DocumentProvenance } from "@portfolio/core";
import type {
  Letter,
  LocalizedProfile,
} from "@portfolio/documents/engine/types";
import {
  A4PreviewFrame,
  CvTemplate,
  getLabels,
  LetterTemplate,
  type PageFitState,
} from "@portfolio/documents/templates";
import {
  Badge,
  Button,
  Input,
  Select,
  Textarea,
  useToast,
} from "@portfolio/ui";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState, useTransition } from "react";
import {
  duplicateDocumentAction,
  updateDocumentAction,
} from "@/actions/hub-actions";
import type {
  CvDocumentContent,
  LetterDocumentContent,
} from "@/lib/document-render";
import type { StudioCatalog } from "@/lib/studio-data";
import { ProvenanceBadge } from "./badges";
import { useHubUI } from "./hub-context";

export interface StudioDocumentRecord {
  id: number;
  applicationId: number | null;
  kind: "cv" | "letter";
  version: number;
  lang: "fr" | "en";
  title: string;
  contentJson: string;
  frozenProfileJson: string | null;
  locked: boolean;
  provenance: DocumentProvenance;
  provenanceSource: string | null;
  provenanceNote: string | null;
  sentAt: string | null;
}

function safeParseJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function validIsoDate(value: string | undefined): string {
  if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export function DocumentStudio({
  doc,
  catalog,
  onClose,
  onDuplicated,
}: {
  doc: StudioDocumentRecord;
  catalog: StudioCatalog;
  onClose: () => void;
  onDuplicated?: (newDocId: number) => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const { dict } = useHubUI();
  const [isPending, startTransition] = useTransition();

  const [title, setTitle] = useState(doc.title);
  const [lang, setLang] = useState<"fr" | "en">(doc.lang);
  const [fit, setFit] = useState<PageFitState | null>(null);
  const [scale, setScale] = useState(0.68);

  const initialCv = useMemo(
    () => safeParseJson<CvDocumentContent>(doc.contentJson, {}),
    [doc.contentJson],
  );
  const initialLetter = useMemo(
    () => safeParseJson<LetterDocumentContent>(doc.contentJson, {}),
    [doc.contentJson],
  );

  // CV fields
  const defaultVariantId =
    initialCv.variant ??
    catalog.variants.find((v) => v.publish)?.id ??
    catalog.variants[0]?.id ??
    "generic";
  const [variantId, setVariantId] = useState(defaultVariantId);
  const [headline, setHeadline] = useState(initialCv.headline ?? "");
  const [selectedProjects, setSelectedProjects] = useState<string[]>(
    initialCv.selectedProjects ?? [],
  );

  // Letter fields
  const [company, setCompany] = useState(initialLetter.company ?? "");
  const [contact, setContact] = useState(initialLetter.contact ?? "");
  const [addressText, setAddressText] = useState(
    (initialLetter.address ?? []).join("\n"),
  );
  const [letterDate, setLetterDate] = useState(
    initialLetter.date ?? validIsoDate(doc.sentAt ?? undefined),
  );
  const [place, setPlace] = useState(initialLetter.place ?? "");
  const [role, setRole] = useState(initialLetter.role ?? "");
  const [subject, setSubject] = useState(initialLetter.subject ?? "");
  const [greeting, setGreeting] = useState(initialLetter.greeting ?? "");
  const [paragraphsText, setParagraphsText] = useState(
    (initialLetter.paragraphs ?? []).join("\n\n"),
  );
  const [closing, setClosing] = useState(initialLetter.closing ?? "");

  const currentVariant =
    catalog.variants.find((v) => v.id === variantId) ?? catalog.variants[0];

  const resolvedProfile: LocalizedProfile = useMemo(() => {
    if (doc.locked && doc.frozenProfileJson) {
      try {
        return JSON.parse(doc.frozenProfileJson) as LocalizedProfile;
      } catch {
        // fallback to variant below
      }
    }
    const base = lang === "en" ? currentVariant.en : currentVariant.fr;
    const filteredProjects =
      selectedProjects.length > 0
        ? base.projects.filter((p) => selectedProjects.includes(p.id))
        : base.projects;
    return {
      ...base,
      headline: headline.trim() || base.headline,
      projects: filteredProjects.length > 0 ? filteredProjects : base.projects,
    };
  }, [
    doc.locked,
    doc.frozenProfileJson,
    lang,
    currentVariant,
    headline,
    selectedProjects,
  ]);

  const resolvedLetter: Letter = useMemo(() => {
    const paragraphs = paragraphsText
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);
    return {
      id: `doc-${doc.id}`,
      file: "hub-studio.md",
      name: title.replace(/\.pdf$/i, "") || "Simon_Fontaine_LM",
      lang,
      date: validIsoDate(letterDate),
      place: place.trim() || undefined,
      company: company.trim() || undefined,
      contact: contact.trim() || undefined,
      address: addressText
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean),
      role: role.trim() || undefined,
      subject: subject.trim() || undefined,
      greeting: greeting.trim() || undefined,
      closing: closing.trim() || undefined,
      paragraphs: paragraphs.length > 0 ? paragraphs : [""],
    };
  }, [
    doc.id,
    title,
    lang,
    letterDate,
    place,
    company,
    contact,
    addressText,
    role,
    subject,
    greeting,
    closing,
    paragraphsText,
  ]);

  const handleFitChange = useCallback((nextFit: PageFitState) => {
    setFit((prev) =>
      prev &&
      prev.fitsOnePage === nextFit.fitsOnePage &&
      prev.overflowPx === nextFit.overflowPx &&
      prev.contentHeightPx === nextFit.contentHeightPx
        ? prev
        : nextFit,
    );
  }, []);

  function buildContentJson(): string {
    if (doc.kind === "cv") {
      const payload: CvDocumentContent = {
        variant: variantId,
        headline: headline.trim() || undefined,
        selectedProjects:
          selectedProjects.length > 0 ? selectedProjects : undefined,
      };
      return JSON.stringify(payload);
    }
    const payload: LetterDocumentContent = {
      name: title.replace(/\.pdf$/i, ""),
      date: letterDate.trim() || undefined,
      place: place.trim() || undefined,
      company: company.trim() || undefined,
      contact: contact.trim() || undefined,
      address: addressText
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean),
      role: role.trim() || undefined,
      subject: subject.trim() || undefined,
      greeting: greeting.trim() || undefined,
      closing: closing.trim() || undefined,
      paragraphs: paragraphsText
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean),
    };
    return JSON.stringify(payload);
  }

  function handleSave() {
    if (doc.locked) return;
    startTransition(async () => {
      const res = await updateDocumentAction(doc.id, doc.applicationId, {
        title: title.trim() || doc.title,
        lang,
        contentJson: buildContentJson(),
      });
      if (!res.ok) {
        toast.push({
          message: `${dict.common.errorPrefix} ${res.error}`,
          tone: "danger",
        });
        return;
      }
      toast.push({ message: dict.common.saved, tone: "success" });
      router.refresh();
    });
  }

  function handleDuplicate() {
    startTransition(async () => {
      const res = await duplicateDocumentAction(doc.id, doc.applicationId);
      if (!res.ok) {
        toast.push({
          message: `${dict.common.errorPrefix} ${res.error}`,
          tone: "danger",
        });
        return;
      }
      toast.push({ message: dict.common.saved, tone: "success" });
      onDuplicated?.(res.data.id);
      router.refresh();
    });
  }

  const baseProjects =
    lang === "en" ? currentVariant.en.projects : currentVariant.fr.projects;

  return (
    <div className="rounded-panel border-2 border-border bg-surface/30 p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-display text-lg font-bold">
            {doc.kind === "cv"
              ? dict.workspace.cvStudioTitle
              : dict.workspace.letterStudioTitle}{" "}
            — v{doc.version}
          </h3>
          <Badge tone={doc.locked ? "neutral" : "accent"}>
            {doc.locked
              ? dict.workspace.lockedBadge
              : dict.workspace.draftBadge}
          </Badge>
          <ProvenanceBadge
            provenance={doc.provenance}
            dict={dict}
            title={doc.provenanceSource ?? undefined}
          />
          {fit && (
            <Badge
              tone={fit.fitsOnePage ? "success" : "danger"}
              data-testid="page-fit-badge"
            >
              {fit.fitsOnePage
                ? dict.workspace.fitsOnePage
                : `${dict.workspace.overflowWarning} (+${fit.overflowPx}px)`}
            </Badge>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            aria-label="Zoom"
            value={String(scale)}
            onChange={(e) => setScale(Number(e.target.value))}
            className="w-auto min-h-8 py-1 text-xs"
          >
            <option value="0.55">55%</option>
            <option value="0.68">68%</option>
            <option value="0.82">82%</option>
            <option value="1">100%</option>
          </Select>

          <a
            href={`/api/documents/${doc.id}/pdf`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <Button type="button" size="sm" variant="secondary">
              {dict.workspace.exportPdf}
            </Button>
          </a>

          {doc.locked ? (
            <Button
              type="button"
              size="sm"
              disabled={isPending}
              onClick={handleDuplicate}
            >
              {dict.workspace.duplicateVersion}
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              disabled={isPending}
              onClick={handleSave}
            >
              {dict.common.save}
            </Button>
          )}

          <Button type="button" size="sm" variant="ghost" onClick={onClose}>
            {dict.common.close}
          </Button>
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(300px,420px)_1fr]">
        {/* Editor pane */}
        <div className="space-y-3">
          <div className="grid gap-2 sm:grid-cols-[1fr_92px]">
            <div>
              <label
                htmlFor="studio-title"
                className="mb-1 block text-xs font-semi text-muted-foreground"
              >
                Title
              </label>
              <Input
                id="studio-title"
                value={title}
                disabled={doc.locked}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            <div>
              <label
                htmlFor="studio-lang"
                className="mb-1 block text-xs font-semi text-muted-foreground"
              >
                {dict.common.language}
              </label>
              <Select
                id="studio-lang"
                value={lang}
                disabled={doc.locked}
                onChange={(e) => setLang(e.target.value as "fr" | "en")}
              >
                <option value="fr">FR</option>
                <option value="en">EN</option>
              </Select>
            </div>
          </div>

          {doc.kind === "cv" ? (
            <>
              <div>
                <label
                  htmlFor="studio-variant"
                  className="mb-1 block text-xs font-semi text-muted-foreground"
                >
                  {dict.workspace.cvVariantLabel}
                </label>
                <Select
                  id="studio-variant"
                  value={variantId}
                  disabled={doc.locked}
                  onChange={(e) => setVariantId(e.target.value)}
                >
                  {catalog.variants.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} ({v.id})
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <label
                  htmlFor="studio-headline"
                  className="mb-1 block text-xs font-semi text-muted-foreground"
                >
                  {dict.workspace.cvHeadlineLabel}
                </label>
                <Input
                  id="studio-headline"
                  value={headline}
                  disabled={doc.locked}
                  onChange={(e) => setHeadline(e.target.value)}
                  placeholder={currentVariant[lang].headline}
                />
              </div>

              <div>
                <div className="mb-1.5 text-xs font-semi text-muted-foreground">
                  {dict.workspace.cvProjectsLabel}
                </div>
                <div className="space-y-1.5 rounded-tile border border-border bg-background p-2.5">
                  {baseProjects.map((project) => {
                    const checked =
                      selectedProjects.length === 0 ||
                      selectedProjects.includes(project.id);
                    return (
                      <label
                        key={project.id}
                        className="flex items-center gap-2 text-xs"
                      >
                        <input
                          type="checkbox"
                          disabled={doc.locked}
                          checked={checked}
                          onChange={(e) => {
                            const currentIds =
                              selectedProjects.length > 0
                                ? selectedProjects
                                : baseProjects.map((p) => p.id);
                            if (e.target.checked) {
                              setSelectedProjects([
                                ...new Set([...currentIds, project.id]),
                              ]);
                            } else {
                              setSelectedProjects(
                                currentIds.filter((id) => id !== project.id),
                              );
                            }
                          }}
                        />
                        <span className="font-semi">{project.name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="grid gap-2 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="letter-company"
                    className="mb-1 block text-xs font-semi text-muted-foreground"
                  >
                    {dict.common.company}
                  </label>
                  <Input
                    id="letter-company"
                    value={company}
                    disabled={doc.locked}
                    onChange={(e) => setCompany(e.target.value)}
                  />
                </div>
                <div>
                  <label
                    htmlFor="letter-contact"
                    className="mb-1 block text-xs font-semi text-muted-foreground"
                  >
                    {dict.workspace.letterRecipient}
                  </label>
                  <Input
                    id="letter-contact"
                    value={contact}
                    disabled={doc.locked}
                    onChange={(e) => setContact(e.target.value)}
                  />
                </div>
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="letter-date"
                    className="mb-1 block text-xs font-semi text-muted-foreground"
                  >
                    {dict.common.date}
                  </label>
                  <Input
                    id="letter-date"
                    value={letterDate}
                    disabled={doc.locked}
                    onChange={(e) => setLetterDate(e.target.value)}
                    placeholder="YYYY-MM-DD"
                  />
                </div>
                <div>
                  <label
                    htmlFor="letter-place"
                    className="mb-1 block text-xs font-semi text-muted-foreground"
                  >
                    {dict.common.location}
                  </label>
                  <Input
                    id="letter-place"
                    value={place}
                    disabled={doc.locked}
                    onChange={(e) => setPlace(e.target.value)}
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="letter-address"
                  className="mb-1 block text-xs font-semi text-muted-foreground"
                >
                  {dict.workspace.letterAddress}
                </label>
                <Textarea
                  id="letter-address"
                  value={addressText}
                  disabled={doc.locked}
                  onChange={(e) => setAddressText(e.target.value)}
                  className="min-h-16"
                />
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="letter-role"
                    className="mb-1 block text-xs font-semi text-muted-foreground"
                  >
                    {dict.common.position}
                  </label>
                  <Input
                    id="letter-role"
                    value={role}
                    disabled={doc.locked}
                    onChange={(e) => setRole(e.target.value)}
                  />
                </div>
                <div>
                  <label
                    htmlFor="letter-subject"
                    className="mb-1 block text-xs font-semi text-muted-foreground"
                  >
                    {dict.workspace.letterSubject}
                  </label>
                  <Input
                    id="letter-subject"
                    value={subject}
                    disabled={doc.locked}
                    onChange={(e) => setSubject(e.target.value)}
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="letter-greeting"
                  className="mb-1 block text-xs font-semi text-muted-foreground"
                >
                  {dict.workspace.letterGreeting}
                </label>
                <Input
                  id="letter-greeting"
                  value={greeting}
                  disabled={doc.locked}
                  onChange={(e) => setGreeting(e.target.value)}
                />
              </div>

              <div>
                <label
                  htmlFor="letter-body"
                  className="mb-1 block text-xs font-semi text-muted-foreground"
                >
                  {dict.workspace.letterParagraphs}
                </label>
                <Textarea
                  id="letter-body"
                  value={paragraphsText}
                  disabled={doc.locked}
                  onChange={(e) => setParagraphsText(e.target.value)}
                  className="min-h-48"
                />
              </div>

              <div>
                <label
                  htmlFor="letter-closing"
                  className="mb-1 block text-xs font-semi text-muted-foreground"
                >
                  {dict.workspace.letterClosing}
                </label>
                <Input
                  id="letter-closing"
                  value={closing}
                  disabled={doc.locked}
                  onChange={(e) => setClosing(e.target.value)}
                />
              </div>
            </>
          )}
        </div>

        {/* WYSIWYG Live A4 Preview Pane */}
        <div
          data-testid="a4-preview-pane"
          className="print-document overflow-auto rounded-tile border border-border bg-neutral-200/70 p-4 text-doc-ink dark:bg-neutral-900/60"
        >
          <A4PreviewFrame
            preset={doc.kind}
            scale={scale}
            onFitChange={handleFitChange}
          >
            {doc.kind === "cv" ? (
              <CvTemplate
                profile={resolvedProfile}
                locale={lang}
                labels={getLabels(lang)}
                details={catalog.privateDetails}
              />
            ) : (
              <LetterTemplate
                profile={resolvedProfile}
                letter={resolvedLetter}
                labels={getLabels(lang)}
                details={catalog.privateDetails}
              />
            )}
          </A4PreviewFrame>
        </div>
      </div>
    </div>
  );
}
