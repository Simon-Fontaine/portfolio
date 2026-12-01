/**
 * Dependency-free email evidence parser & application matcher for `.eml` (RFC 5322 MIME)
 * and `.msg` (Outlook OLE2/CFBF) files.
 *
 * Extracts:
 * - Date (ISO YYYY-MM-DD in Europe/Brussels), From, To, Subject, plain text body
 * - Candidate binary attachments (classified as `cv`, `letter`, `internship_eval`, `other`)
 * - Ranked matching applications based on sender/recipient domains, company names, and subject
 */
import { isNull } from "drizzle-orm";
import { todayBrussels } from "../dates";
import type { HubContext } from "../db/client";
import {
  type AttachmentKind,
  applications,
  companies,
  contacts,
} from "../db/schema";
import { getMaxUploadBytes, sanitizeFilename, sha256Buffer } from "../files";
import { normalizeCompanyName, stripDiacritics } from "../normalize";
import { sanitizeUntrustedHtml } from "./offer-fetch";

export interface EmailAttachmentCandidate {
  filename: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  suggestedKind: AttachmentKind;
  data: Buffer;
}

export interface ParsedEmailFile {
  format: "eml" | "msg";
  dateIso: string | null;
  rawDate: string | null;
  from: string | null;
  to: string[];
  subject: string | null;
  textBody: string;
  sanitizedHtmlBody: string | null;
  attachments: EmailAttachmentCandidate[];
}

export interface EmailApplicationSuggestion {
  applicationId: number;
  companyName: string;
  position: string;
  date: string;
  score: number;
  reasons: string[];
}

export function classifyDocumentFilename(filename: string): AttachmentKind {
  const base = stripDiacritics(filename.replace(/\.[^.]+$/, ""));
  // Split camelCase, acronym boundaries, digit transitions, and punctuation into tokens
  // so legacy or alternative names like `Simon_Fontaine_CL_MeTech.pdf`, `CoverLetter.pdf`,
  // `CurriculumVitae2026.pdf`, or `Simon_Fontaine_Evaluation_Stage_3D-Side.pdf` all match.
  const tokenized = base
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .replace(/([a-zA-Z])(\d)/g, "$1 $2")
    .replace(/(\d)([a-zA-Z])/g, "$1 $2")
    .toLowerCase();
  const tokens = tokenized.split(/[^a-z0-9]+/).filter(Boolean);
  const hasToken = (set: Set<string>) => tokens.some((t) => set.has(t));

  const evalTokens = new Set([
    "eval",
    "evaluation",
    "evaluations",
    "appreciation",
    "bilan",
    "feedback",
  ]);
  const letterTokens = new Set([
    "lm",
    "cl",
    "lettre",
    "letter",
    "motivation",
    "motiv",
    "cover",
    "coverletter",
    "candidature",
  ]);
  const cvTokens = new Set(["cv", "resume", "curriculum", "vitae"]);

  if (hasToken(evalTokens)) return "internship_eval";
  if (
    tokens.includes("stage") &&
    !hasToken(cvTokens) &&
    !hasToken(letterTokens)
  ) {
    return "internship_eval";
  }
  if (hasToken(letterTokens)) return "letter";
  if (hasToken(cvTokens)) return "cv";
  return "other";
}

