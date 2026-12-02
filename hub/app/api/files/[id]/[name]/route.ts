import { readBlob } from "~/lib/files";
import { contentDisposition } from "~/lib/names";
import { readStore } from "~/lib/store";

/** Types the browser may show; anything else (HTML, e-mails…) is downloaded. */
const viewable = /^(application\/pdf|image\/(png|jpeg|webp|gif)|text\/plain)/;

/**
 * A stored file, served under its clean name. The name is also the last
 * part of the URL, so the browser's PDF viewer saves it under that name.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; name: string }> },
) {
  const { id } = await params;
  const file = readStore().files.find((f) => f.id === id);
  if (!file?.sha) return new Response("Fichier introuvable.", { status: 404 });
  try {
    const data = readBlob(file);
    const inline = viewable.test(file.mime);
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type": inline ? file.mime : "application/octet-stream",
        "Content-Disposition": contentDisposition(
          inline ? "inline" : "attachment",
          file.name,
        ),
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return new Response("Le fichier n'est plus sur le disque.", {
      status: 410,
    });
  }
}
