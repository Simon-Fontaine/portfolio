import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { after, describe, test } from "node:test";
import {
  cvFileName,
  cvHref,
  locales,
  localize,
  PUBLISHED_CV_NAME,
} from "@portfolio/content";
import { profile } from "@portfolio/content/master";
import { createElement } from "react";
import {
  buildPrintHtml,
  closePdfBrowser,
  countPdfPages,
  detectPdfBrowser,
  hasWholeWord,
  inspectPdf,
  isPublicCvUpToDate,
  PdfBrowserNotFoundError,
  PUBLIC_CV_DIR,
  renderCv,
  renderCvFromProfile,
  renderForemReportHtmlPdf,
  renderLetter,
} from "../apps/hub/src/documents";
import {
  datedLetterId,
  EXAMPLES_DIR,
  letterName,
  loadLetterFile,
  loadLetters,
  parseLetter,
} from "../apps/hub/src/documents/engine/letter";
import {
  isNewId,
  letterTemplate,
  variantTemplate,
} from "../apps/hub/src/documents/engine/scaffold";
import {
  applyVariant,
  loadVariants,
  parseVariant,
} from "../apps/hub/src/documents/engine/variant";
import { getPdfBrowser } from "../apps/hub/src/documents/pdf/browser";
import { readCvStamp } from "../apps/hub/src/documents/pdf/stamp";
import {
  clearDocumentCssMemoryCache,
  computeDocumentTailwindInputHash,
  getDocumentFontsCss,
  getDocumentTailwindCompileCount,
  getDocumentTailwindCss,
} from "../apps/hub/src/documents/pdf/styles";
import {
  CV_PAGE_CSS,
  CvTemplate,
  computePageFit,
  type ForemReportData,
  ForemReportTemplate,
  foremPageCss,
  getLabels,
  LETTER_PAGE_CSS,
  LetterTemplate,
  PRESET_PADDING,
} from "../apps/hub/src/documents/templates";

// Assembled at run time so that this file passes its own "no phone number" scan.
const fakePhone = ["+00", "000", "00", "00", "00"].join(" ");
const variants = loadVariants();

after(async () => {
  await closePdfBrowser();
});

/**
 * Measure a Tailwind document template inside the exact `A4PreviewFrame` paper
 * dimensions in headless Chromium — testing the Studio's real 1-page fit check.
 */
async function measureTemplateInBrowser(
  preset: "cv" | "letter",
  element: ReturnType<typeof createElement>,
  language: string,
) {
  const html = await buildPrintHtml(
    element,
    preset === "cv" ? CV_PAGE_CSS : LETTER_PAGE_CSS,
    {
      title: "Preview fit check",
      author: "Test",
      subject: "Test",
      language,
    },
  );
  const browser = await getPdfBrowser();
  const page = await browser.newPage({
    viewport: { width: 1200, height: 1400 },
  });
  try {
    await page.setContent(html, { waitUntil: "load" });
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
    const pad = PRESET_PADDING[preset];
    const metrics = await page.evaluate(
      ({ padX, padTop, padBottom }) => {
        const wrapper = document.createElement("div");
        wrapper.style.width = "210mm";
        wrapper.style.boxSizing = "border-box";
        wrapper.style.padding = `${padTop}pt ${padX}pt ${padBottom}pt ${padX}pt`;
        const inner = document.createElement("div");
        while (document.body.firstChild) {
          inner.appendChild(document.body.firstChild);
        }
        wrapper.appendChild(inner);
        document.body.appendChild(wrapper);
        return {
          contentHeightPx: inner.scrollHeight,
          scrollWidth: inner.scrollWidth,
          clientWidth: inner.clientWidth,
        };
      },
      { padX: pad.xPt, padTop: pad.topPt, padBottom: pad.bottomPt },
    );
    return {
      ...metrics,
      fit: computePageFit(metrics.contentHeightPx, preset),
    };
  } finally {
    await page.close();
  }
}

describe("PDF browser detection", () => {
  test("fails with clear Playwright install instructions when no browser is found", () => {
    const prevOverride = process.env.PLAYWRIGHT_PDF_EXECUTABLE;
    delete process.env.PLAYWRIGHT_PDF_EXECUTABLE;
    try {
      assert.throws(
        () =>
          detectPdfBrowser(
            () => false,
            () => "",
          ),
        (error) =>
          error instanceof PdfBrowserNotFoundError &&
          /npx playwright install chromium/.test(error.message),
      );
    } finally {
      if (prevOverride !== undefined) {
        process.env.PLAYWRIGHT_PDF_EXECUTABLE = prevOverride;
      }
    }
  });
});

