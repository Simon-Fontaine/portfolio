/**
 * Tailoring a CV or a letter with any AI chat, without a connection or a key.
 * Carnet copies one block (instructions, the offer, the document as JSON and
 * the answer format); the AI answers with JSON; Carnet reads the answer,
 * lists the changes, and applies the accepted ones to a new version.
 *
 * ── The format, version 1 ─────────────────────────────────────────────────
 *
 * CV: the order of every array is the order on the CV.
 *   { "version": 1, "type": "cv", "lang": "fr" | "en",
 *     "headline": "…",
 *     "sections": [
 *       { "id": "summary", "included": false, "text": "…" },
 *       { "id": "experience" | "projects" | "education", "included": true,
 *         "entries": [
 *           { "id": "3d-side", "included": true, "about": "… (read-only)",
 *             "summary": "…", "tech": "TypeScript, Vue.js",
 *             "bullets": [ { "id": "tests", "included": true, "text": "…" } ] } ] },
 *       { "id": "skills", "included": true,
 *         "entries": [ { "id": "development", "included": true,
 *                        "about": "Développement (read-only)", "items": "TypeScript, …" } ] } ] }
 *
 * Letter:
 *   { "version": 1, "type": "letter", "lang": "fr" | "en",
 *     "subject": "…", "greeting": "…", "paragraphs": ["…", "…"], "closing": "…" }
 *
 * What is missing from an answer stays as it was. Ids never change; an id
 * Carnet does not know is shown as new (and absent from the profile).
 * To change the format later: write version 2, and keep reading version 1
 * in `upgrade` below, so old answers still import.
 */
import type { Profile } from "@/content/types";
import { formatPeriod } from "@/lib/format";
import {
  availableIds,
  bulletKey,
  cvEdit,
  includedBullets,
  includedEntries,
  isLocal,
  normalizeSections,
  tr,
} from "./cv";
import { newId } from "./ids";
import { docLabels, sectionNames } from "./labels";
import type { Application, CvDoc, Lang, LetterDoc, SectionKind } from "./types";

export const AI_FORMAT_VERSION = 1;

export interface AiBullet {
  id: string;
  included: boolean;
  text: string;
}
export interface AiEntry {
  id: string;
  included: boolean;
  about: string;
  summary?: string;
  tech?: string;
  items?: string;
  bullets?: AiBullet[];
}
export interface AiSection {
  id: SectionKind;
  included: boolean;
  text?: string;
  entries?: AiEntry[];
}
export interface AiCv {
  version: number;
  type: "cv";
  lang: Lang;
  headline: string;
  sections: AiSection[];
}
export interface AiLetter {
  version: number;
  type: "letter";
  lang: Lang;
  subject: string;
  greeting: string;
  paragraphs: string[];
  closing: string;
}

// ── The document as JSON ─────────────────────────────────────────────────────

export function cvForAi(doc: CvDoc, profile: Profile, lang: Lang): AiCv {
  const own = (key: string, base: string) => doc.text[key]?.[lang] ?? base;
  const labels = docLabels[lang];
  const period = (p?: Parameters<typeof formatPeriod>[0]) =>
    p ? formatPeriod(p, lang, labels.present) : "";
  const sections = normalizeSections(doc.sections).map((section): AiSection => {
    const kind = section.kind;
    if (kind === "summary")
      return {
        id: kind,
        included: section.on,
        text: own("summary", tr(profile.summary, lang)),
      };
    const chosen = includedEntries(section, profile);
    const ids = [
      ...chosen.map((e) => e.id),
      ...availableIds(kind, profile).filter(
        (id) => !chosen.some((e) => e.id === id),
      ),
    ];
    const entries = ids.map((id): AiEntry => {
      const cvEntry = chosen.find((e) => e.id === id) ?? { id };
      const included = chosen.some((e) => e.id === id);
      const hidden = new Set(cvEntry.hide ?? []);
      const key = (field: string) => `${kind}:${id}:${field}`;
      if (kind === "skills") {
        if (id === "languages")
          return {
            id,
            included,
            about: labels.languages,
            items: own(
              key("items"),
              profile.languages
                .map((l) => `${tr(l.name, lang)} – ${tr(l.level, lang)}`)
                .join(labels.listSeparator),
            ),
          };
        const group = profile.skills.find((s) => s.id === id);
        return {
          id,
          included,
          about: tr(group?.name, lang),
          items: own(
            key("items"),
            (group?.items ?? []).map((i) => tr(i, lang)).join(", "),
          ),
        };
      }
      const source =
        kind === "experience"
          ? profile.experience.find((e) => e.id === id)
          : kind === "projects"
            ? profile.projects.find((e) => e.id === id)
            : profile.education.find((e) => e.id === id);
      let about = "";
      let tech: string | undefined;
      let summary: string | undefined;
      if (kind === "experience") {
        const e = source as Profile["experience"][number];
        about = `${tr(e.role, lang)} – ${tr(e.organization, lang)}, ${period(e.period)}`;
        if (e.tech?.length && !hidden.has("tech"))
          tech = own(key("tech"), e.tech.join(", "));
        if (e.summary && !hidden.has("summary"))
          summary = own(key("summary"), tr(e.summary, lang));
      } else if (kind === "projects") {
        const p = source as Profile["projects"][number];
        about = `${tr(p.name, lang)} – ${tr(p.context, lang)}${p.period ? `, ${period(p.period)}` : ""}`;
        if (!hidden.has("tech")) tech = own(key("tech"), p.tech.join(", "));
        if (!hidden.has("summary"))
          summary = own(key("summary"), tr(p.summary, lang));
      } else {
        const e = source as Profile["education"][number];
        about = `${tr(e.degree, lang)} – ${e.school}, ${period(e.period)}`;
        if (e.summary && !hidden.has("summary"))
          summary = own(key("summary"), tr(e.summary, lang));
      }
      const highlights =
        source && "highlights" in source ? (source.highlights ?? []) : [];
      const chosenBullets = included
        ? includedBullets(doc, kind, cvEntry, profile)
        : highlights.map((h) => h.id);
      const bulletIds = [
        ...chosenBullets,
        ...highlights
          .map((h) => h.id)
          .filter((b) => !chosenBullets.includes(b)),
      ];
      const bullets = bulletIds.map((b) => ({
        id: b,
        included: included && chosenBullets.includes(b),
        text: own(
          bulletKey(kind, id, b),
          tr(highlights.find((h) => h.id === b)?.text, lang),
        ),
      }));
      return {
        id,
        included,
        about,
        ...(summary !== undefined ? { summary } : {}),
        ...(tech !== undefined ? { tech } : {}),
        ...(bullets.length ? { bullets } : {}),
      };
    });
    return { id: kind, included: section.on, entries };
  });
  return {
    version: AI_FORMAT_VERSION,
    type: "cv",
    lang,
    headline: own("headline", tr(profile.headline, lang)),
    sections,
  };
}

