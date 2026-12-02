import { revalidatePath } from "next/cache";
import { findDoc, mutate, now } from "~/lib/store";
import type { CvDoc, Doc, LetterDoc } from "~/lib/types";

/** Fields the editor may change; the rest is managed by the hub. */
const shared = ["title", "lang", "showPhone"] as const;
const cvFields = ["sections", "text"] as const;
const letterFields = [
  "headline",
  "recipient",
  "place",
  "date",
  "subject",
  "greeting",
  "paragraphs",
  "closing",
  "signature",
] as const;

/** Autosave from the editor (also sent with keepalive when leaving). */
export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const incoming = (await request.json()) as Partial<Doc>;
  try {
    const updatedAt = await mutate((store) => {
      const doc = findDoc(store, id);
      if (doc.sentAt)
        throw new Error("Ce document a été envoyé : il ne change plus.");
      const target = doc as unknown as Record<string, unknown>;
      const source = incoming as unknown as Record<string, unknown>;
      const fields = [
        ...shared,
        ...(doc.kind === "cv" ? cvFields : letterFields),
      ] as (keyof CvDoc | keyof LetterDoc)[];
      for (const field of fields)
        if (source[field] !== undefined) target[field] = source[field];
      doc.updatedAt = now();
      return doc.updatedAt;
    });
    revalidatePath("/", "layout");
    return Response.json({ updatedAt });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 409 });
  }
}