describe("committed public CVs (stamp, final PDF structure, ATS, fonts, metadata, privacy)", () => {
  test("cv-stamp.json and committed public CVs are up to date with realistic sourceDate", () => {
    const status = isPublicCvUpToDate();
    assert.ok(
      status.upToDate,
      `Committed public CVs are out of date (${status.reason}). Run \`npm run cv\`.`,
    );
    const stamp = readCvStamp();
    assert.ok(stamp?.sourceDate, "stamp must record realistic sourceDate");
    assert.notEqual(
      stamp.sourceDate,
      "2026-01-01T00:00:00.000Z",
      "sourceDate must reflect real input modification time, not a dummy epoch",
    );
  });

  for (const locale of locales) {
    test(`committed public ${locale.toUpperCase()} CV passes final-file structure, ATS, fonts, links, dates, and no-phone checks`, async () => {
      const stamp = readCvStamp();
      assert.ok(stamp);
      const pdf = readFileSync(path.join(PUBLIC_CV_DIR, cvFileName(locale)));
      const info = await inspectPdf(pdf);

      assert.equal(info.pageCount, 1, "must fit on one A4 page");
      assert.equal(
        info.hasPhone,
        false,
        "public CV must never contain a phone number",
      );

      // Final post-pdf-lib catalog & accessibility structure.
      assert.equal(info.metadata.language, locale);
      assert.equal(info.metadata.title, `${profile.name} – CV`);
      assert.equal(info.metadata.author, profile.name);
      assert.ok(info.metadata.subject && info.metadata.subject.length > 0);
      assert.equal(
        info.metadata.isMarked,
        true,
        "final PDF must keep /MarkInfo << /Marked true >>",
      );
      assert.equal(
        info.metadata.hasStructTree,
        true,
        "final PDF must keep /StructTreeRoot",
      );
      assert.equal(info.metadata.isTagged, true, "PDF must be tagged");
      assert.equal(
        info.metadata.hasOutline,
        true,
        "final CV PDF must keep /Outlines",
      );
      assert.equal(
        info.metadata.creationDate?.toISOString(),
        stamp.sourceDate,
        "CreationDate must match realistic input sourceDate in stamp",
      );
      assert.equal(
        info.metadata.modificationDate?.toISOString(),
        stamp.sourceDate,
        "ModDate must match realistic input sourceDate in stamp",
      );

      // Embedded self-hosted Source Sans 3 font programs.
      assert.ok(
        info.embeddedFontCount >= 2,
        `expected embedded font program streams, got ${info.embeddedFontCount}`,
      );
      assert.ok(
        info.fonts.some((font) => /SourceSans3/i.test(font)),
        `expected embedded Source Sans 3 font, got: ${info.fonts.join(", ")}`,
      );

      // ATS safety: zero ligature glyphs, soft hyphens, or private-use characters.
      assert.deepEqual(
        info.forbiddenAtsChars,
        [],
        `forbidden ATS characters found: ${JSON.stringify(info.forbiddenAtsChars)}`,
      );

      // Exact whole-word ATS keywords (including fi/fl ligature traps).
      const requiredWords =
        locale === "fr"
          ? [
              "TypeScript",
              "Docker",
              "PostgreSQL",
              "Playwright",
              "Linux",
              "Scrimflow",
              "planification",
              "vérification",
            ]
          : [
              "TypeScript",
              "Docker",
              "PostgreSQL",
              "Playwright",
              "Linux",
              "Scrimflow",
              "verification",
            ];
      for (const word of requiredWords) {
        assert.ok(
          hasWholeWord(info.text, word),
          `whole word "${word}" missing or split in ${locale.toUpperCase()} CV`,
        );
      }

      // Clickable links preserved.
      assert.ok(info.links.includes(`mailto:${profile.email}`));
      assert.ok(
        info.links.some((url) => url.startsWith(profile.website)),
        "portfolio link missing",
      );
      for (const social of profile.social) {
        assert.ok(
          info.links.includes(social.url),
          `social link missing: ${social.url}`,
        );
      }

      // ATS reading order: name → experience → projects → education → skills.
      const headings =
        locale === "fr"
          ? [
              profile.name,
              "EXPÉRIENCE PROFESSIONNELLE",
              "PROJETS",
              "FORMATION",
              "COMPÉTENCES ET LANGUES",
            ]
          : [
              profile.name,
              "WORK EXPERIENCE",
              "PROJECTS",
              "EDUCATION",
              "SKILLS AND LANGUAGES",
            ];
      const upper = info.text.toUpperCase();
      let lastIdx = -1;
      for (const heading of headings) {
        const idx = upper.indexOf(heading.toUpperCase());
        assert.ok(
          idx > lastIdx,
          `ATS reading order broken at "${heading}" (idx=${idx}, prev=${lastIdx})`,
        );
        lastIdx = idx;
      }
    });
  }
});