export function letterForAi(doc: LetterDoc): AiLetter {
  return {
    version: AI_FORMAT_VERSION,
    type: "letter",
    lang: doc.lang,
    subject: doc.subject,
    greeting: doc.greeting,
    paragraphs: doc.paragraphs.map((p) => p.text).filter((t) => t.trim()),
    closing: doc.closing,
  };
}

// ── The block to paste into the AI chat ──────────────────────────────────────

function offerLines(application: Application | null, lang: Lang) {
  if (!application)
    return lang === "fr" ? "(aucune offre liée)" : "(no linked offer)";
  const fr = lang === "fr";
  return [
    `- ${fr ? "Organisation" : "Organisation"} : ${application.company}`,
    `- ${fr ? "Poste" : "Position"} : ${application.position || "—"}`,
    `- Description : ${application.description || "—"}`,
  ].join("\n");
}

function profileDigest(profile: Profile, lang: Lang) {
  const lines = [
    tr(profile.headline, lang),
    tr(profile.summary, lang),
    ...profile.experience.map(
      (e) =>
        `- ${tr(e.role, lang)}, ${tr(e.organization, lang)} : ${[tr(e.summary, lang), ...(e.highlights ?? []).map((h) => tr(h.text, lang))].filter(Boolean).join(" ")}`,
    ),
    ...profile.projects.map(
      (p) =>
        `- ${tr(p.name, lang)} (${tr(p.context, lang)}) : ${tr(p.summary, lang)} ${(p.highlights ?? []).map((h) => tr(h.text, lang)).join(" ")} [${p.tech.join(", ")}]`,
    ),
    ...profile.education.map(
      (e) =>
        `- ${tr(e.degree, lang)}, ${e.school}${e.summary ? ` : ${tr(e.summary, lang)}` : ""}`,
    ),
    `- ${profile.skills.map((s) => `${tr(s.name, lang)} : ${s.items.map((i) => tr(i, lang)).join(", ")}`).join(" ; ")}`,
    `- ${profile.languages.map((l) => `${tr(l.name, lang)} : ${tr(l.level, lang)}`).join(" ; ")}`,
  ];
  return lines.join("\n");
}

const cvExample = (lang: Lang) =>
  JSON.stringify(
    {
      version: 1,
      type: "cv",
      lang,
      headline:
        lang === "fr"
          ? "Développeur junior | Java et applications web"
          : "Junior Developer | Java and Web Applications",
      sections: [
        {
          id: "experience",
          included: true,
          entries: [
            {
              id: "3d-side",
              included: true,
              about: "…",
              bullets: [
                {
                  id: "tests",
                  included: true,
                  text:
                    lang === "fr"
                      ? "Texte raccourci ou reformulé…"
                      : "Shortened or reworded text…",
                },
                { id: "viewers", included: false, text: "…" },
              ],
            },
          ],
        },
      ],
    },
    null,
    2,
  );

