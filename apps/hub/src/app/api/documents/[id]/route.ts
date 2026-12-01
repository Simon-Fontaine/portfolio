import { errorResponse, fileResponse } from "@/lib/download";
import { getHub } from "@/lib/hub";
import { documentPdf, getDocument } from "@/server";

export const dynamic = "force-dynamic";

/** The document's PDF: the frozen original once sent, a fresh render before. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = getHub();
    const doc = getDocument(ctx, Number((await params).id));
    if (!doc) return errorResponse("Document introuvable.", 404);
    const pdf = await documentPdf(ctx, doc);
    return fileResponse(pdf, {
      filename: `${doc.title}.pdf`,
      mime: "application/pdf",
      inline: !new URL(request.url).searchParams.has("download"),
    });
  } catch (error) {
    return errorResponse(error);
  }
}