describe("ATS ligature & hyphenation safety", () => {
  test("ligature-heavy terms (certification, configuration, workflow, offline) extract as exact whole words with zero forbidden glyphs", async () => {
    const published = variants.find((v) => v.publish);
    assert.ok(published);
    const resolved = localize(applyVariant(profile, published), "en");
    const synthetic = {
      ...resolved,
      experience: [
        {
          ...resolved.experience[0],
          summary:
            "Managed certification workflows, configuration files, offline verification, difficult profiling, Docker, and TypeScript builds.",
        },
      ],
    };
    const pdf = await renderCvFromProfile(
      synthetic,
      "en",
      {},
      { sourceDate: new Date("2026-11-20T10:00:00Z") },
    );
    const info = await inspectPdf(pdf);
    assert.deepEqual(info.forbiddenAtsChars, []);
    for (const term of [
      "certification",
      "workflows",
      "configuration",
      "offline",
      "verification",
      "difficult",
      "profiling",
      "Docker",
      "TypeScript",
    ]) {
      assert.ok(
        hasWholeWord(info.text, term),
        `ATS term "${term}" corrupted or split in extracted text`,
      );
    }
  });
});

describe("CV variants", () => {
  for (const variant of variants)
    for (const locale of variant.languages) {
      test(`${variant.id} ${locale.toUpperCase()} fits on one page, ATS-clean, with or without a phone number`, async () => {
        const pdf = await renderCv(variant, locale);
        assert.ok(pdf.toString("latin1").startsWith("%PDF-"), "not a PDF");
        const info = await inspectPdf(pdf);
        assert.equal(info.pageCount, 1, "should fit on one page");
        assert.equal(info.hasPhone, false, "no phone without details");
        assert.equal(info.metadata.isMarked, true);
        assert.equal(info.metadata.hasStructTree, true);
        assert.equal(info.metadata.hasOutline, true);
        assert.ok(info.embeddedFontCount >= 2);
        assert.deepEqual(info.forbiddenAtsChars, []);
        assert.ok(hasWholeWord(info.text, "Docker"));
        assert.ok(hasWholeWord(info.text, "TypeScript"));

        const withPhone = await renderCv(variant, locale, { phone: fakePhone });
        const phoneInfo = await inspectPdf(withPhone);
        assert.equal(phoneInfo.pageCount, 1, "exceeds one page with phone");
        assert.deepEqual(phoneInfo.forbiddenAtsChars, []);
        assert.ok(
          phoneInfo.links.includes(`tel:${fakePhone.replaceAll(" ", "")}`),
          "expected clickable tel: link when phone provided",
        );
      });
    }

  test("rendering identical inputs twice produces byte-identical PDFs", async () => {
    const published = variants.find((v) => v.publish);
    assert.ok(published);
    const fixed = new Date("2026-11-28T14:30:00Z");
    const first = await renderCv(published, "fr", {}, { sourceDate: fixed });
    const second = await renderCv(published, "fr", {}, { sourceDate: fixed });
    assert.ok(first.equals(second), "PDF output must be byte-deterministic");
  });

  test("exactly one variant is published, matching the website's links", () => {
    const published = variants.filter((v) => v.publish);
    assert.equal(published.length, 1);
    assert.equal(published[0].name, PUBLISHED_CV_NAME);
    assert.deepEqual(
      [...published[0].languages].sort(),
      [...locales].sort(),
      "the published CV needs every site language",
    );
    assert.equal(cvFileName("fr"), "Simon_Fontaine_CV_FR.pdf");
    assert.equal(cvHref("en"), "/cv/Simon_Fontaine_CV_EN.pdf");
  });

  test("every variant resolves against the master profile", () => {
    for (const variant of variants) applyVariant(profile, variant);
  });

  test("unknown ids and typos give readable errors", () => {
    const parse = (yaml: string) =>
      applyVariant(profile, parseVariant(`---\n${yaml}\n---\n`, "bad.md"));
    assert.throws(
      () => parse("projects: [scrimflo]"),
      /bad\.md: projects: unknown id `scrimflo`/,
    );
    assert.throws(
      () => parse("overrides:\n  3d-side:\n    highlights: [nope]"),
      /unknown bullet `nope`/,
    );
    assert.throws(
      () =>
        parse(
          "projects: [enterprise-network]\noverrides:\n  scrimflow:\n    summary: { fr: x, en: y }",
        ),
      /no selected experience, project or education entry has this id/,
    );
    assert.throws(() => parse("projets: all"), /unknown field `projets`/);
    assert.throws(() => parse("headline: { fr: only }"), /missing: en/);
    assert.throws(() => parse("name: ../evil"), /may only contain letters/);
  });

  test("a selection keeps the order given", () => {
    const resolved = applyVariant(
      profile,
      parseVariant(
        "---\nprojects: [enterprise-network, scrimflow]\n---\n",
        "x.md",
      ),
    );
    assert.deepEqual(
      resolved.projects.map((p) => p.id),
      ["enterprise-network", "scrimflow"],
    );
  });
});

