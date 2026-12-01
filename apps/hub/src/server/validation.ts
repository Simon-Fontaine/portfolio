/** Input validation for every mutation (forms and server actions). */
import { cvSpecSchema } from "@portfolio/content";
import { z } from "zod";
import { parseDateInput } from "./dates";
import {
  ACTIVITY_KINDS,
  APPLICATION_KINDS,
  APPLICATION_STATUSES,
  CHANNELS,
  EVENT_KINDS,
  LANGUAGES,
} from "./schema";

/** Empty strings become null; text is trimmed. */
const optionalText = (max = 2000) =>
  z
    .string()
    .max(max)
    .nullish()
    .transform((v) => (v?.trim() ? v.trim() : null));

const requiredText = (max = 300) => z.string().trim().min(1).max(max);

const date = z.string().transform((v, ctx) => {
  const parsed = parseDateInput(v);
  if (!parsed) {
    ctx.addIssue({
      code: "custom",
      message: "date invalide (ex. 19/11/2026, 11/2026 ou 2026)",
    });
    return z.NEVER;
  }
  return parsed;
});

const optionalDate = z
  .string()
  .nullish()
  .transform((v, ctx) => {
    if (!v?.trim()) return null;
    const parsed = parseDateInput(v);
    if (!parsed) {
      ctx.addIssue({ code: "custom", message: "date invalide" });
      return z.NEVER;
    }
    return parsed;
  });

const time = z
  .string()
  .nullish()
  .transform((v, ctx) => {
    if (!v?.trim()) return null;
    const m = v.trim().match(/^(\d{1,2})[:h](\d{2})?$/);
    if (!m || Number(m[1]) > 23 || Number(m[2] ?? 0) > 59) {
      ctx.addIssue({ code: "custom", message: "heure invalide (ex. 14:30)" });
      return z.NEVER;
    }
    return `${m[1].padStart(2, "0")}:${m[2] ?? "00"}`;
  });

const url = z
  .string()
  .nullish()
  .transform((v, ctx) => {
    if (!v?.trim()) return null;
    try {
      const parsed = new URL(v.trim());
      if (!/^https?:$/.test(parsed.protocol)) throw new Error();
      return parsed.toString();
    } catch {
      ctx.addIssue({ code: "custom", message: "adresse web invalide" });
      return z.NEVER;
    }
  });

const applicationFields = {
  company: requiredText(200),
  position: z.string().trim().max(300),
  location: optionalText(200),
  contact: optionalText(300),
  kind: z.enum(APPLICATION_KINDS),
  channel: z.enum(CHANNELS).nullish(),
  language: z.enum(LANGUAGES),
  offerUrl: url,
  reference: optionalText(200),
  offerText: optionalText(50_000),
  date,
  status: z.enum(APPLICATION_STATUSES),
  nextActionAt: optionalDate,
  nextActionNote: optionalText(300),
  notes: optionalText(5000),
};

export const applicationInput = z.object({
  ...applicationFields,
  position: applicationFields.position.default(""),
  kind: applicationFields.kind.default("offer"),
  channel: applicationFields.channel.default(null),
  language: applicationFields.language.default("fr"),
  status: applicationFields.status.default("draft"),
});
export type ApplicationInput = z.input<typeof applicationInput>;
/** No defaults here: a patch must never reset a field it does not mention. */
export const applicationPatch = z.object(applicationFields).partial();

export const eventInput = z.object({
  applicationId: z.number().int().positive(),
  date,
  time,
  location: optionalText(200),
  kind: z.enum(EVENT_KINDS),
  note: optionalText(1000),
});
export const eventPatch = eventInput.omit({ applicationId: true }).partial();

const activityFields = {
  date,
  kind: z.enum(ACTIVITY_KINDS),
  organisation: requiredText(200),
  title: requiredText(300),
  detail: optionalText(1000),
  outcome: optionalText(1000),
  notes: optionalText(5000),
};
export const activityInput = z.object({
  ...activityFields,
  kind: activityFields.kind.default("other"),
});
export const activityPatch = z.object(activityFields).partial();

export const settingsInput = z.object({
  ownerName: requiredText(200),
  ownerIntro: z.string().trim().max(500).default(""),
  foremRegisteredOn: optionalDate,
  staleAfterDays: z.coerce.number().int().min(3).max(120),
  backupDir: optionalText(500),
});

const letterContent = z.object({
  cv: z.string().nullish(),
  contact: z.string().nullish(),
  company: z.string().nullish(),
  address: z.array(z.string()).default([]),
  place: z.string().nullish(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  role: z.string().nullish(),
  subject: z.string().nullish(),
  greeting: z.string().nullish(),
  paragraphs: z.array(z.string()).default([]),
  closing: z.string().nullish(),
});
const cvContent = z.object({ baseVariant: z.string(), spec: cvSpecSchema });

export const documentPatch = z.object({
  title: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .regex(/^[\p{L}\p{N}_ .-]+$/u, "nom de fichier invalide")
    .optional(),
  lang: z.enum(LANGUAGES).optional(),
  content: z.unknown().optional(),
});

export function validateDocumentContent(
  kind: "cv" | "letter",
  content: unknown,
) {
  return kind === "cv"
    ? cvContent.parse(content)
    : letterContent.parse(content);
}

export const snippetInput = z.object({
  lang: z.enum(LANGUAGES).default("fr"),
  title: requiredText(120),
  text: requiredText(5000),
});

/** Parse a patch and keep only the keys that were actually sent. */
export function parsePatch<T extends z.ZodType>(
  schema: T,
  input: unknown,
): Partial<z.output<T>> {
  const data = schema.parse(input) as Record<string, unknown>;
  const sent = new Set(Object.keys((input ?? {}) as object));
  return Object.fromEntries(
    Object.entries(data).filter(([key]) => sent.has(key)),
  ) as Partial<z.output<T>>;
}

/** First problem, phrased for a toast. */
export function firstIssue(error: unknown): string {
  if (error instanceof z.ZodError) {
    const issue = error.issues[0];
    const field = issue.path.join(".");
    return field ? `${field} : ${issue.message}` : issue.message;
  }
  return error instanceof Error ? error.message : String(error);
}