export function cvRequest(cv: AiCv, application: Application | null): string {
  const fr = cv.lang === "fr";
  const rules = fr
    ? [
        "Adapte mon CV à l'offre ci-dessous.",
        "",
        "Règles",
        "1. Utilise uniquement le contenu de mon CV ci-dessous : tu peux choisir ce qui est inclus (« included »), changer l'ordre des éléments, raccourcir ou reformuler les textes.",
        "2. N'invente jamais d'expérience, de compétence, de date, de chiffre ni de résultat.",
        "3. Garde exactement les mêmes « id » pour chaque section, entrée et point. Ne modifie pas les champs « about » : ils servent seulement à identifier les entrées.",
        "4. Le CV doit tenir sur une page : préfère masquer ou raccourcir plutôt qu'allonger.",
        "5. Écris en français, simplement.",
        "6. Réponds uniquement avec le JSON, sans texte avant ni après.",
      ]
    : [
        "Tailor my CV to the job offer below.",
        "",
        "Rules",
        '1. Only use the content of my CV below: you may choose what is included ("included"), change the order of items, shorten or reword the texts.',
        "2. Never invent any experience, skill, date, figure or result.",
        '3. Keep exactly the same "id" for every section, entry and bullet. Do not change the "about" fields: they only identify the entries.',
        "4. The CV must fit on one page: prefer hiding or shortening to adding.",
        "5. Write in plain English.",
        "6. Answer with the JSON only, with no text before or after it.",
      ];
  return [
    ...rules,
    "",
    fr ? "Offre" : "Job offer",
    offerLines(application, cv.lang),
    "",
    fr ? "Mon CV (JSON)" : "My CV (JSON)",
    JSON.stringify(cv, null, 2),
    "",
    fr ? "Format de la réponse" : "Answer format",
    fr
      ? "Le même JSON que mon CV, avec « version »: 1 et « type »: « cv ». Tu peux modifier l'ordre des tableaux « sections », « entries » et « bullets », les champs « included » et les textes « headline », « text », « summary », « tech » et « items ». Ce qui manque dans ta réponse reste inchangé. Exemple (abrégé) :"
      : 'The same JSON as my CV, with "version": 1 and "type": "cv". You may change the order of the "sections", "entries" and "bullets" arrays, the "included" fields and the texts "headline", "text", "summary", "tech" and "items". Anything missing from your answer stays as it is. Example (shortened):',
    cvExample(cv.lang),
  ].join("\n");
}

export function letterRequest(
  letter: AiLetter,
  profile: Profile,
  application: Application | null,
): string {
  const fr = letter.lang === "fr";
  const example: AiLetter = {
    version: 1,
    type: "letter",
    lang: letter.lang,
    subject: fr
      ? "Candidature au poste de …"
      : "Application for the … position",
    greeting: fr ? "Madame, Monsieur," : "Dear Sir or Madam,",
    paragraphs: [
      fr ? "Premier paragraphe…" : "First paragraph…",
      fr ? "Deuxième paragraphe…" : "Second paragraph…",
    ],
    closing: fr ? "Bien à vous," : "Kind regards,",
  };
  const rules = fr
    ? [
        "Adapte ma lettre de motivation à l'offre ci-dessous.",
        "",
        "Règles",
        "1. Appuie-toi uniquement sur mon profil et ma lettre actuelle : tu peux réordonner, raccourcir, reformuler, fusionner ou retirer des paragraphes.",
        "2. N'invente jamais d'expérience, de compétence, de date, de chiffre ni de résultat.",
        "3. La lettre doit tenir sur une page : 4 ou 5 paragraphes courts au plus.",
        "4. Écris en français, simplement, sans formules creuses.",
        "5. Réponds uniquement avec le JSON, sans texte avant ni après.",
      ]
    : [
        "Tailor my cover letter to the job offer below.",
        "",
        "Rules",
        "1. Only rely on my profile and my current letter: you may reorder, shorten, reword, merge or remove paragraphs.",
        "2. Never invent any experience, skill, date, figure or result.",
        "3. The letter must fit on one page: at most 4 or 5 short paragraphs.",
        "4. Write in plain English, without empty phrases.",
        "5. Answer with the JSON only, with no text before or after it.",
      ];
  return [
    ...rules,
    "",
    fr ? "Offre" : "Job offer",
    offerLines(application, letter.lang),
    "",
    fr ? "Mon profil (résumé)" : "My profile (summary)",
    profileDigest(profile, letter.lang),
    "",
    fr ? "Ma lettre actuelle (JSON)" : "My current letter (JSON)",
    JSON.stringify(letter, null, 2),
    "",
    fr ? "Format de la réponse" : "Answer format",
    fr
      ? "Le même JSON, avec « version »: 1 et « type »: « letter ». Exemple :"
      : 'The same JSON, with "version": 1 and "type": "letter". Example:',
    JSON.stringify(example, null, 2),
  ].join("\n");
}

// ── Reading the answer ───────────────────────────────────────────────────────

export type Parsed<T> =
  | { ok: true; value: T; warnings: string[] }
  | { ok: false; error: string };

function locate(text: string, position: number) {
  const before = text.slice(0, position);
  const line = before.split("\n").length;
  return `ligne ${line}, colonne ${position - before.lastIndexOf("\n")}`;
}

/** Find the JSON in what was pasted: code fences, text around, small slips. */
function extractJson(raw: string): Parsed<unknown> {
  const text = raw.trim();
  if (!text) return { ok: false, error: "Collez d'abord la réponse de l'IA." };
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  const body = fenced ? fenced[1] : text;
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start < 0 || end <= start)
    return {
      ok: false,
      error:
        "Aucun JSON trouvé dans la réponse. Vérifiez que vous avez copié toute la réponse de l'IA, accolades { } comprises.",
    };
  const candidate = body.slice(start, end + 1);
  const attempts = [
    candidate,
    candidate
      .replace(/[“”«»]/g, '"')
      .replace(/[‘’]/g, "'")
      .replace(/,\s*([}\]])/g, "$1")
      .replace(/^\s*\/\/.*$/gm, ""),
  ];
  let failure = "";
  for (const attempt of attempts) {
    try {
      return { ok: true, value: JSON.parse(attempt), warnings: [] };
    } catch (error) {
      const message = (error as Error).message;
      const at = /position (\d+)/.exec(message);
      failure = at ? `${locate(attempt, Number(at[1]))}` : message;
    }
  }
  return {
    ok: false,
    error: `Le JSON de la réponse n'est pas valide (${failure}). Demandez à l'IA de renvoyer uniquement le JSON, complet.`,
  };
}

