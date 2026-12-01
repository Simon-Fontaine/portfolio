"use client";

import type { DocumentProvenance } from "@portfolio/core";
import {
  Badge,
  Button,
  Panel,
  Select,
  Table,
  TableContainer,
  Td,
  Th,
  useToast,
} from "@portfolio/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { createDocumentAction } from "@/actions/hub-actions";
import type { StudioCatalog } from "@/lib/studio-data";
import { ProvenanceBadge } from "./badges";
import { DocumentStudio, type StudioDocumentRecord } from "./document-studio";
import { useHubUI } from "./hub-context";

export interface LibraryDocumentRow extends StudioDocumentRecord {
  companyName: string | null;
  applicationPosition: string | null;
}

export function DocumentsView({
  documents,
  catalog,
  publicCvStatus,
}: {
  documents: LibraryDocumentRow[];
  catalog: StudioCatalog;
  publicCvStatus: { upToDate: boolean; reason?: string; inputHash: string };
}) {
  const router = useRouter();
  const toast = useToast();
  const { dict } = useHubUI();
  const [isPending, startTransition] = useTransition();

  const [publishing, setPublishing] = useState(false);
  const [provFilter, setProvFilter] = useState<"all" | DocumentProvenance>(
    "all",
  );
  const [activeDocId, setActiveDocId] = useState<number | null>(null);

  const filtered = useMemo(() => {
    if (provFilter === "all") return documents;
    return documents.filter((d) => d.provenance === provFilter);
  }, [documents, provFilter]);

  const activeDoc =
    activeDocId !== null
      ? (documents.find((d) => d.id === activeDocId) ?? null)
      : null;

  async function handlePublishPublicCv() {
    setPublishing(true);
    try {
      const res = await fetch("/api/documents/publish", { method: "POST" });
      const json = await res.json();
      if (!res.ok) {
        toast.push({
          message: `${dict.common.errorPrefix} ${json.error || res.statusText}`,
          tone: "danger",
        });
        return;
      }
      toast.push({ message: dict.documentsPage.publishDone, tone: "success" });
      router.refresh();
    } finally {
      setPublishing(false);
    }
  }

  function handleNewStandaloneLetter() {
    startTransition(async () => {
      const today = new Date().toISOString().slice(0, 10);
      const res = await createDocumentAction({
        applicationId: null,
        kind: "letter",
        lang: "fr",
        title: `Simon_Fontaine_LM_${today}`,
        contentJson: JSON.stringify({
          name: `Simon_Fontaine_LM_${today}`,
          date: today,
          paragraphs: [""],
        }),
      });
      if (!res.ok) {
        toast.push({
          message: `${dict.common.errorPrefix} ${res.error}`,
          tone: "danger",
        });
        return;
      }
      setActiveDocId(res.data.id);
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight">
            {dict.documentsPage.title}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {dict.documentsPage.subtitle}
          </p>
        </div>
        <Button
          size="sm"
          disabled={isPending}
          onClick={handleNewStandaloneLetter}
        >
          + {dict.documentsPage.newStandaloneLetter}
        </Button>
      </div>

      {/* Public CV Publish Card */}
      <Panel className="flex flex-wrap items-center justify-between gap-4 p-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h2 className="font-display text-lg font-bold">
              {dict.documentsPage.publishSectionTitle}
            </h2>
            <Badge tone={publicCvStatus.upToDate ? "success" : "warning"}>
              {publicCvStatus.upToDate
                ? dict.documentsPage.publishUpToDate
                : dict.documentsPage.publishStale}
            </Badge>
          </div>
          <p className="font-mono text-xs text-muted-foreground">
            apps/web/public/cv/Simon_Fontaine_CV_&#123;FR,EN&#125;.pdf · hash{" "}
            {publicCvStatus.inputHash.slice(0, 12)}
            {publicCvStatus.reason ? ` (${publicCvStatus.reason})` : ""}
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          disabled={publishing}
          onClick={handlePublishPublicCv}
        >
          {publishing ? dict.common.loading : dict.documentsPage.publishButton}
        </Button>
      </Panel>

      {/* CV Variants */}
      <section className="space-y-2">
        <h2 className="font-display text-lg font-bold">
          {dict.documentsPage.variantsTitle}
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {catalog.variants.map((v) => (
            <Panel key={v.id} className="p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="font-semi">{v.name}</div>
                {v.publish && <Badge tone="success">public</Badge>}
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                id: <code>{v.id}</code> · {v.languages.join(", ").toUpperCase()}
              </div>
              <div className="mt-2 text-xs text-muted-foreground line-clamp-2">
                {v.fr.headline}
              </div>
            </Panel>
          ))}
        </div>
      </section>

      {activeDoc && (
        <DocumentStudio
          key={activeDoc.id}
          doc={activeDoc}
          catalog={catalog}
          onClose={() => setActiveDocId(null)}
          onDuplicated={(id) => setActiveDocId(id)}
        />
      )}

      {/* All Documents with Provenance Filter */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-lg font-bold">
            {dict.documentsPage.allDocsTitle} ({filtered.length})
          </h2>
          <Select
            aria-label={dict.documentsPage.provenanceFilter}
            value={provFilter}
            onChange={(e) =>
              setProvFilter(e.target.value as "all" | DocumentProvenance)
            }
            className="w-auto"
          >
            <option value="all">
              {dict.documentsPage.provenanceFilter}: {dict.common.all}
            </option>
            <option value="original">{dict.provenance.original}</option>
            <option value="reconstructed">
              {dict.provenance.reconstructed}
            </option>
            <option value="missing">{dict.provenance.missing}</option>
          </Select>
        </div>

        <TableContainer>
          <Table>
            <thead>
              <tr>
                <Th>Document</Th>
                <Th>{dict.common.company}</Th>
                <Th>{dict.common.kind}</Th>
                <Th>Provenance</Th>
                <Th>{dict.common.actions}</Th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((doc) => (
                <tr key={doc.id} className="group/row">
                  <Td className="font-semi">
                    <div>{doc.title}</div>
                    {doc.provenanceSource && (
                      <div className="text-xs font-normal text-muted-foreground">
                        {doc.provenanceSource}
                      </div>
                    )}
                  </Td>
                  <Td>
                    {doc.applicationId ? (
                      <Link
                        href={`/applications/${doc.applicationId}`}
                        className="text-accent hover:underline"
                      >
                        {doc.companyName}
                      </Link>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </Td>
                  <Td className="text-xs">
                    <Badge tone="outline">
                      {doc.kind.toUpperCase()} v{doc.version} (
                      {doc.lang.toUpperCase()})
                    </Badge>
                  </Td>
                  <Td>
                    <ProvenanceBadge provenance={doc.provenance} dict={dict} />
                  </Td>
                  <Td>
                    <div className="flex items-center gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setActiveDocId(doc.id)}
                      >
                        {dict.workspace.openStudio}
                      </Button>
                      <a
                        href={`/api/documents/${doc.id}/pdf`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <Button size="sm" variant="ghost">
                          PDF
                        </Button>
                      </a>
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </TableContainer>
      </section>
    </div>
  );
}