describe("cover letters", () => {
  test("the example letter renders on one tagged page with embedded fonts, ATS safety, and clickable links", async () => {
    const letter = loadLetterFile(path.join(EXAMPLES_DIR, "letter.example.md"));
    const pdf = await renderLetter(letter, variants, { phone: fakePhone });
    const info = await inspectPdf(pdf);
    assert.equal(info.pageCount, 1);
    assert.equal(info.metadata.isMarked, true);
    assert.equal(info.metadata.hasStructTree, true);
    assert.equal(info.metadata.isTagged, true);
    assert.equal(info.metadata.language, "fr");
    assert.ok(info.embeddedFontCount >= 2);
    assert.ok(info.fonts.some((font) => /SourceSans3/i.test(font)));
    assert.deepEqual(info.forbiddenAtsChars, []);
    assert.ok(info.links.includes(`tel:${fakePhone.replaceAll(" ", "")}`));
    assert.ok(info.links.some((url) => url.startsWith(profile.website)));
  });

  test("a letter pointing at an unknown CV is rejected", async () => {
    const letter = parseLetter(
      "---\nlang: en\ncv: nope\ncompany: X\n---\nHello.\n",
      "l.md",
    );
    await assert.rejects(
      renderLetter(letter, variants),
      /unknown CV variant `nope`/,
    );
  });

  test("a letter can be sent to no company in particular", async () => {
    const letter = parseLetter("---\nlang: fr\n---\nBonjour.\n", "l.md");
    assert.equal(letter.company, undefined);
    assert.equal(countPdfPages(await renderLetter(letter, variants)), 1);
  });

  test("names are stable and paragraphs are split on blank lines", () => {
    const letter = parseLetter(
      "---\nlang: en\ncompany: X\nname: My_Letter\n---\nOne\nstill one.\n\nTwo.\n",
      "l.md",
    );
    assert.equal(letter.name, "My_Letter");
    assert.deepEqual(letter.paragraphs, ["One still one.", "Two."]);
  });
});