const bool = (value: unknown, fallback: boolean) =>
  typeof value === "boolean"
    ? value
    : value === "true"
      ? true
      : value === "false"
        ? false
        : fallback;
const text = (value: unknown) =>
  typeof value === "string" ? value.trim() : undefined;

/** Older versions of the format are upgraded here (only version 1 exists). */
function upgrade(
  value: Record<string, unknown>,
  warnings: string[],
): Parsed<Record<string, unknown>> {
  const version = value.version ?? 1;
  if (value.version === undefined)
    warnings.push(
      "La réponse n'indique pas sa version : elle est lue comme la version 1.",
    );
  if (version !== 1)
    return {
      ok: false,
      error: `Cette réponse utilise la version ${String(version)} du format, que Carnet ne connaît pas.`,
    };
  return { ok: true, value, warnings };
}

export function readCvAnswer(raw: string, lang: Lang): Parsed<AiCv> {
  const found = extractJson(raw);
  if (!found.ok) return found;
  const warnings: string[] = [];
  if (
    !found.value ||
    typeof found.value !== "object" ||
    Array.isArray(found.value)
  )
    return { ok: false, error: "La réponse doit être un objet JSON { … }." };
  const upgraded = upgrade(found.value as Record<string, unknown>, warnings);
  if (!upgraded.ok) return upgraded;
  const v = upgraded.value;
  if (v.type === "letter")
    return { ok: false, error: "Cette réponse est une lettre, pas un CV." };
  if (!Array.isArray(v.sections))
    return {
      ok: false,
      error:
        "La réponse ne contient pas de « sections » : ce n'est pas un CV au format attendu.",
    };
  const known = ["summary", "experience", "projects", "education", "skills"];
  const sections: AiSection[] = [];
  for (const raw of v.sections as Record<string, unknown>[]) {
    if (!raw || typeof raw !== "object") continue;
    const id = String(raw.id ?? "");
    if (!known.includes(id)) {
      warnings.push(`Section inconnue « ${id} » : ignorée.`);
      continue;
    }
    sections.push({
      id: id as SectionKind,
      included: bool(raw.included, true),
      text: text(raw.text),
      entries: Array.isArray(raw.entries)
        ? (raw.entries as Record<string, unknown>[])
            .filter((e) => e && typeof e === "object" && e.id)
            .map((e) => ({
              id: String(e.id),
              included: bool(e.included, true),
              about: String(e.about ?? ""),
              summary: text(e.summary),
              tech: text(e.tech),
              items: text(e.items),
              bullets: Array.isArray(e.bullets)
                ? (e.bullets as Record<string, unknown>[])
                    .filter((b) => b && typeof b === "object")
                    .map((b) => ({
                      id: String(b.id ?? ""),
                      included: bool(b.included, true),
                      text: text(b.text) ?? "",
                    }))
                : undefined,
            }))
        : undefined,
    });
  }
  const answerLang = v.lang === "en" || v.lang === "fr" ? v.lang : lang;
  if (answerLang !== lang)
    warnings.push(
      `La réponse est en ${answerLang === "fr" ? "français" : "anglais"} : la version adaptée le sera aussi.`,
    );
  return {
    ok: true,
    value: {
      version: 1,
      type: "cv",
      lang: answerLang,
      headline: text(v.headline) ?? "",
      sections,
    },
    warnings,
  };
}

export function readLetterAnswer(raw: string, lang: Lang): Parsed<AiLetter> {
  const found = extractJson(raw);
  if (!found.ok) return found;
  const warnings: string[] = [];
  if (
    !found.value ||
    typeof found.value !== "object" ||
    Array.isArray(found.value)
  )
    return { ok: false, error: "La réponse doit être un objet JSON { … }." };
  const upgraded = upgrade(found.value as Record<string, unknown>, warnings);
  if (!upgraded.ok) return upgraded;
  const v = upgraded.value;
  if (v.type === "cv" || Array.isArray(v.sections))
    return { ok: false, error: "Cette réponse est un CV, pas une lettre." };
  if (
    !Array.isArray(v.paragraphs) ||
    !v.paragraphs.some((p) => typeof p === "string" && p.trim())
  )
    return {
      ok: false,
      error:
        "La réponse ne contient pas de « paragraphs » : ce n'est pas une lettre au format attendu.",
    };
  const answerLang = v.lang === "en" || v.lang === "fr" ? v.lang : lang;
  return {
    ok: true,
    value: {
      version: 1,
      type: "letter",
      lang: answerLang,
      subject: text(v.subject) ?? "",
      greeting: text(v.greeting) ?? "",
      paragraphs: (v.paragraphs as unknown[])
        .map((p) => String(p ?? "").trim())
        .filter(Boolean),
      closing: text(v.closing) ?? "",
    },
    warnings,
  };
}

// ── What is new compared with the profile ───────────────────────────────────

