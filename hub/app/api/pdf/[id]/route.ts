import { documentPdf } from "~/lib/docs";
import { pdfName } from "~/lib/letter";
import { contentDisposition } from "~/lib/names";
import { pageCount } from "~/lib/pdf";
import { readProfile } from "~/lib/profile";
import { mutate, readStore } from "~/lib/store";
import type { Lang } from "~/lib/types";

/**
 * Download a document as PDF. The file is kept, so that marking the
 * application as sent keeps exactly this PDF when nothing changed since.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const url = new URL(request.url);
  const store = readStore();
  const doc = store.documents.find((d) => d.id === id);
  if (!doc) return new Response("Document introuvable.", { status: 404 });
  const lang = (url.searchParams.get("lang") as Lang) || doc.lang;
  try {
    const { pdf, sha, hash } = await documentPdf(url.origin, doc, lang);
    if (!doc.sentAt && lang === doc.lang)
      await mutate((s) => {
        const target = s.documents.find((d) => d.id === id);
        if (target) target.lastExport = { sha, hash };
      });
    const application =
      store.applications.find((a) => a.id === doc.applicationId) ?? null;
    const name = pdfName(
      doc,
      doc.frozenProfile ?? readProfile(),
      application,
      lang,
    );
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": contentDisposition(
          url.searchParams.has("view") ? "inline" : "attachment",
          name,
        ),
        "X-Page-Count": String(pageCount(pdf)),
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return new Response((error as Error).message, { status: 500 });
  }
}