describe("Forem report HTML/Tailwind PDF", () => {
  test("renders A4 landscape with tagged structure, outline, embedded fonts, and ATS safety", async () => {
    const pdf = await renderForemReportHtmlPdf({
      owner: { name: "Test Person", intro: "Inscrit au Forem" },
      periodText: "du 04/08/2026 au 01/12/2026",
      generatedFormatted: "01/12/2026",
      summary: ["1 candidature", "1 autre démarche"],
      weekly: [{ week: "2026-W32", applications: 1, activities: 1 }],
      applications: [
        {
          number: 1,
          date: "2026-08-10",
          dateFormatted: "10/08/2026",
          company: "Acme S.A.",
          location: "Bruxelles",
          contact: "Mme Dupont",
          position: "Développeur",
          kind: "Réponse à une offre",
          channel: "Indeed",
          reference: "https://example.com/jobs/1234567890",
          acknowledgedFormatted: "10/08/2026",
          respondedFormatted: "12/08/2026",
          status: "Refusée",
          timeline: ["10/08/2026 : Accusé de réception"],
        },
      ],
      activities: [
        {
          dateFormatted: "04/08/2026",
          organisation: "Le Forem",
          title: "Inscription",
          detail: "Espace personnel",
          outcome: "Inscrit",
        },
      ],
    });
    const info = await inspectPdf(pdf);
    assert.ok(info.pageCount >= 1);
    assert.ok(
      info.pages[0].widthPt > info.pages[0].heightPt,
      "must be landscape",
    );
    assert.equal(info.metadata.isMarked, true);
    assert.equal(info.metadata.hasStructTree, true);
    assert.equal(info.metadata.isTagged, true);
    assert.equal(info.metadata.hasOutline, true);
    assert.equal(info.metadata.language, "fr");
    assert.ok(info.embeddedFontCount >= 2);
    assert.ok(info.fonts.some((font) => /SourceSans3/i.test(font)));
    assert.deepEqual(info.forbiddenAtsChars, []);
    assert.match(info.text, /Acme S\.A\./);
    assert.match(info.text, /Répartition par semaine/);
  });
});

