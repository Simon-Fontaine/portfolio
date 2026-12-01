import { z } from "zod";
import { parseFuzzyDateInput } from "./dates";
import {
  ACTIVITY_KINDS,
  APPLICATION_KINDS,
  APPLICATION_STATUSES,
  ATTACHMENT_KINDS,
  DATE_PRECISIONS,
  DOCUMENT_KINDS,
  EVENT_KINDS,
  LANGUAGES,
  PROVENANCE_VALUES,
} from "./db/schema";

const optionalTrimmed = z
  .string()
  .transform((v) => v.trim())
  .transform((v) => (v.length === 0 ? null : v))
  .nullable()
  .optional();

const optionalUrl = z
  .string()
  .transform((v) => v.trim())
  .refine(
    (v) => v.length === 0 || /^https?:\/\/.+/i.test(v),
    "URL must start with http:// or https://",
  )
  .transform((v) => (v.length === 0 ? null : v))
  .nullable()
  .optional();

const optionalTime = z
  .string()
  .transform((v) => v.trim())
  .refine(
    (v) => v.length === 0 || /^\d{1,2}:\d{2}$/.test(v),
    "Time must use HH:MM format",
  )
  .transform((v) => (v.length === 0 ? null : v))
  .nullable()
  .optional();

export const fuzzyDateInputSchema = z
  .string()
  .trim()
  .min(4, "Date is required")
  .transform((raw, ctx) => {
    const parsed = parseFuzzyDateInput(raw);
    if (!parsed) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Invalid date "${raw}" (use DD/MM/YYYY, MM/YYYY, YYYY, or ISO)`,
      });
      return z.NEVER;
    }
    return parsed;
  });

export const optionalFuzzyDateInputSchema = z
  .string()
  .nullable()
  .optional()
  .transform((raw, ctx) => {
    if (!raw?.trim()) return null;
    const parsed = parseFuzzyDateInput(raw);
    if (!parsed) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Invalid date "${raw}"`,
      });
      return z.NEVER;
    }
    return parsed;
  });

export const updateSettingsSchema = z.object({
  ownerName: z.string().trim().min(1).max(160).optional(),
  ownerIntro: z.string().trim().max(500).optional(),
  ownerSince: optionalFuzzyDateInputSchema,
  staleAfterDays: z.number().int().min(1).max(365).optional(),
  defaultLanguage: z.enum(LANGUAGES).optional(),
  backupMirrorDir: optionalTrimmed,
});

export const createCompanySchema = z.object({
  name: z.string().trim().min(1, "Company name is required").max(200),
  aliases: z.array(z.string().trim().min(1).max(200)).default([]),
  website: optionalUrl,
  notes: optionalTrimmed,
});

export const updateCompanySchema = createCompanySchema.partial();

export const createContactSchema = z.object({
  companyId: z.number().int().positive().nullable().optional(),
  name: z.string().trim().min(1, "Contact name is required").max(160),
  role: optionalTrimmed,
  email: z
    .string()
    .transform((v) => v.trim())
    .refine(
      (v) => v.length === 0 || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v),
      "Invalid email address",
    )
    .transform((v) => (v.length === 0 ? null : v))
    .nullable()
    .optional(),
  phone: optionalTrimmed,
  notes: optionalTrimmed,
});

export const updateContactSchema = createContactSchema.partial();

export const createApplicationSchema = z.object({
  companyId: z.number().int().positive().optional(),
  companyName: z.string().trim().min(1).max(200).optional(),
  contactId: z.number().int().positive().nullable().optional(),
  contactName: optionalTrimmed,
  date: fuzzyDateInputSchema,
  position: z.string().trim().max(240).default(""),
  location: optionalTrimmed,
  kind: z.enum(APPLICATION_KINDS).default("offer"),
  language: z.enum(LANGUAGES).default("fr"),
  channel: optionalTrimmed,
  offerUrl: optionalUrl,
  reference: optionalTrimmed,
  offerText: optionalTrimmed,
  status: z.enum(APPLICATION_STATUSES).default("draft"),
  statusManualOverride: z.boolean().default(false),
  nextActionAt: optionalFuzzyDateInputSchema,
  nextActionNote: optionalTrimmed,
  notes: optionalTrimmed,
  verify: optionalTrimmed,
});

