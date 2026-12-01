import { listDocuments } from "@portfolio/core";
import { isPublicCvUpToDate } from "@portfolio/documents/pdf/stamp";
import { DocumentsView } from "@/components/documents-view";
import { getHub } from "@/lib/db";
import { getStudioCatalog } from "@/lib/studio-data";

export const dynamic = "force-dynamic";

export default function DocumentsPage() {
  const docs = listDocuments(getHub());
  const catalog = getStudioCatalog();
  const publicCvStatus = isPublicCvUpToDate();

  return (
    <DocumentsView
      documents={docs}
      catalog={catalog}
      publicCvStatus={publicCvStatus}
    />
  );
}