describe("layout stress tests (synthetic fixtures)", () => {
  test("overlong CV is caught by the Studio 1-page fit check while standard CV passes", async () => {
    const published = variants.find((v) => v.publish);
    assert.ok(published);
    const standard = localize(applyVariant(profile, published), "fr");
    const labels = getLabels("fr");

    // 1. Standard CV fits inside A4PreviewFrame.
    const normalMeasure = await measureTemplateInBrowser(
      "cv",
      createElement(CvTemplate, { profile: standard, locale: "fr", labels }),
      "fr",
    );
    assert.equal(
      normalMeasure.fit.fitsOnePage,
      true,
      `standard FR CV should fit in Studio preview (overflowPx=${normalMeasure.fit.overflowPx})`,
    );

    // 2. Synthetic overlong CV (extra experiences & projects) triggers overflow in Studio AND PDF.
    const overlong = {
      ...standard,
      experience: [
        ...standard.experience,
        ...standard.experience.map((e, i) => ({
          ...e,
          id: `${e.id}-extra-${i}`,
        })),
      ],
      projects: [
        ...standard.projects,
        ...standard.projects.map((p, i) => ({
          ...p,
          id: `${p.id}-extra-${i}`,
        })),
      ],
    };
    const overlongMeasure = await measureTemplateInBrowser(
      "cv",
      createElement(CvTemplate, { profile: overlong, locale: "fr", labels }),
      "fr",
    );
    assert.equal(
      overlongMeasure.fit.fitsOnePage,
      false,
      "Studio 1-page check must flag overlong CV",
    );
    assert.ok(
      overlongMeasure.fit.overflowPx > 50,
      `expected substantial overflowPx, got ${overlongMeasure.fit.overflowPx}`,
    );

    const overlongPdf = await renderCvFromProfile(overlong, "fr");
    assert.ok(
      countPdfPages(overlongPdf) >= 2,
      "overlong CV PDF spans 2+ pages",
    );
  });

  test("overlong cover letter is flagged in Studio and breaks cleanly onto page 2 with closing + signature intact", async () => {
    const published = variants.find((v) => v.publish);
    assert.ok(published);
    const resolved = localize(applyVariant(profile, published), "fr");
    const labels = getLabels("fr");

    const paragraphs = Array.from(
      { length: 12 },
      (_, i) =>
        `Paragraphe synthétique numéro ${i + 1} : j'ai travaillé sur la configuration d'infrastructures Docker, la certification de services critiques et la vérification automatisée de plateformes web en TypeScript avec des tests de bout en bout fiables et reproductibles.`,
    );
    const longLetter = parseLetter(
      [
        "---",
        "lang: fr",
        "company: Synthetic Corp S.A.",
        "role: Ingénieur logiciel junior",
        "date: 2026-11-25",
        "closing: CLOSING_SENTINEL_LINE,",
        "---",
        "",
        paragraphs.join("\n\n"),
      ].join("\n"),
      "synthetic-long-letter.md",
    );

    // 1. Studio 1-page check flags overflow and has no horizontal clipping.
    const measure = await measureTemplateInBrowser(
      "letter",
      createElement(LetterTemplate, {
        profile: resolved,
        letter: longLetter,
        labels,
      }),
      "fr",
    );
    assert.equal(
      measure.fit.fitsOnePage,
      false,
      "Studio must flag overlong cover letter",
    );
    assert.ok(measure.fit.overflowPx > 50);
    assert.ok(
      measure.scrollWidth <= measure.clientWidth + 1,
      "letter must not overflow horizontally",
    );

    // 2. Multi-page PDF keeps closing + signature together on the final page.
    const pdf = await renderLetter(longLetter, variants);
    const info = await inspectPdf(pdf);
    assert.ok(info.pageCount >= 2, `expected 2+ pages, got ${info.pageCount}`);
    assert.deepEqual(info.forbiddenAtsChars, []);
    const lastPage = info.pages[info.pages.length - 1];
    assert.ok(
      lastPage.text.includes("CLOSING_SENTINEL_LINE"),
      "closing line must appear on the final page",
    );
    assert.ok(
      lastPage.text.includes(resolved.name),
      "signature must stay together with the closing on the final page",
    );
  });

  test("Forem report stress test (110 applications + 25 activities, long names & timelines): no split rows, repeated headers, accurate page counters, no clipping", async () => {
    const applications = Array.from({ length: 110 }, (_, idx) => {
      const n = idx + 1;
      const tag = String(n).padStart(3, "0");
      return {
        number: n,
        date: "2026-09-15",
        dateFormatted: "15/09/2026",
        company: `Entreprise Internationale de Systèmes Distribués et Cybersécurité Appliquée S.A. #${tag}`,
        location: "Louvain-la-Neuve / Bruxelles-Capitale",
        contact: `Mme Responsable Recrutement Technique #${tag}`,
        position: `Ingénieur Développement Logiciel Full-Stack & Infrastructure Sécurisée (H/F/X) #${tag}`,
        kind: "Réponse à une offre",
        channel: "Site carrières de l'entreprise",
        reference: `https://careers.example.test/applications/2026/position-${tag}?utm_source=forem`,
        acknowledgedFormatted: "15/09/2026",
        respondedFormatted: n % 3 === 0 ? "22/09/2026" : undefined,
        status: n % 3 === 0 ? "En cours" : "Envoyée, en attente",
        timeline: [
          `15/09/2026 : APPSTART_${tag} – Accusé de réception automatique confirmant l'enregistrement complet du dossier.`,
          `18/09/2026 : Invitation à un test technique en ligne sur la configuration Docker et TypeScript.`,
          `22/09/2026 : APPEND_${tag} – Entretien technique planifié avec l'équipe d'ingénierie.`,
        ],
      };
    });

    const activities = Array.from({ length: 25 }, (_, idx) => {
      const tag = String(idx + 1).padStart(2, "0");
      return {
        dateFormatted: "20/10/2026",
        organisation: `Le Forem – Centre de Compétence Technologique Régional #${tag}`,
        title: `Atelier certification et stratégie de recherche d'emploi #${tag}`,
        detail: `ACTSTART_${tag} – Session approfondie couvrant l'optimisation du CV, la préparation aux entretiens techniques et le suivi administratif complet. ACTEND_${tag}`,
        outcome: `Attestation de présence #${tag} reçue`,
      };
    });

    const report: ForemReportData = {
      owner: {
        name: "Candidat Synthétique",
        intro: "Bachelier en Technologies de l'informatique, inscrit au Forem",
      },
      periodText: "du 04/08/2026 au 01/12/2026",
      generatedFormatted: "01/12/2026",
      summary: [
        "110 candidatures (test de charge synthétique)",
        "25 autres démarches",
      ],
      applications,
      activities,
    };

    const pdf = await renderForemReportHtmlPdf(report);
    const info = await inspectPdf(pdf);

    assert.ok(
      info.pageCount >= 10,
      `expected 10+ pages for 110 apps + 25 activities, got ${info.pageCount}`,
    );
    assert.equal(info.metadata.isMarked, true);
    assert.equal(info.metadata.hasStructTree, true);
    assert.equal(info.metadata.hasOutline, true);
    assert.equal(info.metadata.language, "fr");
    assert.ok(info.embeddedFontCount >= 2);
    assert.deepEqual(info.forbiddenAtsChars, []);

    // 1. Page counter on every single page matches "Page X / N".
    for (const page of info.pages) {
      assert.ok(
        page.text.includes(`Page ${page.pageNumber} / ${info.pageCount}`),
        `missing or wrong page counter on page ${page.pageNumber}/${info.pageCount}`,
      );
    }

    // 2. Zero application rows split across pages: APPSTART_XXX and APPEND_XXX must be on the same page.
    const appPages = new Set<number>();
    for (let n = 1; n <= 110; n++) {
      const tag = String(n).padStart(3, "0");
      const startPage = info.pages.find((p) =>
        p.text.includes(`APPSTART_${tag}`),
      );
      const endPage = info.pages.find((p) => p.text.includes(`APPEND_${tag}`));
      assert.ok(startPage, `APPSTART_${tag} missing from PDF`);
      assert.ok(endPage, `APPEND_${tag} missing from PDF`);
      assert.equal(
        startPage.pageNumber,
        endPage.pageNumber,
        `application row #${tag} split across pages ${startPage.pageNumber} and ${endPage.pageNumber}`,
      );
      appPages.add(startPage.pageNumber);
    }

    // 3. Repeated application table header appears on EVERY page containing applications.
    for (const pageNum of appPages) {
      const text = info.pages[pageNum - 1].text;
      assert.ok(
        text.includes("Entreprise") && text.includes("Suivi"),
        `repeated applications table header missing on page ${pageNum}`,
      );
    }

    // 4. Zero activity rows split across pages, and repeated activity header on every activity page.
    const actPages = new Set<number>();
    for (let n = 1; n <= 25; n++) {
      const tag = String(n).padStart(2, "0");
      const startPage = info.pages.find((p) =>
        p.text.includes(`ACTSTART_${tag}`),
      );
      const endPage = info.pages.find((p) => p.text.includes(`ACTEND_${tag}`));
      assert.ok(startPage && endPage, `activity #${tag} missing`);
      assert.equal(
        startPage.pageNumber,
        endPage.pageNumber,
        `activity row #${tag} split across pages ${startPage.pageNumber} and ${endPage.pageNumber}`,
      );
      actPages.add(startPage.pageNumber);
    }
    for (const pageNum of actPages) {
      const text = info.pages[pageNum - 1].text;
      assert.ok(
        text.includes("Organisme") && text.includes("Démarche"),
        `repeated activities table header missing on page ${pageNum}`,
      );
    }

    // 5. Verify zero horizontal clipping in Playwright print layout at A4 landscape width.
    const html = await buildPrintHtml(
      createElement(ForemReportTemplate, { report }),
      foremPageCss(report),
      {
        title: "Forem stress",
        author: report.owner.name,
        subject: "Stress",
        language: "fr",
      },
    );
    const browser = await getPdfBrowser();
    const page = await browser.newPage({
      viewport: { width: Math.round((297 * 96) / 25.4) - 85, height: 800 },
    });
    try {
      await page.setContent(html, { waitUntil: "load" });
      await page.emulateMedia({ media: "print" });
      await page.evaluate(async () => {
        await document.fonts.ready;
      });
      const clipped = await page.evaluate(() => {
        const docClip =
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth + 1;
        const cells = Array.from(document.querySelectorAll("td, th"));
        const clippedCells = cells.filter(
          (el) => el.scrollWidth > el.clientWidth + 1,
        ).length;
        return { docClip, clippedCells };
      });
      assert.equal(clipped.docClip, false, "Forem report clipped horizontally");
      assert.equal(
        clipped.clippedCells,
        0,
        `${clipped.clippedCells} Forem table cells overflowed horizontally`,
      );
    } finally {
      await page.close();
    }
  });
});