const fold = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Every word of the profile (both languages), the document and the offer. */
export function corpusOf(...texts: unknown[]) {
  const words = new Set<string>();
  const walk = (value: unknown): void => {
    if (typeof value === "string") {
      for (const w of fold(value).split(/[^a-z0-9+#.%-]+/)) {
        if (w) words.add(w.replace(/[.-]+$/, ""));
      }
    } else if (Array.isArray(value)) {
      value.forEach(walk);
    } else if (value && typeof value === "object") {
      Object.values(value).forEach(walk);
    }
  };
  texts.forEach(walk);
  return words;
}

/**
 * Figures and names that do not appear anywhere in the profile, the document
 * or the offer: new skills, tools, numbers or claims to check.
 */
export function newTerms(value: string, corpus: Set<string>) {
  const found = new Set<string>();
  const tokens = value.match(/[\p{L}\p{N}][\p{L}\p{N}+#.%/-]*/gu) ?? [];
  tokens.forEach((token, index) => {
    const notable =
      /\d/.test(token) ||
      /[+#]/.test(token) ||
      /^\p{Lu}{2,}/u.test(token) ||
      /\p{Ll}\p{Lu}/u.test(token) ||
      (/^\p{Lu}/u.test(token) &&
        index > 0 &&
        !/[.!?:]\s*$/.test(value.slice(0, value.indexOf(token))));
    if (!notable) return;
    const key = fold(token).replace(/[.-]+$/, "");
    if (!corpus.has(key)) found.add(token.replace(/[.,;:]+$/, ""));
  });
  return [...found];
}

// ── Word differences, for the review ─────────────────────────────────────────

export type Piece = { kind: "same" | "del" | "add"; text: string };

export function wordDiff(before: string, after: string): Piece[] {
  const a = before.split(/(\s+)/);
  const b = after.split(/(\s+)/);
  const n = a.length;
  const m = b.length;
  const lcs: number[][] = Array.from({ length: n + 1 }, () =>
    new Array(m + 1).fill(0),
  );
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      lcs[i][j] =
        a[i] === b[j]
          ? lcs[i + 1][j + 1] + 1
          : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
  const pieces: Piece[] = [];
  const push = (kind: Piece["kind"], t: string) => {
    const last = pieces[pieces.length - 1];
    if (last?.kind === kind) last.text += t;
    else pieces.push({ kind, text: t });
  };
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      push("same", a[i]);
      i++;
      j++;
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) push("del", a[i++]);
    else push("add", b[j++]);
  }
  while (i < n) push("del", a[i++]);
  while (j < m) push("add", b[j++]);
  return pieces;
}

// ── CV changes ───────────────────────────────────────────────────────────────

/** Where a wording can go back into the profile ("Reprendre dans le profil"). */
export interface Adopt {
  key: string;
  lang: Lang;
  text: string;
}

export type CvChange = {
  id: string;
  group: string;
  flags: string[];
} & (
  | { type: "sectionOrder"; before: string[]; after: SectionKind[] }
  | { type: "section"; section: SectionKind; on: boolean }
  | {
      type: "entryOrder";
      section: SectionKind;
      before: string[];
      after: string[];
      labels: Record<string, string>;
    }
  | {
      type: "entry";
      section: SectionKind;
      entry: string;
      label: string;
      on: boolean;
    }
  | {
      type: "bulletOrder";
      section: SectionKind;
      entry: string;
      label: string;
      before: string[];
      after: string[];
      labels: Record<string, string>;
    }
  | {
      type: "bullet";
      section: SectionKind;
      entry: string;
      bullet: string;
      label: string;
      on: boolean;
    }
  | {
      type: "text";
      key: string;
      label: string;
      before: string;
      after: string;
      adoptable: boolean;
    }
  | {
      type: "newBullet";
      section: SectionKind;
      entry: string;
      after?: string;
      text: string;
    }
);

const orderChanged = (before: string[], after: string[]) => {
  const common = before.filter((id) => after.includes(id));
  const ordered = after.filter((id) => common.includes(id));
  return common.some((id, i) => ordered[i] !== id);
};

const short = (s: string, n = 70) =>
  s.length > n ? `${s.slice(0, n - 1)}…` : s;

/** The changes the answer proposes; `ignored` collects what cannot apply. */
export function cvChanges(
  before: AiCv,
  answer: AiCv,
  corpus: Set<string>,
  ignored: string[] = [],
): CvChange[] {
  const changes: CvChange[] = [];
  let n = 0;
  const id = () => `c${n++}`;
  const flagsOf = (t: string) =>
    newTerms(t, corpus).map((w) => `« ${w} » n'est pas dans votre profil`);

  if (answer.headline && answer.headline !== before.headline)
    changes.push({
      id: id(),
      group: "En-tête",
      flags: flagsOf(answer.headline),
      type: "text",
      key: "headline",
      label: "Titre",
      before: before.headline,
      after: answer.headline,
      adoptable: true,
    });

  const beforeOrder = before.sections.map((s) => s.id);
  const answerOrder = answer.sections.map((s) => s.id);
  if (orderChanged(beforeOrder, answerOrder))
    changes.push({
      id: id(),
      group: "Ordre des sections",
      flags: [],
      type: "sectionOrder",
      before: beforeOrder,
      after: answerOrder,
    });

  for (const proposed of answer.sections) {
    const current = before.sections.find((s) => s.id === proposed.id);
    if (!current) continue;
    const group = sectionNames[proposed.id];
    if (proposed.included !== current.included)
      changes.push({
        id: id(),
        group,
        flags: [],
        type: "section",
        section: proposed.id,
        on: proposed.included,
      });
    if (proposed.id === "summary") {
      if (proposed.text && proposed.text !== current.text)
        changes.push({
          id: id(),
          group,
          flags: flagsOf(proposed.text),
          type: "text",
          key: "summary",
          label: "Profil",
          before: current.text ?? "",
          after: proposed.text,
          adoptable: true,
        });
      continue;
    }
    const currentEntries = current.entries ?? [];
    const proposedEntries = (proposed.entries ?? []).filter((e) => {
      if (currentEntries.some((c) => c.id === e.id)) return true;
      ignored.push(
        `${group} : « ${e.about || e.id} » n'existe pas dans votre profil, elle est ignorée.`,
      );
      return false;
    });
    for (const entry of proposedEntries) {
      const was = currentEntries.find((c) => c.id === entry.id) as AiEntry;
      if (entry.included !== was.included)
        changes.push({
          id: id(),
          group,
          flags: [],
          type: "entry",
          section: proposed.id,
          entry: entry.id,
          label: was.about,
          on: entry.included,
        });
    }
    const labels = Object.fromEntries(
      currentEntries.map((e) => [e.id, e.about]),
    );
    const includedBefore = currentEntries
      .filter((e) => e.included)
      .map((e) => e.id);
    const includedAfter = proposedEntries
      .filter((e) => e.included)
      .map((e) => e.id);
    if (orderChanged(includedBefore, includedAfter))
      changes.push({
        id: id(),
        group,
        flags: [],
        type: "entryOrder",
        section: proposed.id,
        before: includedBefore,
        after: includedAfter,
        labels,
      });

    for (const entry of proposedEntries) {
      const was = currentEntries.find((c) => c.id === entry.id) as AiEntry;
      const key = (field: string) => `${proposed.id}:${entry.id}:${field}`;
      for (const field of ["summary", "tech", "items"] as const) {
        const value = entry[field];
        if (
          value === undefined ||
          was[field] === undefined ||
          value === was[field]
        )
          continue;
        const flags =
          field === "items" || field === "tech"
            ? value
                .split(/[,;]/)
                .map((s) => s.trim())
                // An item is new when one of its words appears nowhere in the profile.
                .filter((item) =>
                  fold(item)
                    .split(/[^a-z0-9+#.]+/)
                    .some(
                      (w) =>
                        w.length > 1 && !corpus.has(w.replace(/[.-]+$/, "")),
                    ),
                )
                .map(
                  (item) =>
                    `Nouvelle compétence absente du profil : « ${item} »`,
                )
            : flagsOf(value);
        changes.push({
          id: id(),
          group,
          flags,
          type: "text",
          key: key(field),
          label: `${field === "summary" ? "Description" : field === "tech" ? "Technologies" : "Compétences"} · ${short(was.about, 50)}`,
          before: was[field] as string,
          after: value,
          adoptable: field === "summary",
        });
      }
      const wasBullets = was.bullets ?? [];
      const bullets = entry.bullets ?? [];
      bullets.forEach((bullet, index) => {
        const old = wasBullets.find((b) => b.id === bullet.id);
        if (!old) {
          if (bullet.text)
            changes.push({
              id: id(),
              group,
              flags: ["Point absent du profil", ...flagsOf(bullet.text)],
              type: "newBullet",
              section: proposed.id,
              entry: entry.id,
              after: index > 0 ? bullets[index - 1].id : undefined,
              text: bullet.text,
            });
          return;
        }
        if (bullet.included !== old.included)
          changes.push({
            id: id(),
            group,
            flags: [],
            type: "bullet",
            section: proposed.id,
            entry: entry.id,
            bullet: bullet.id,
            label: short(old.text),
            on: bullet.included,
          });
        if (bullet.text && bullet.text !== old.text)
          changes.push({
            id: id(),
            group,
            flags: flagsOf(bullet.text),
            type: "text",
            key: bulletKey(proposed.id, entry.id, bullet.id),
            label: `Point · ${short(was.about, 50)}`,
            before: old.text,
            after: bullet.text,
            adoptable: !isLocal(bullet.id),
          });
      });
      const bBefore = wasBullets.filter((b) => b.included).map((b) => b.id);
      const bAfter = bullets
        .filter((b) => b.included && wasBullets.some((o) => o.id === b.id))
        .map((b) => b.id);
      if (orderChanged(bBefore, bAfter))
        changes.push({
          id: id(),
          group,
          flags: [],
          type: "bulletOrder",
          section: proposed.id,
          entry: entry.id,
          label: was.about,
          before: bBefore,
          after: bAfter,
          labels: Object.fromEntries(
            wasBullets.map((b) => [b.id, short(b.text, 60)]),
          ),
        });
    }
  }
  return changes;
}

/** Ids reordered as in `order`; the others keep their place after them. */
function reorder<T extends { id: string }>(items: T[], order: string[]): T[] {
  const ranked = order
    .map((oid) => items.find((i) => i.id === oid))
    .filter((i): i is T => Boolean(i));
  return [...ranked, ...items.filter((i) => !order.includes(i.id))];
}

/** The CV with the accepted changes applied (on the JSON form). */
export function applyCvChanges(
  before: AiCv,
  changes: CvChange[],
  accepted: Set<string>,
): AiCv {
  const result: AiCv = structuredClone(before);
  const take = changes.filter((c) => accepted.has(c.id));
  const section = (kind: SectionKind) =>
    result.sections.find((s) => s.id === kind);
  const entry = (kind: SectionKind, entryId: string) =>
    section(kind)?.entries?.find((e) => e.id === entryId);
  // Inclusions first, then orders, then texts.
  for (const c of take) {
    if (c.type === "section") {
      const s = section(c.section);
      if (s) s.included = c.on;
    } else if (c.type === "entry") {
      const e = entry(c.section, c.entry);
      if (e) e.included = c.on;
    } else if (c.type === "bullet") {
      const b = entry(c.section, c.entry)?.bullets?.find(
        (x) => x.id === c.bullet,
      );
      if (b) b.included = c.on;
    } else if (c.type === "newBullet") {
      const e = entry(c.section, c.entry);
      if (e) {
        const bullets = e.bullets ?? [];
        const at = c.after
          ? bullets.findIndex((b) => b.id === c.after) + 1
          : bullets.length;
        bullets.splice(at > 0 ? at : bullets.length, 0, {
          id: `x-${newId()}`,
          included: true,
          text: c.text,
        });
        e.bullets = bullets;
      }
    }
  }
  for (const c of take) {
    if (c.type === "sectionOrder")
      result.sections = reorder(result.sections, c.after);
    else if (c.type === "entryOrder") {
      const s = section(c.section);
      if (s?.entries) s.entries = reorder(s.entries, c.after);
    } else if (c.type === "bulletOrder") {
      const e = entry(c.section, c.entry);
      if (e?.bullets) e.bullets = reorder(e.bullets, c.after);
    }
  }
  for (const c of take) {
    if (c.type !== "text") continue;
    if (c.key === "headline") result.headline = c.after;
    else if (c.key === "summary") {
      const s = section("summary");
      if (s) s.text = c.after;
    } else {
      const parts = c.key.split(":");
      const e = entry(parts[0] as SectionKind, parts[1]);
      if (!e) continue;
      if (parts[2] === "b") {
        const b = e.bullets?.find((x) => x.id === parts[3]);
        if (b) b.text = c.after;
      } else if (
        parts[2] === "summary" ||
        parts[2] === "tech" ||
        parts[2] === "items"
      )
        e[parts[2]] = c.after;
    }
  }
  return result;
}

/** The JSON form back into a CV (sections and texts), from the source CV. */
export function cvFromAi(
  source: CvDoc,
  profile: Profile,
  ai: AiCv,
): Pick<CvDoc, "sections" | "text" | "lang"> {
  const lang = ai.lang;
  let doc: CvDoc = { ...source, lang, text: { ...source.text } };
  const originals = cvForAi(source, profile, lang);
  const base = (key: string) => {
    // The profile's own text for a key (what an override is compared with).
    const plain: CvDoc = { ...source, text: {} };
    const ref = cvForAi(plain, profile, lang);
    if (key === "headline") return ref.headline;
    if (key === "summary")
      return ref.sections.find((s) => s.id === "summary")?.text ?? "";
    const [kind, entryId, field, bulletId] = key.split(":");
    const e = ref.sections
      .find((s) => s.id === kind)
      ?.entries?.find((x) => x.id === entryId);
    if (field === "b")
      return e?.bullets?.find((b) => b.id === bulletId)?.text ?? "";
    return (
      (e?.[field as "summary" | "tech" | "items"] as string | undefined) ?? ""
    );
  };
  const set = (key: string, value: string, local = false) => {
    doc = cvEdit.setText(doc, key, lang, value, base(key), local);
  };
  if (ai.headline && ai.headline !== originals.headline)
    set("headline", ai.headline);
  const kinds = ai.sections.map((s) => s.id);
  const sections = normalizeSections([
    ...ai.sections.map(
      (s) =>
        source.sections.find((x) => x.kind === s.id) ?? {
          kind: s.id,
          on: s.included,
        },
    ),
    ...source.sections.filter((s) => !kinds.includes(s.kind)),
  ]).map((s) => {
    const proposed = ai.sections.find((p) => p.id === s.kind);
    if (!proposed) return s;
    if (s.kind === "summary") {
      if (
        proposed.text !== undefined &&
        proposed.text !==
          originals.sections.find((x) => x.id === "summary")?.text
      )
        set("summary", proposed.text);
      return { ...s, on: proposed.included };
    }
    const entries = (proposed.entries ?? [])
      .filter((e) => e.included)
      .map((e) => {
        const old = includedEntries(s, profile).find((x) => x.id === e.id);
        const was = originals.sections
          .find((x) => x.id === s.kind)
          ?.entries?.find((x) => x.id === e.id);
        for (const field of ["summary", "tech", "items"] as const)
          if (e[field] !== undefined && e[field] !== was?.[field])
            set(`${s.kind}:${e.id}:${field}`, e[field] as string);
        const bullets = (e.bullets ?? []).filter((b) => b.included);
        for (const b of e.bullets ?? []) {
          const before = was?.bullets?.find((x) => x.id === b.id);
          if (b.text && b.text !== before?.text)
            set(bulletKey(s.kind, e.id, b.id), b.text, isLocal(b.id));
        }
        return {
          id: e.id,
          ...(e.bullets
            ? { bullets: bullets.map((b) => b.id) }
            : old?.bullets
              ? { bullets: old.bullets }
              : {}),
          ...(old?.hide ? { hide: old.hide } : {}),
        };
      });
    return { ...s, on: proposed.included, entries };
  });
  return { sections, text: doc.text, lang };
}

// ── Letter changes ───────────────────────────────────────────────────────────

export type LetterChange = {
  id: string;
  group: string;
  flags: string[];
} & (
  | {
      type: "field";
      field: "subject" | "greeting" | "closing";
      label: string;
      before: string;
      after: string;
    }
  | {
      type: "reworded";
      index: number;
      from: number;
      before: string;
      after: string;
    }
  | { type: "added"; index: number; text: string }
  | { type: "removed"; from: number; text: string }
  | { type: "order" }
);

const wordsOf = (s: string) =>
  new Set(
    fold(s)
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 2),
  );
function similarity(a: string, b: string) {
  const x = wordsOf(a);
  const y = wordsOf(b);
  if (!x.size || !y.size) return 0;
  let common = 0;
  for (const w of x) if (y.has(w)) common++;
  return common / (x.size + y.size - common);
}

/** Pairs each proposed paragraph with the current one it rewrites, if any. */
function pairParagraphs(before: string[], after: string[]) {
  const pairs = new Map<number, number>();
  const used = new Set<number>();
  after.forEach((text, j) => {
    let best = -1;
    let score = 0.3;
    before.forEach((old, i) => {
      const s = similarity(old, text);
      if (!used.has(i) && s >= score) {
        best = i;
        score = s;
      }
    });
    if (best >= 0) {
      pairs.set(j, best);
      used.add(best);
    }
  });
  return pairs;
}

export function letterChanges(
  before: AiLetter,
  answer: AiLetter,
  corpus: Set<string>,
): LetterChange[] {
  const changes: LetterChange[] = [];
  let n = 0;
  const id = () => `l${n++}`;
  const flagsOf = (t: string) =>
    newTerms(t, corpus).map(
      (w) => `« ${w} » n'est pas dans votre profil ni dans l'offre`,
    );
  const fields = [
    ["subject", "Objet"],
    ["greeting", "Formule d'appel"],
    ["closing", "Formule de politesse"],
  ] as const;
  for (const [field, label] of fields)
    if (answer[field] && answer[field] !== before[field])
      changes.push({
        id: id(),
        group: "En-tête et formules",
        flags: flagsOf(answer[field]),
        type: "field",
        field,
        label,
        before: before[field],
        after: answer[field],
      });
  const pairs = pairParagraphs(before.paragraphs, answer.paragraphs);
  answer.paragraphs.forEach((text, j) => {
    const from = pairs.get(j);
    if (from === undefined)
      changes.push({
        id: id(),
        group: "Paragraphes",
        flags: ["Paragraphe nouveau", ...flagsOf(text)],
        type: "added",
        index: j,
        text,
      });
    else if (before.paragraphs[from] !== text)
      changes.push({
        id: id(),
        group: "Paragraphes",
        flags: flagsOf(text),
        type: "reworded",
        index: j,
        from,
        before: before.paragraphs[from],
        after: text,
      });
  });
  before.paragraphs.forEach((text, i) => {
    if (![...pairs.values()].includes(i))
      changes.push({
        id: id(),
        group: "Paragraphes",
        flags: [],
        type: "removed",
        from: i,
        text,
      });
  });
  const kept = [...pairs.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, i]) => i);
  if (kept.some((i, k) => k > 0 && i < kept[k - 1]))
    changes.push({ id: id(), group: "Paragraphes", flags: [], type: "order" });
  return changes;
}

/** The letter's paragraphs and fields with the accepted changes. */
export function applyLetterChanges(
  before: AiLetter,
  answer: AiLetter,
  changes: LetterChange[],
  accepted: Set<string>,
): AiLetter {
  const result: AiLetter = { ...before, lang: answer.lang, paragraphs: [] };
  for (const c of changes)
    if (c.type === "field" && accepted.has(c.id)) result[c.field] = c.after;
  const pairs = pairParagraphs(before.paragraphs, answer.paragraphs);
  const followOrder =
    changes.some((c) => c.type === "order" && accepted.has(c.id)) ||
    !changes.some((c) => c.type === "order");
  // Current paragraphs, kept (or rewritten when accepted), in the chosen order.
  const slots: { pos: number; text: string }[] = [];
  before.paragraphs.forEach((text, i) => {
    const j = [...pairs.entries()].find(([, from]) => from === i)?.[0];
    const removed = changes.find((c) => c.type === "removed" && c.from === i);
    if (removed && accepted.has(removed.id)) return;
    const reworded = changes.find((c) => c.type === "reworded" && c.from === i);
    const value =
      reworded && accepted.has(reworded.id) && j !== undefined
        ? answer.paragraphs[j]
        : text;
    slots.push({ pos: followOrder && j !== undefined ? j : i, text: value });
  });
  for (const c of changes)
    if (c.type === "added" && accepted.has(c.id))
      slots.push({ pos: c.index - 0.5, text: c.text });
  result.paragraphs = slots.sort((a, b) => a.pos - b.pos).map((s) => s.text);
  return result;
}

/** The letter fields to store, from the JSON form. */
export function letterFromAi(
  ai: AiLetter,
): Pick<LetterDoc, "subject" | "greeting" | "closing" | "paragraphs" | "lang"> {
  return {
    lang: ai.lang,
    subject: ai.subject,
    greeting: ai.greeting,
    closing: ai.closing,
    paragraphs: ai.paragraphs.map((text) => ({ id: newId(), text })),
  };
}