function decodeQuotedPrintable(input: string): Buffer {
  const unfolded = input.replace(/=\r?\n/g, "");
  const bytes: number[] = [];
  for (let i = 0; i < unfolded.length; i++) {
    if (
      unfolded[i] === "=" &&
      /^[0-9a-fA-F]{2}$/.test(unfolded.slice(i + 1, i + 3))
    ) {
      bytes.push(Number.parseInt(unfolded.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      bytes.push(unfolded.charCodeAt(i) & 0xff);
    }
  }
  return Buffer.from(bytes);
}

/** Decode RFC 2047 encoded words (`=?UTF-8?B?...?=` and `=?UTF-8?Q?...?=`). */
function decodeMimeHeader(raw: string): string {
  return raw
    .replace(/\r?\n[ \t]+/g, " ")
    .replace(
      /=\?([^?]+)\?([BQ])\?([^?]*)\?=/gi,
      (_m, _charset, enc, payload) => {
        if (enc.toUpperCase() === "B") {
          return Buffer.from(payload, "base64").toString("utf8");
        }
        return decodeQuotedPrintable(payload.replace(/_/g, " ")).toString(
          "utf8",
        );
      },
    )
    .trim();
}

function parseHeaders(headerBlock: string): Map<string, string> {
  const map = new Map<string, string>();
  const lines = headerBlock.replace(/\r\n/g, "\n").split("\n");
  let currentKey = "";
  let currentVal = "";
  const flush = () => {
    if (currentKey) {
      const k = currentKey.toLowerCase();
      const prev = map.get(k);
      map.set(
        k,
        prev
          ? `${prev}, ${decodeMimeHeader(currentVal)}`
          : decodeMimeHeader(currentVal),
      );
    }
  };
  for (const line of lines) {
    if (/^[ \t]/.test(line)) {
      currentVal += ` ${line.trim()}`;
    } else {
      flush();
      const idx = line.indexOf(":");
      if (idx > 0) {
        currentKey = line.slice(0, idx).trim();
        currentVal = line.slice(idx + 1).trim();
      } else {
        currentKey = "";
        currentVal = "";
      }
    }
  }
  flush();
  return map;
}

function extractParam(headerValue: string, param: string): string | null {
  const re = new RegExp(`${param}\\s*=\\s*(?:"([^"]+)"|([^;\\s]+))`, "i");
  const m = headerValue.match(re);
  const val = m?.[1] ?? m?.[2] ?? null;
  return val ? decodeMimeHeader(val) : null;
}

function parseMimePart(
  rawPart: string,
  textParts: string[],
  htmlParts: string[],
  attachments: EmailAttachmentCandidate[],
): void {
  const normalized = rawPart.replace(/\r\n/g, "\n");
  const sep = normalized.indexOf("\n\n");
  if (sep < 0) return;

  const headers = parseHeaders(normalized.slice(0, sep));
  const body = normalized.slice(sep + 2);
  const contentType = headers.get("content-type") ?? "text/plain";
  const disposition = headers.get("content-disposition") ?? "";
  const encoding = (
    headers.get("content-transfer-encoding") ?? "7bit"
  ).toLowerCase();

  const boundary = extractParam(contentType, "boundary");
  if (/^multipart\//i.test(contentType) && boundary) {
    const delimiter = `--${boundary}`;
    const chunks = body.split(delimiter).slice(1);
    for (const chunk of chunks) {
      if (chunk.startsWith("--")) break;
      parseMimePart(
        chunk.replace(/^\n/, ""),
        textParts,
        htmlParts,
        attachments,
      );
    }
    return;
  }

  const decodeBody = (): Buffer => {
    if (encoding.includes("base64")) {
      return Buffer.from(body.replace(/\s+/g, ""), "base64");
    }
    if (encoding.includes("quoted-printable")) {
      return decodeQuotedPrintable(body);
    }
    return Buffer.from(body, "utf8");
  };

  const rawFilename =
    extractParam(disposition, "filename") ?? extractParam(contentType, "name");
  const mimeType = contentType.split(";")[0].trim().toLowerCase();
  const isAttachment =
    /attachment/i.test(disposition) ||
    Boolean(rawFilename && !mimeType.startsWith("text/plain"));

  if (isAttachment && rawFilename) {
    const data = decodeBody();
    if (data.length > getMaxUploadBytes()) {
      throw new Error(
        `Email attachment "${sanitizeFilename(rawFilename)}" exceeds maximum allowed size.`,
      );
    }
    const safeName = sanitizeFilename(rawFilename);
    attachments.push({
      filename: safeName,
      mimeType: mimeType || "application/octet-stream",
      sizeBytes: data.length,
      sha256: sha256Buffer(data),
      suggestedKind: classifyDocumentFilename(safeName),
      data,
    });
    return;
  }

  if (mimeType === "text/plain") {
    textParts.push(decodeBody().toString("utf8").trim());
  } else if (mimeType === "text/html") {
    const rawHtml = decodeBody().toString("utf8");
    htmlParts.push(sanitizeUntrustedHtml(rawHtml));
    if (textParts.length === 0) {
      const stripped = rawHtml
        .replace(/<style[\s\S]*?<\/style>/gi, " ")
        .replace(/<script[\s\S]*?<\/script>/gi, " ")
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      if (stripped) textParts.push(stripped);
    }
  }
}

/** Parse a standard RFC 5322 `.eml` email buffer. */
export function parseEmlBuffer(buffer: Buffer): ParsedEmailFile {
  const raw = buffer.toString("utf8").replace(/\r\n/g, "\n");
  const sep = raw.indexOf("\n\n");
  const headerBlock = sep >= 0 ? raw.slice(0, sep) : raw;
  const headers = parseHeaders(headerBlock);

  const rawDate = headers.get("date") ?? null;
  let dateIso: string | null = null;
  if (rawDate) {
    const parsed = Date.parse(rawDate);
    if (!Number.isNaN(parsed)) {
      dateIso = todayBrussels(new Date(parsed));
    }
  }

  const from = headers.get("from") ?? null;
  const toRaw = headers.get("to") ?? "";
  const to = toRaw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const subject = headers.get("subject") ?? null;

  const textParts: string[] = [];
  const htmlParts: string[] = [];
  const attachments: EmailAttachmentCandidate[] = [];
  parseMimePart(raw, textParts, htmlParts, attachments);

  return {
    format: "eml",
    dateIso,
    rawDate,
    from,
    to,
    subject,
    textBody: textParts.join("\n\n").trim(),
    sanitizedHtmlBody: htmlParts.length > 0 ? htmlParts.join("\n") : null,
    attachments,
  };
}

/**
 * Best-effort parser for Outlook `.msg` (OLE2/CFBF) files:
 * extracts embedded PDF payloads (`%PDF-...%%EOF`) and readable metadata headers
 * when present in UTF-16LE / ASCII streams.
 */
export function parseMsgBuffer(buffer: Buffer): ParsedEmailFile {
  const latin = buffer.toString("latin1");
  const utf16 = buffer.toString("utf16le").replaceAll("\0", "");

  const findHeader = (name: string): string | null => {
    const re = new RegExp(`^${name}:\\s*(.+)$`, "im");
    return latin.match(re)?.[1]?.trim() ?? utf16.match(re)?.[1]?.trim() ?? null;
  };

  const from = findHeader("From");
  const toRaw = findHeader("To") ?? "";
  const subject = findHeader("Subject");
  const rawDate = findHeader("Date");
  let dateIso: string | null = null;
  if (rawDate) {
    const parsed = Date.parse(rawDate);
    if (!Number.isNaN(parsed)) dateIso = todayBrussels(new Date(parsed));
  }

  // Extract any embedded PDF streams found inside the OLE2 container.
  const attachments: EmailAttachmentCandidate[] = [];
  const pdfStartMarker = Buffer.from("%PDF-");
  const pdfEndMarker = Buffer.from("%%EOF");
  let offset = 0;
  let pdfIndex = 1;
  while (offset < buffer.length) {
    const start = buffer.indexOf(pdfStartMarker, offset);
    if (start < 0) break;
    const end = buffer.indexOf(pdfEndMarker, start);
    if (end < 0) break;
    const slice = buffer.subarray(start, end + pdfEndMarker.length);
    const filename = `outlook-attachment-${pdfIndex++}.pdf`;
    attachments.push({
      filename,
      mimeType: "application/pdf",
      sizeBytes: slice.length,
      sha256: sha256Buffer(slice),
      suggestedKind: "other",
      data: Buffer.from(slice),
    });
    offset = end + pdfEndMarker.length;
  }

  return {
    format: "msg",
    dateIso,
    rawDate,
    from,
    to: toRaw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    subject,
    textBody: "",
    sanitizedHtmlBody: null,
    attachments,
  };
}

export function parseEmailFile(
  filename: string,
  buffer: Buffer,
): ParsedEmailFile {
  if (filename.toLowerCase().endsWith(".msg")) {
    return parseMsgBuffer(buffer);
  }
  return parseEmlBuffer(buffer);
}

const GENERIC_DOMAINS = new Set([
  "gmail.com",
  "outlook.com",
  "live.com",
  "hotmail.com",
  "yahoo.com",
  "icloud.com",
  "proton.me",
  "protonmail.com",
  "indeed.com",
  "indeedemail.com",
  "myworkday.com",
]);

function extractEmailDomains(texts: (string | null | undefined)[]): string[] {
  const domains = new Set<string>();
  for (const t of texts) {
    if (!t) continue;
    for (const m of t.matchAll(/@([a-z0-9.-]+\.[a-z]{2,})/gi)) {
      const domain = m[1].toLowerCase();
      if (!GENERIC_DOMAINS.has(domain)) domains.add(domain);
    }
  }
  return [...domains];
}

/**
 * Rank matching applications for an imported email (used by the Global Inbox
 * drag-and-drop area to suggest which application an `.eml`/`.msg` belongs to).
 */
export function suggestApplicationsForEmail(
  ctx: HubContext,
  email: ParsedEmailFile,
  limit = 5,
): EmailApplicationSuggestion[] {
  const allCompanies = new Map(
    ctx.db
      .select()
      .from(companies)
      .where(isNull(companies.deletedAt))
      .all()
      .map((c) => [c.id, c]),
  );
  const allContacts = new Map(
    ctx.db
      .select()
      .from(contacts)
      .where(isNull(contacts.deletedAt))
      .all()
      .map((c) => [c.id, c]),
  );
  const allApps = ctx.db
    .select()
    .from(applications)
    .where(isNull(applications.deletedAt))
    .all();

  const haystack = stripDiacritics(
    [
      email.from ?? "",
      ...email.to,
      email.subject ?? "",
      email.textBody.slice(0, 2000),
    ]
      .join(" ")
      .toLowerCase(),
  );
  const domains = extractEmailDomains([email.from, ...email.to]);

  const scored: EmailApplicationSuggestion[] = [];
  for (const app of allApps) {
    const company = allCompanies.get(app.companyId);
    if (!company) continue;
    const contact = app.contactId ? allContacts.get(app.contactId) : undefined;

    let score = 0;
    const reasons: string[] = [];

    // 1. Domain match against company normalized name or website
    const companyTokens = company.normalizedName
      .split(/\s+/)
      .filter((t) => t.length >= 2);
    for (const domain of domains) {
      const rootDomain = domain.split(".")[0];
      if (
        company.normalizedName.replace(/\s+/g, "").includes(rootDomain) ||
        companyTokens.includes(rootDomain) ||
        company.website?.toLowerCase().includes(domain) ||
        app.channel?.toLowerCase().includes(domain)
      ) {
        score += 50;
        reasons.push(`domain @${domain}`);
        break;
      }
    }

    // 2. Company name mentioned in From / To / Subject / Body
    const normCo = company.normalizedName;
    if (
      normCo.length >= 2 &&
      new RegExp(`\\b${normCo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(
        haystack,
      )
    ) {
      score += 35;
      reasons.push(`company "${company.name}"`);
    }

    // 3. Contact email or name match
    if (contact?.email && haystack.includes(contact.email.toLowerCase())) {
      score += 45;
      reasons.push(`contact ${contact.email}`);
    } else if (
      contact?.name &&
      haystack.includes(stripDiacritics(contact.name).toLowerCase())
    ) {
      score += 25;
      reasons.push(`contact ${contact.name}`);
    }

    // 4. Position keywords in subject
    const subjectClean = stripDiacritics((email.subject ?? "").toLowerCase());
    const posTokens = stripDiacritics(app.position.toLowerCase())
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 4);
    const matchedPos = posTokens.filter((t) => subjectClean.includes(t));
    if (matchedPos.length > 0) {
      score += Math.min(25, matchedPos.length * 10);
      reasons.push(`position (${matchedPos.slice(0, 3).join(", ")})`);
    }

    // 5. Attachment filename mentions company
    for (const att of email.attachments) {
      const attClean = normalizeCompanyName(att.filename);
      if (normCo.length >= 2 && attClean.includes(normCo)) {
        score += 20;
        reasons.push(`attachment ${att.filename}`);
        break;
      }
    }

    if (score > 0) {
      scored.push({
        applicationId: app.id,
        companyName: company.name,
        position: app.position,
        date: app.date,
        score,
        reasons,
      });
    }
  }

  return scored.sort((a, b) => b.score - a.score).slice(0, limit);
}
