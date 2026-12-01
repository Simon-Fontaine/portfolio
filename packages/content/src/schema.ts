/**
 * Validation for the git-tracked content in `packages/content/data/`.
 *
 * One schema serves three places: the website build (load and fail loudly),
 * the hub forms (validate before writing the file) and the tests.
 * Browser-safe: no `node:*` imports.
 */
import { z } from "zod";
import { CV_SECTIONS, type CvSpec, type CvVariant } from "./cv-spec";
import type { Profile } from "./types";

const trimmed = z
  .string()
  .min(1, "must not be empty")
  .refine((s) => s === s.trim(), "has extra spaces");

const slug = z
  .string()
  .regex(/^[a-z0-9][a-z0-9-]*$/, "must be lowercase letters, digits and -");

export const stringsSchema = z.strictObject({ fr: trimmed, en: trimmed });
export const textSchema = z.union([trimmed, stringsSchema], {
  error: "must be a text, or { fr, en } with both languages",
});

const dateValue = z
  .string()
  .regex(
    /^\d{4}(-(0[1-9]|1[0-2]))?$/,
    'must be a date like "2026" or "2026-02"',
  );

const period = z
  .strictObject({
    start: dateValue,
    end: z.union([dateValue, z.literal("present")]).optional(),
  })
  .refine(
    (p) => !p.end || p.end === "present" || p.start <= p.end,
    "end is before start",
  );

const httpsUrl = z.string().refine((value) => {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}, "must be an absolute https:// URL");

const place = z.strictObject({ city: trimmed, country: textSchema });
const highlight = z.strictObject({ id: slug, text: stringsSchema });
const image = z.strictObject({ src: trimmed, alt: textSchema });

const experience = z.strictObject({
  id: slug,
  role: textSchema,
  organization: textSchema,
  url: httpsUrl.optional(),
  period,
  location: place,
  summary: textSchema.optional(),
  highlights: z.array(highlight).optional(),
  tech: z.array(trimmed).optional(),
});

const project = z.strictObject({
  id: slug,
  name: textSchema,
  context: textSchema,
  period: period.optional(),
  summary: textSchema,
  highlights: z.array(highlight).optional(),
  tech: z.array(trimmed),
  repository: httpsUrl.optional(),
  demo: httpsUrl.optional(),
  featured: z.boolean().optional(),
  image: image.optional(),
  screenshot: image.optional(),
});

const education = z.strictObject({
  id: slug,
  degree: textSchema,
  school: trimmed,
  url: httpsUrl.optional(),
  period,
  location: place,
  summary: textSchema.optional(),
});

const skillGroup = z.strictObject({
  id: slug,
  name: textSchema,
  items: z.array(textSchema),
});

function uniqueIds(
  items: { id: string }[],
  ctx: z.RefinementCtx,
  path: (string | number)[],
) {
  const seen = new Set<string>();
  items.forEach((item, index) => {
    if (seen.has(item.id))
      ctx.addIssue({
        code: "custom",
        message: `duplicate id \`${item.id}\``,
        path: [...path, index, "id"],
      });
    seen.add(item.id);
  });
}

export const profileSchema = z
  .strictObject({
    name: trimmed,
    headline: textSchema,
    summary: textSchema,
    about: textSchema,
    availability: textSchema,
    location: place,
    mainStack: z.array(trimmed),
    email: z.string().regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "is not an email"),
    website: httpsUrl,
    social: z.array(
      z.strictObject({
        id: z.enum(["github", "linkedin"]),
        label: trimmed,
        url: httpsUrl,
      }),
    ),
    experience: z.array(experience),
    projects: z.array(project),
    education: z.array(education),
    skills: z.array(skillGroup),
    languages: z.array(z.strictObject({ name: textSchema, level: textSchema })),
  })
  .superRefine((p, ctx) => {
    for (const key of [
      "experience",
      "projects",
      "education",
      "skills",
    ] as const)
      uniqueIds(p[key], ctx, [key]);
    for (const key of ["experience", "projects"] as const)
      p[key].forEach((entry, index) => {
        uniqueIds(entry.highlights ?? [], ctx, [key, index, "highlights"]);
      });
  });

const cvBullet = z.strictObject({
  id: slug,
  text: stringsSchema.optional(),
});
const cvEntry = z.strictObject({
  id: slug,
  summary: stringsSchema.nullable().optional(),
  bullets: z.array(cvBullet).optional(),
  items: z.array(textSchema).optional(),
});
const cvSection = z.strictObject({
  id: z.enum(CV_SECTIONS),
  entries: z.array(cvEntry),
});

export const cvSpecSchema = z.strictObject({
  headline: stringsSchema.optional(),
  sections: z.array(cvSection),
});

export const cvVariantSchema = cvSpecSchema.extend({
  id: slug,
  name: trimmed,
  fileName: z
    .string()
    .regex(/^[A-Za-z0-9_-]+$/, "must only use letters, digits, _ and -"),
  publish: z.boolean(),
});

export const cvVariantsSchema = z
  .array(cvVariantSchema)
  .superRefine((variants, ctx) => {
    uniqueIds(variants, ctx, []);
    const names = new Set<string>();
    variants.forEach((v, index) => {
      if (names.has(v.fileName))
        ctx.addIssue({
          code: "custom",
          message: `file name \`${v.fileName}\` is used twice`,
          path: [index, "fileName"],
        });
      names.add(v.fileName);
    });
    if (variants.filter((v) => v.publish).length !== 1)
      ctx.addIssue({
        code: "custom",
        message: "exactly one variant must be published",
        path: [],
      });
  });

/** "profile.experience[0].period.start: must be a date…" for each problem. */
export function formatIssues(error: z.ZodError, root: string): string[] {
  return error.issues.map((issue) => {
    const where = issue.path.reduce<string>(
      (acc, key) =>
        typeof key === "number" ? `${acc}[${key}]` : `${acc}.${String(key)}`,
      root,
    );
    return `${where}: ${issue.message}`;
  });
}

export class ContentError extends Error {
  constructor(
    readonly file: string,
    readonly problems: string[],
  ) {
    super(`${file}:\n  ${problems.join("\n  ")}`);
    this.name = "ContentError";
  }
}

export function parseProfile(data: unknown, file = "profile.json"): Profile {
  const result = profileSchema.safeParse(data);
  if (!result.success)
    throw new ContentError(file, formatIssues(result.error, "profile"));
  return result.data as Profile;
}

export function parseCvVariants(
  data: unknown,
  file = "cv-variants.json",
): CvVariant[] {
  const result = cvVariantsSchema.safeParse(data);
  if (!result.success)
    throw new ContentError(file, formatIssues(result.error, "variants"));
  return result.data as CvVariant[];
}

export function parseCvSpec(data: unknown): CvSpec {
  return cvSpecSchema.parse(data) as CvSpec;
}
