/**
 * The shape of the two content files. `profile.json` follows the
 * "carnet-profile" format, version 1, so an export from Carnet drops in;
 * `site.json` holds what only the website needs.
 *
 * Checked before every build (scripts/check-content.ts). The pages import the
 * types only, so Zod never reaches the browser.
 */
import { z } from "zod";

const localized = z.strictObject({ fr: z.string(), en: z.string() });
const text = z.union([z.string(), localized]);
const id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/);
const webUrl = z.string().regex(/^https:\/\/\S+$/);
const date = z.string().regex(/^\d{4}(-(0[1-9]|1[0-2]))?$/);

const period = z.strictObject({
  start: date,
  end: z.union([date, z.literal("present")]).optional(),
});

const place = z.strictObject({ city: text, country: text.optional() });

const entry = z.strictObject({
  id,
  title: text,
  subtitle: text.optional(),
  note: text.optional(),
  url: webUrl.optional(),
  repository: webUrl.optional(),
  period: period.optional(),
  location: place.optional(),
  summary: text.optional(),
  tags: z.array(z.string()).optional(),
  highlights: z.array(z.strictObject({ id, text })).optional(),
});

const skillGroup = z.strictObject({ id, name: text, items: z.array(text) });

const section = z.discriminatedUnion("kind", [
  z.strictObject({
    id,
    kind: z.literal("entries"),
    title: text,
    entries: z.array(entry),
  }),
  z.strictObject({
    id,
    kind: z.literal("skills"),
    title: text,
    groups: z.array(skillGroup),
  }),
]);

export const profileSchema = z.strictObject({
  $schema: z.string().optional(),
  format: z.literal("carnet-profile"),
  version: z.literal(1),
  updated: z.iso.datetime(),
  name: z.string().min(1),
  headline: text,
  summary: text,
  // Strict, with no phone field: a profile with a phone number does not build.
  contact: z.strictObject({
    email: z.email(),
    location: place,
    website: webUrl,
    links: z.array(z.strictObject({ label: z.string(), url: webUrl })),
  }),
  sections: z.array(section),
});

const image = z.strictObject({
  src: text,
  alt: localized,
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});

export const siteSchema = z.strictObject({
  /** Two sentences under the name on the home page. */
  pitch: localized,
  availability: localized,
  /**
   * How the home page shows each project: a large `feature` with a picture,
   * a `card` with its details folded, or a line in a `list`.
   */
  projects: z.record(
    id,
    z.strictObject({
      tier: z.enum(["feature", "card", "list"]),
      image: image.optional(),
    }),
  ),
  /** Education entries shown on the website, in order. */
  education: z.array(id),
  /** The public CV: its sections, entries and bullets, and adapted texts. */
  cv: z.strictObject({
    sections: z.array(
      z.strictObject({
        id,
        entries: z
          .array(z.strictObject({ id, bullets: z.array(id).optional() }))
          .optional(),
      }),
    ),
    text: z.record(z.string(), localized),
  }),
});

export type Profile = z.infer<typeof profileSchema>;
export type Site = z.infer<typeof siteSchema>;
export type Text = z.infer<typeof text>;
export type Period = z.infer<typeof period>;
export type Place = z.infer<typeof place>;
export type Entry = z.infer<typeof entry>;
export type SkillGroup = z.infer<typeof skillGroup>;
