import { loadCvVariants, loadProfile } from "@portfolio/content/master";
import type { Metadata } from "next";
import { DocumentsHome } from "@/components/documents-home";
import { getHub } from "@/lib/hub";
import { listDocuments, listSnippets } from "@/server";
import { contentStatus } from "@/server/content-repo";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "CV & lettres" };

export default function DocumentsPage() {
  const ctx = getHub();
  const profile = loadProfile();
  return (
    <DocumentsHome
      profile={{ name: profile.name, headline: profile.headline }}
      variants={loadCvVariants(profile).map(
        ({ id, name, fileName, publish }) => ({ id, name, fileName, publish }),
      )}
      documents={listDocuments(ctx)}
      snippets={listSnippets(ctx)}
      status={contentStatus()}
    />
  );
}