describe("scaffolding (npm run doc -- new …)", () => {
  test("a new CV variant is valid and fits on one page as created", async () => {
    const published = variants.find((v) => v.publish);
    assert.ok(published);
    const variant = parseVariant(
      variantTemplate("data-analyst", published),
      "data-analyst.md",
    );
    assert.equal(variant.name, "Simon_Fontaine_CV_data-analyst");
    assert.equal(variant.publish, false);
    for (const locale of variant.languages)
      assert.equal(countPdfPages(await renderCv(variant, locale)), 1);
  });

  test("a new letter is valid, dated today and named after its id", async () => {
    const letter = parseLetter(
      letterTemplate("2026-11-acme", new Date("2026-11-24T12:00:00Z")),
      "2026-11-acme.md",
    );
    assert.equal(letter.name, "Simon_Fontaine_LM_Acme");
    assert.equal(letter.date, "2026-11-24");
    assert.equal(countPdfPages(await renderLetter(letter, variants)), 1);
  });

  test("letters are named YYYY-MM-company and Simon_Fontaine_LM_Company", () => {
    const today = new Date("2026-11-24T12:00:00Z");
    assert.equal(datedLetterId("acme", today), "2026-11-acme");
    assert.equal(datedLetterId("2026-10-rtbf", today), "2026-10-rtbf");
    assert.equal(
      letterName("2026-11-acme-data-analyst"),
      "Simon_Fontaine_LM_Acme_Data_Analyst",
    );
    // Your own letters (private/letters/, only on your machine) follow it too.
    for (const letter of loadLetters()) {
      assert.match(letter.id, /^\d{4}-\d{2}-[a-z0-9-]+$/, letter.file);
      assert.match(
        letter.name,
        /^Simon_Fontaine_LM_[A-Za-z0-9_]+$/,
        letter.file,
      );
    }
  });

  test("new ids are restricted to safe file names", () => {
    assert.ok(isNewId("2026-acme"));
    for (const bad of [undefined, "", "../x", "Acme", "-x", "a b"])
      assert.ok(!isNewId(bad), String(bad));
  });
});

