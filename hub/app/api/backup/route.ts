import { revalidatePath } from "next/cache";
import { backupName, backupZip, restoreBackup } from "~/lib/backup";
import { contentDisposition } from "~/lib/names";

/** Download a backup: carnet.json, profile.json and every stored file. */
export async function GET() {
  return new Response(new Uint8Array(backupZip()), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": contentDisposition(
        "attachment",
        backupName("carnet-sauvegarde"),
      ),
      "Cache-Control": "no-store",
    },
  });
}

/** Restore a backup (the current state is saved first). */
export async function POST(request: Request) {
  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File))
    return Response.json({ error: "Aucun fichier." }, { status: 400 });
  try {
    const counts = restoreBackup(Buffer.from(await file.arrayBuffer()));
    revalidatePath("/", "layout");
    return Response.json(counts);
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 400 });
  }
}