export const updateApplicationSchema = z.object({
  companyId: z.number().int().positive().optional(),
  companyName: z.string().trim().min(1).max(200).optional(),
  contactId: z.number().int().positive().nullable().optional(),
  date: fuzzyDateInputSchema.optional(),
  position: z.string().trim().max(240).optional(),
  location: optionalTrimmed,
  kind: z.enum(APPLICATION_KINDS).optional(),
  language: z.enum(LANGUAGES).optional(),
  channel: optionalTrimmed,
  offerUrl: optionalUrl,
  reference: optionalTrimmed,
  offerText: optionalTrimmed,
  status: z.enum(APPLICATION_STATUSES).optional(),
  statusManualOverride: z.boolean().optional(),
  nextActionAt: optionalFuzzyDateInputSchema,
  nextActionNote: optionalTrimmed,
  notes: optionalTrimmed,
  verify: optionalTrimmed,
});

export const createEventSchema = z.object({
  applicationId: z.number().int().positive(),
  contactId: z.number().int().positive().nullable().optional(),
  date: fuzzyDateInputSchema,
  time: optionalTime,
  location: optionalTrimmed,
  kind: z.enum(EVENT_KINDS),
  note: optionalTrimmed,
});

export const updateEventSchema = createEventSchema
  .omit({ applicationId: true })
  .partial();

export const createDocumentSchema = z.object({
  applicationId: z.number().int().positive().nullable().optional(),
  kind: z.enum(DOCUMENT_KINDS),
  lang: z.enum(LANGUAGES).default("fr"),
  title: z.string().trim().min(1).max(200),
  slug: optionalTrimmed,
  contentJson: z.string().min(2),
  provenance: z.enum(PROVENANCE_VALUES).default("reconstructed"),
  provenanceSource: optionalTrimmed,
  provenanceNote: optionalTrimmed,
});

export const updateDocumentSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  lang: z.enum(LANGUAGES).optional(),
  contentJson: z.string().min(2).optional(),
  provenance: z.enum(PROVENANCE_VALUES).optional(),
  provenanceSource: optionalTrimmed,
  provenanceNote: optionalTrimmed,
});

export const markAsAppliedSchema = z.object({
  applicationId: z.number().int().positive(),
  sentDate: fuzzyDateInputSchema.optional(),
  channel: optionalTrimmed,
  documentIds: z.array(z.number().int().positive()).default([]),
  note: optionalTrimmed,
});

export const createActivitySchema = z.object({
  contactId: z.number().int().positive().nullable().optional(),
  date: fuzzyDateInputSchema,
  kind: z.enum(ACTIVITY_KINDS).default("other"),
  organisation: z.string().trim().min(1, "Organisation is required").max(200),
  title: z.string().trim().min(1, "Title is required").max(240),
  detail: optionalTrimmed,
  outcome: optionalTrimmed,
  verify: optionalTrimmed,
});

export const updateActivitySchema = createActivitySchema.partial();

export const createEvidenceSchema = z
  .object({
    applicationId: z.number().int().positive().nullable().optional(),
    activityId: z.number().int().positive().nullable().optional(),
    label: z.string().trim().min(1).max(200),
    originalFilename: z.string().trim().min(1).max(240),
    mimeType: z.string().trim().min(1).max(120),
  })
  .refine(
    (v) => Boolean(v.applicationId || v.activityId),
    "Evidence must belong to an application or an activity",
  );