describe("repository hygiene", () => {
  test("no phone number in the files that get committed", () => {
    // Tracked files plus new files that are not git-ignored.
    const files = execFileSync(
      "git",
      ["ls-files", "--cached", "--others", "--exclude-standard"],
      { encoding: "utf8" },
    )
      .split("\n")
      .filter((file) => /\.(ts|tsx|js|mjs|json|md|css|yml|txt)$/.test(file))
      .filter((file) => file !== "package-lock.json");
    // International numbers and tel: links.
    const phone = /(?:\+|\b00)\d{2}[\s.]?\d{3}(?:[\s.]?\d{2}){3}|\btel:\+?\d/;
    const offenders = files.filter((file) => {
      try {
        return phone.test(readFileSync(file, "utf8"));
      } catch {
        return false; // deleted but not yet committed
      }
    });
    assert.deepEqual(offenders, []);
  });

  test("document Tailwind CSS and fonts are cached by input hash across memory clears without recompiling PostCSS", async () => {
    const hash1 = computeDocumentTailwindInputHash();
    assert.match(hash1, /^[a-f0-9]{64}$/);
    const css1 = await getDocumentTailwindCss();
    assert.ok(css1.length > 1000);
    const compilesAfterFirst = getDocumentTailwindCompileCount();

    // Repeated in-process call hits memory cache (0 extra PostCSS compiles).
    const css2 = await getDocumentTailwindCss();
    assert.equal(css2, css1);
    assert.equal(getDocumentTailwindCompileCount(), compilesAfterFirst);

    // Clearing in-memory cache still hits the input-hash disk cache (0 extra PostCSS compiles).
    clearDocumentCssMemoryCache();
    const css3 = await getDocumentTailwindCss();
    assert.equal(css3, css1);
    assert.equal(getDocumentTailwindCompileCount(), compilesAfterFirst);

    const fonts = getDocumentFontsCss();
    assert.ok(fonts.includes('font-family: "Source Sans 3"'));
  });

  test("the website and the generator do not import each other", () => {
    const walk = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
        entry.isDirectory()
          ? walk(path.join(dir, entry.name))
          : /\.tsx?$/.test(entry.name)
            ? [path.join(dir, entry.name)]
            : [],
      );
    const importsOf = (file: string) =>
      [...readFileSync(file, "utf8").matchAll(/from\s+["']([^"']+)["']/g)].map(
        (match) => match[1],
      );
    // Website → generator: forbidden.
    for (const file of walk("apps/web/src"))
      for (const spec of importsOf(file))
        assert.ok(
          !/(^|\/)documents(\/|$)|^@portfolio\/documents(\/|$)/.test(spec),
          `${file} imports the document generator (${spec})`,
        );
    // Generator → website UI: forbidden.
    for (const file of walk("apps/hub/src/documents"))
      for (const spec of importsOf(file))
        assert.ok(
          !/(apps\/web|^@\/|@portfolio\/web)/.test(spec),
          `${file} depends on website code (${spec})`,
        );
  });
});
