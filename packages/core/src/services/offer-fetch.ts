/**
 * Best-effort local job offer metadata extractor & untrusted HTML sanitizer.
 * - Parses `schema.org` `JobPosting` JSON-LD first, falling back to Open Graph
 *   (`og:title`, `og:site_name`, `og:description`) and `<title>`.
 * - SSRF-hardened: allows only `http:`/`https:`, validates hostnames + DNS-resolved
 *   IP addresses (blocking loopback, private RFC1918, link-local, CGNAT, ULA, and
 *   IPv4-mapped IPv6), validates every redirect hop manually, enforces strict timeout
 *   and streaming response size cap.
 * - Sanitizes untrusted HTML snapshots before storage: strips scripts, forms,
 *   iframes, objects, embeds, base/refresh tags, inline event handlers, dangerous
 *   URI schemes, and external resource URLs.
 */
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

export interface ExtractedOfferMetadata {
  title?: string;
  company?: string;
  location?: string;
  description?: string;
  sourceUrl: string;
  html: string;
}

const PRIVATE_HOSTNAME_PATTERNS = [
  /^localhost$/i,
  /\.localhost$/i,
  /\.local$/i,
  /\.internal$/i,
];

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split(".").map((n) => Number.parseInt(n, 10));
  if (
    parts.length !== 4 ||
    parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)
  ) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a >= 224) return true; // multicast + reserved
  return false;
}

export function isPrivateIpAddress(rawIp: string): boolean {
  const ip = rawIp
    .replace(/^\[|\]$/g, "")
    .split("%")[0]
    .toLowerCase();
  const family = isIP(ip);
  if (family === 4) return isPrivateIpv4(ip);
  if (family === 6) {
    if (ip === "::1" || ip === "::") return true;
    // IPv4-mapped IPv6 addresses: ::ffff:127.0.0.1 or ::ffff:7f00:1
    const v4MappedDotted = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (v4MappedDotted) return isPrivateIpv4(v4MappedDotted[1]);
    const v4MappedHex = ip.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (v4MappedHex) {
      const hi = Number.parseInt(v4MappedHex[1], 16);
      const lo = Number.parseInt(v4MappedHex[2], 16);
      const dotted = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
      return isPrivateIpv4(dotted);
    }
    // Unique local (fc00::/7), link-local (fe80::/10), multicast (ff00::/8)
    if (/^(fc|fd|fe[89ab]|ff)/i.test(ip)) return true;
    return false;
  }
  return true;
}

export function isSafePublicOfferUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
    if (!host) return false;
    if (PRIVATE_HOSTNAME_PATTERNS.some((re) => re.test(host))) return false;
    if (isIP(host)) return !isPrivateIpAddress(host);
    // Reject decimal/octal/hex integer IP obfuscations (e.g. http://2130706433)
    if (/^(0x[0-9a-f]+|\d+)$/i.test(host)) return false;
    return true;
  } catch {
    return false;
  }
}

async function verifyResolvedHostIsPublic(rawUrl: string): Promise<boolean> {
  if (!isSafePublicOfferUrl(rawUrl)) return false;
  const host = new URL(rawUrl).hostname.replace(/^\[|\]$/g, "");
  if (isIP(host)) return !isPrivateIpAddress(host);
  try {
    const records = await lookup(host, { all: true });
    if (records.length === 0) return false;
    return records.every((rec) => !isPrivateIpAddress(rec.address));
  } catch {
    return false;
  }
}

/**
 * Strip active content, forms, event handlers, dangerous URI schemes, and
 * external resource fetches from untrusted HTML before saving or rendering
 * inside a `<iframe sandbox>`.
 */