/** Full JSON backup payload validation schema. */
export const hubBackupPayloadSchema = z.object({
  schemaVersion: z.literal(2),
  exportedAt: z.string().min(1),
  settings: z.object({
    ownerName: z.string(),
    ownerIntro: z.string(),
    ownerSince: z.string().nullable(),
    staleAfterDays: z.number().int().min(1).max(365),
    defaultLanguage: z.enum(LANGUAGES),
    backupMirrorDir: z.string().nullable().optional(),
    lastBackupAt: z.string().nullable().optional(),
    lastMirrorBackupAt: z.string().nullable().optional(),
    updatedAt: z.string(),
  }),
  companies: z.array(
    z.object({
      id: z.number().int().positive(),
      name: z.string(),
      normalizedName: z.string(),
      aliasesJson: z.string(),
      website: z.string().nullable(),
      notes: z.string().nullable(),
      createdAt: z.string(),
      updatedAt: z.string(),
      archivedAt: z.string().nullable(),
      deletedAt: z.string().nullable(),
    }),
  ),
  contacts: z.array(
    z.object({
      id: z.number().int().positive(),
      companyId: z.number().int().positive().nullable(),
      name: z.string(),
      role: z.string().nullable(),
      email: z.string().nullable(),
      phone: z.string().nullable(),
      notes: z.string().nullable(),
      createdAt: z.string(),
      updatedAt: z.string(),
      deletedAt: z.string().nullable(),
    }),
  ),
  applications: z.array(
    z.object({
      id: z.number().int().positive(),
      legacyId: z.number().int().nullable(),
      companyId: z.number().int().positive(),
      contactId: z.number().int().positive().nullable(),
      date: z.string(),
      datePrecision: z.enum(DATE_PRECISIONS),
      dateUncertain: z.boolean(),
      position: z.string(),
      location: z.string().nullable(),
      kind: z.enum(APPLICATION_KINDS),
      language: z.enum(LANGUAGES),
      channel: z.string().nullable(),
      offerUrl: z.string().nullable(),
      reference: z.string().nullable(),
      offerText: z.string().nullable(),
      offerSnapshotHtmlPath: z.string().nullable(),
      offerSnapshotHtmlSha256: z.string().nullable(),
      offerSnapshotPdfPath: z.string().nullable(),
      offerSnapshotPdfSha256: z.string().nullable(),
      status: z.enum(APPLICATION_STATUSES),
      statusManualOverride: z.boolean(),
      nextActionAt: z.string().nullable(),
      nextActionPrecision: z.enum(DATE_PRECISIONS).nullable(),
      nextActionUncertain: z.boolean(),
      nextActionNote: z.string().nullable(),
      notes: z.string().nullable(),
      verify: z.string().nullable(),
      createdAt: z.string(),
      updatedAt: z.string(),
      archivedAt: z.string().nullable(),
      deletedAt: z.string().nullable(),
    }),
  ),
  events: z.array(
    z.object({
      id: z.number().int().positive(),
      applicationId: z.number().int().positive(),
      contactId: z.number().int().positive().nullable(),
      date: z.string(),
      datePrecision: z.enum(DATE_PRECISIONS),
      dateUncertain: z.boolean(),
      time: z.string().nullable(),
      location: z.string().nullable(),
      kind: z.enum(EVENT_KINDS),
      note: z.string().nullable(),
      createdAt: z.string(),
      updatedAt: z.string(),
      deletedAt: z.string().nullable(),
    }),
  ),
  documents: z.array(
    z.object({
      id: z.number().int().positive(),
      applicationId: z.number().int().positive().nullable(),
      kind: z.enum(DOCUMENT_KINDS),
      version: z.number().int().positive(),
      lang: z.enum(LANGUAGES),
      title: z.string(),
      slug: z.string().nullable(),
      contentJson: z.string(),
      frozenProfileJson: z.string().nullable(),
      locked: z.boolean(),
      provenance: z.enum(PROVENANCE_VALUES),
      provenanceSource: z.string().nullable(),
      provenanceNote: z.string().nullable(),
      sentAt: z.string().nullable(),
      pdfRelPath: z.string().nullable(),
      pdfSha256: z.string().nullable(),
      pdfSizeBytes: z.number().int().nullable(),
      originalFileMtime: z.string().nullable(),
      createdAt: z.string(),
      updatedAt: z.string(),
      deletedAt: z.string().nullable(),
    }),
  ),
  sentAttachments: z.array(
    z.object({
      id: z.number().int().positive(),
      applicationId: z.number().int().positive(),
      documentId: z.number().int().positive().nullable(),
      label: z.string(),
      kind: z.enum(ATTACHMENT_KINDS),
      fileRelPath: z.string().nullable(),
      fileSha256: z.string().nullable(),
      sizeBytes: z.number().int().nullable(),
      originalFileMtime: z.string().nullable(),
      provenance: z.enum(PROVENANCE_VALUES),
      provenanceSource: z.string().nullable(),
      provenanceNote: z.string().nullable(),
      sentAt: z.string(),
      createdAt: z.string(),
    }),
  ),
  activities: z.array(
    z.object({
      id: z.number().int().positive(),
      legacyId: z.number().int().nullable(),
      contactId: z.number().int().positive().nullable(),
      date: z.string(),
      datePrecision: z.enum(DATE_PRECISIONS),
      dateUncertain: z.boolean(),
      kind: z.enum(ACTIVITY_KINDS),
      organisation: z.string(),
      title: z.string(),
      detail: z.string().nullable(),
      outcome: z.string().nullable(),
      verify: z.string().nullable(),
      convertedApplicationId: z.number().int().positive().nullable(),
      createdAt: z.string(),
      updatedAt: z.string(),
      archivedAt: z.string().nullable(),
      deletedAt: z.string().nullable(),
    }),
  ),
  evidence: z.array(
    z.object({
      id: z.number().int().positive(),
      applicationId: z.number().int().positive().nullable(),
      activityId: z.number().int().positive().nullable(),
      label: z.string(),
      originalFilename: z.string(),
      mimeType: z.string(),
      fileRelPath: z.string(),
      fileSha256: z.string(),
      sizeBytes: z.number().int(),
      createdAt: z.string(),
      deletedAt: z.string().nullable(),
    }),
  ),
});

export type HubBackupPayload = z.infer<typeof hubBackupPayloadSchema>;
