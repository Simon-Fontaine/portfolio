/**
 * Best-effort local job offer metadata extractor.
 * Parses `schema.org` `JobPosting` JSON-LD first, falling back to Open Graph
 * (`og:title`, `og:site_name`, `og:description`) and `<title>`.
 * Never fails loudly when sites block scraping or offline: returns `null`.
 */

export interface ExtractedOfferMetadata {
  title?: string;
  company?: string;
  location?: string;
  description?: string;
  sourceUrl: string;
  html: string;
}

const PRIVATE_HOSTS = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^169\.254\./,
  /^0\.0\.0\.0$/,
  /^::1$/,
  /^\[::1\]$/,
  /\.local$/i,
];

export function isSafePublicOfferUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    return !PRIVATE_HOSTS.some((re) => re.test(parsed.hostname));
  } catch {
    return false;
  }
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stripHtmlTags(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, " "));
}

function extractMetaContent(html: string, key: string): string | undefined {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const patterns = [
    new RegExp(
      `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["']`,
      "i",
    ),
    new RegExp(
      `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["']`,
      "i",
    ),
  ];
  for (const pattern of patterns) {
    const m = html.match(pattern);
    if (m?.[1]) return decodeHtmlEntities(m[1]);
  }
  return undefined;
}

function findJobPosting(node: unknown): Record<string, unknown> | null {
  if (!node || typeof node !== "object") return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findJobPosting(item);
      if (found) return found;
    }
    return null;
  }
  const obj = node as Record<string, unknown>;
  const type = obj["@type"];
  if (
    type === "JobPosting" ||
    (Array.isArray(type) && type.includes("JobPosting"))
  ) {
    return obj;
  }
  if (obj["@graph"]) return findJobPosting(obj["@graph"]);
  return null;
}

function extractLocationFromJsonLd(raw: unknown): string | undefined {
  const loc = Array.isArray(raw) ? raw[0] : raw;
  if (!loc || typeof loc !== "object") return undefined;
  const address = (loc as Record<string, unknown>).address;
  if (typeof address === "string") return address.trim() || undefined;
  if (address && typeof address === "object") {
    const a = address as Record<string, unknown>;
    const parts = [a.addressLocality, a.addressRegion, a.addressCountry]
      .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
      .map((v) => v.trim());
    if (parts.length) return parts.join(", ");
  }
  return undefined;
}

/** Pure HTML parser (unit-testable without network access). */
export function parseOfferHtml(
  html: string,
  sourceUrl: string,
): ExtractedOfferMetadata {
  let title: string | undefined;
  let company: string | undefined;
  let location: string | undefined;
  let description: string | undefined;

  // 1. Prefer schema.org JobPosting JSON-LD.
  const ldMatches = html.matchAll(
    /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
  );
  for (const match of ldMatches) {
    try {
      const parsed = JSON.parse(match[1]);
      const job = findJobPosting(parsed);
      if (job) {
        if (typeof job.title === "string")
          title = decodeHtmlEntities(job.title);
        const org = job.hiringOrganization;
        if (typeof org === "string") company = decodeHtmlEntities(org);
        else if (org && typeof org === "object") {
          const name = (org as Record<string, unknown>).name;
          if (typeof name === "string") company = decodeHtmlEntities(name);
        }
        location = extractLocationFromJsonLd(job.jobLocation);
        if (typeof job.description === "string") {
          description = stripHtmlTags(job.description).slice(0, 6000);
        }
        break;
      }
    } catch {
      // Ignore malformed JSON-LD blocks.
    }
  }

  // 2. Fallback to Open Graph & standard HTML tags.
  title ??= extractMetaContent(html, "og:title");
  if (!title) {
    const t = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    if (t?.[1]) title = decodeHtmlEntities(t[1]);
  }
  company ??= extractMetaContent(html, "og:site_name");
  description ??=
    extractMetaContent(html, "og:description") ??
    extractMetaContent(html, "description");

  return {
    title,
    company,
    location,
    description,
    sourceUrl,
    html,
  };
}

/**
 * Fetch a job offer URL locally with strict timeout & size cap.
 * Silently returns `null` if blocked, offline, or non-HTML.
 */
export async function fetchOfferMetadata(
  rawUrl: string,
  options?: { timeoutMs?: number; maxBytes?: number },
): Promise<ExtractedOfferMetadata | null> {
  if (!isSafePublicOfferUrl(rawUrl)) return null;
  const timeoutMs = options?.timeoutMs ?? 5000;
  const maxBytes = options?.maxBytes ?? 2 * 1024 * 1024;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(rawUrl, {
      signal: controller.signal,
      redirect: "follow",
      headers: {
        "user-agent":
          "Mozilla/5.0 (compatible; PortfolioHubLocalFetcher/1.0; +http://127.0.0.1)",
        accept: "text/html,application/xhtml+xml",
      },
    });
    if (!response.ok) return null;
    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.includes("html") && !contentType.includes("xml")) {
      return null;
    }
    const buf = Buffer.from(await response.arrayBuffer());
    if (buf.length > maxBytes) {
      return parseOfferHtml(buf.subarray(0, maxBytes).toString("utf8"), rawUrl);
    }
    return parseOfferHtml(buf.toString("utf8"), rawUrl);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
