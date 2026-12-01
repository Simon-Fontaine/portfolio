import { errorResponse, fileResponse } from "@/lib/download";
import { getHub } from "@/lib/hub";
import { getFile, INLINE_TYPES } from "@/server";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const file = getFile(getHub(), Number((await params).id));
  if (!file?.data) return errorResponse("Fichier introuvable.", 404);
  const mime = file.mime ?? "application/octet-stream";
  const download = new URL(request.url).searchParams.has("download");
  return fileResponse(file.data, {
    filename: file.filename ?? file.label,
    mime,
    inline: !download && INLINE_TYPES.has(mime),
  });
}
