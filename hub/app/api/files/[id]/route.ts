import { readBlob } from "~/lib/files";
import { readStore } from "~/lib/store";

/** Types the browser may show; anything else (HTML, e-mails…) is downloaded. */
const viewable = /^(application\/pdf|image\/(png|jpeg|webp|gif)|text\/plain)/;

/** Open a stored file (PDFs show in the browser's viewer). */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const file = readStore().files.find((f) => f.id === id);
  if (!file?.sha) return new Response("Fichier introuvable.", { status: 404 });
  try {
    const data = readBlob(file);
    const name = encodeURIComponent(file.name || `${file.label}.pdf`);
    const inline = viewable.test(file.mime);
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type": inline ? file.mime : "application/octet-stream",
        "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${name}`,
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
