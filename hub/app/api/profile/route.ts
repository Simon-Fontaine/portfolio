import { revalidatePath } from "next/cache";
import type { Profile } from "@/content/types";
import { writeProfile } from "~/lib/profile";

/** Save the profile (src/content/profile.json) once it is complete. */
export async function PUT(request: Request) {
  const profile = (await request.json()) as Profile;
  const errors = writeProfile(profile);
  if (errors.length) return Response.json({ errors }, { status: 422 });
  revalidatePath("/", "layout");
  return Response.json({ ok: true });
}
