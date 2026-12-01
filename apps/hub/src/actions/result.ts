import { revalidatePath } from "next/cache";
import { firstIssue } from "@/server/validation";

export type Result<T = null> =
  | { ok: true; data: T }
  | { ok: false; error: string };

/** Run a mutation, refresh every page, and turn errors into a message. */
export async function run<T>(fn: () => T | Promise<T>): Promise<Result<T>> {
  try {
    const data = await fn();
    revalidatePath("/", "layout");
    return { ok: true, data };
  } catch (error) {
    console.error(error);
    return { ok: false, error: firstIssue(error) };
  }
}

export function fileFrom(form: FormData, key = "file") {
  const file = form.get(key);
  if (!(file instanceof File) || file.size === 0)
    throw new Error("Choisissez un fichier.");
  return file;
}

export const num = (value: FormDataEntryValue | null) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
};
