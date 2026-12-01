import { DocumentsView } from "@/components/documents-view";
import { isPublicCvUpToDate } from "@/documents/pdf/stamp";
import { getHub } from "@/lib/db";
import { getStudioCatalog } from "@/lib/studio-data";
import { listDocuments } from "@/server";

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