export function sanitizeUntrustedHtml(rawHtml: string): string {
  let out = rawHtml.replaceAll("\0", "");

  // 1. Remove dangerous paired elements and their entire contents.
  const dropWithBody = [
    "script",
    "noscript",
    "iframe",
    "object",
    "embed",
    "applet",
    "form",
    "template",
    "svg",
    "math",
  ];
  for (const tag of dropWithBody) {
    out = out.replace(
      new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}\\s*>`, "gi"),
      "",
    );
    out = out.replace(new RegExp(`<\\/?${tag}\\b[^>]*>`, "gi"), "");
  }

  // 2. Remove dangerous standalone elements (external links, base, meta refresh, form controls).
  out = out.replace(/<base\b[^>]*>/gi, "");
  out = out.replace(/<link\b[^>]*>/gi, "");
  out = out.replace(
    /<meta\b[^>]*http-equiv\s*=\s*["']?refresh["']?[^>]*>/gi,
    "",
  );
  out = out.replace(
    /<\/?(?:input|button|select|textarea|fieldset)\b[^>]*>/gi,
    "",
  );

  // 3. Remove all inline event handlers (onclick, onerror, onload, ...).
  out = out.replace(/\s+on[a-z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");

  // 4. Neutralize javascript:, vbscript:, and non-image data: URLs.
  out = out.replace(
    /\s+(href|action|formaction|xlink:href|srcdoc)\s*=\s*(?:"\s*(?:javascript|vbscript|data):[^"]*"|'\s*(?:javascript|vbscript|data):[^']*'|(?:\s*(?:javascript|vbscript|data):[^\s>]+))/gi,
    "",
  );
  // Strip srcdoc completely.
  out = out.replace(/\s+srcdoc\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");

  // 5. Strip external image/media src & srcset attributes (allow only safe data:image/*).
  out = out.replace(/\s+srcset\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
  out = out.replace(
    /\s+src\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi,
    (match, d1, d2, d3) => {
      const val = String(d1 ?? d2 ?? d3 ?? "").trim();
      if (
        /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[a-z0-9+/=\s]+$/i.test(
          val,
        )
      ) {
        return match;
      }
      return "";
    },
  );

  // 6. Strip external url(...) and @import inside inline styles / <style> blocks.
  out = out.replace(/@import\b[^;]*;?/gi, "");
  out = out.replace(
    /url\s*\(\s*["']?\s*(?:https?:|\/\/|javascript:|vbscript:)[^)]*\)/gi,
    "none",
  );

  return out;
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

/** Pure HTML parser (unit-testable without network access). Returns sanitized snapshot HTML. */
export function parseOfferHtml(
  html: string,
  sourceUrl: string,
): ExtractedOfferMetadata {
  let title: string | undefined;
  let company: string | undefined;
  let location: string | undefined;
  let description: string | undefined;

  // 1. Prefer schema.org JobPosting JSON-LD (parsed before script stripping).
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
    html: sanitizeUntrustedHtml(html),
  };
}

async function readResponseWithCap(
  response: Response,
  maxBytes: number,
): Promise<Buffer | null> {
  const declared = Number.parseInt(
    response.headers.get("content-length") ?? "",
    10,
  );
  if (Number.isFinite(declared) && declared > maxBytes) {
    return null;
  }
  if (!response.body) {
    const buf = Buffer.from(await response.arrayBuffer());
    return buf.length > maxBytes ? null : buf;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c)));
}

/**
 * Fetch a job offer URL locally with SSRF DNS + redirect validation, strict
 * timeout, and streaming response size cap. Silently returns `null` when
 * blocked, private, oversized, offline, or non-HTML.
 */
export async function fetchOfferMetadata(
  rawUrl: string,
  options?: {
    timeoutMs?: number;
    maxBytes?: number;
    maxRedirects?: number;
    fetchImpl?: typeof fetch;
    verifyHost?: (url: string) => Promise<boolean>;
  },
): Promise<ExtractedOfferMetadata | null> {
  const timeoutMs = options?.timeoutMs ?? 5000;
  const maxBytes = options?.maxBytes ?? 2 * 1024 * 1024;
  const maxRedirects = options?.maxRedirects ?? 5;
  const fetchFn = options?.fetchImpl ?? fetch;
  const checkHost = options?.verifyHost ?? verifyResolvedHostIsPublic;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let currentUrl = rawUrl;
    for (let hop = 0; hop <= maxRedirects; hop++) {
      if (!(await checkHost(currentUrl))) return null;

      const response = await fetchFn(currentUrl, {
        signal: controller.signal,
        redirect: "manual",
        headers: {
          "user-agent":
            "Mozilla/5.0 (compatible; PortfolioHubLocalFetcher/1.0; +http://127.0.0.1)",
          accept: "text/html,application/xhtml+xml",
        },
      });

      if (
        response.status >= 300 &&
        response.status < 400 &&
        response.headers.get("location")
      ) {
        const nextLocation = response.headers.get("location") ?? "";
        currentUrl = new URL(nextLocation, currentUrl).toString();
        continue;
      }

      if (!response.ok) return null;
      const contentType = response.headers.get("content-type") ?? "";
      if (!contentType.includes("html") && !contentType.includes("xml")) {
        return null;
      }
      const buf = await readResponseWithCap(response, maxBytes);
      if (!buf) return null;
      return parseOfferHtml(buf.toString("utf8"), currentUrl);
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
