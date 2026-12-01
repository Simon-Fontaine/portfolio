import { loadCvVariants } from "@portfolio/content/master";
import { renderCv } from "@/documents";
import { errorResponse, fileResponse } from "@/lib/download";
import { privateDetails } from "@/server";

export const dynamic = "force-dynamic";

/** A git-tracked CV variant as PDF (with the private phone number: for sending). */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const id = (await params).id;
    const variant = loadCvVariants().find((v) => v.id === id);
    if (!variant) return errorResponse("Variante introuvable.", 404);
    const url = new URL(request.url);
    const lang = url.searchParams.get("lang") === "en" ? "en" : "fr";
    const pdf = await renderCv(variant, lang, privateDetails());
    return fileResponse(pdf, {
      filename: `${variant.fileName}_${lang.toUpperCase()}.pdf`,
      mime: "application/pdf",
      inline: !url.searchParams.has("download"),
    });
  } catch (error) {
    return errorResponse(error);
  }
}
