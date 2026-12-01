import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { after, describe, test } from "node:test";
import {
  cvFileName,
  cvHref,
  locales,
  PUBLISHED_CV_NAME,
} from "@portfolio/content";
import { profile } from "@portfolio/content/master";
import {
  closePdfBrowser,
  countPdfPages,
  detectPdfBrowser,
  inspectPdf,
  isPublicCvUpToDate,
  PdfBrowserNotFoundError,
  PUBLIC_CV_DIR,
  renderCv,
  renderForemReportHtmlPdf,
  renderLetter,
} from "@portfolio/documents";
import {
  datedLetterId,
  EXAMPLES_DIR,
  letterName,
  loadLetterFile,
  loadLetters,
  parseLetter,
} from "@portfolio/documents/engine/letter";
import {
  isNewId,
  letterTemplate,
  variantTemplate,
} from "@portfolio/documents/engine/scaffold";
import {
  applyVariant,
  loadVariants,
  parseVariant,
} from "@portfolio/documents/engine/variant";

// Assembled at run time so that this file passes its own "no phone number" scan.
const fakePhone = ["+00", "000", "00", "00", "00"].join(" ");
const variants = loadVariants();

after(async () => {
  await closePdfBrowser();
});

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

describe("committed public CVs (stamp, ATS, fonts, metadata, privacy)", () => {
  test("cv-stamp.json and committed public CVs are up to date with current inputs", () => {
    const status = isPublicCvUpToDate();
    assert.ok(
      status.upToDate,
      `Committed public CVs are out of date (${status.reason}). Run \`npm run cv\`.`,
    );
  });

  for (const locale of locales) {
    test(`committed public ${locale.toUpperCase()} CV passes 1-page, ATS reading order, fonts, links, metadata, and no-phone checks`, async () => {
      const pdf = readFileSync(path.join(PUBLIC_CV_DIR, cvFileName(locale)));
      const info = await inspectPdf(pdf);

      assert.equal(info.pageCount, 1, "must fit on one A4 page");
      assert.equal(
        info.hasPhone,
        false,
        "public CV must never contain a phone number",
      );
      assert.equal(info.metadata.language, locale);
      assert.equal(info.metadata.title, `${profile.name} – CV`);
      assert.equal(info.metadata.author, profile.name);
      assert.ok(info.metadata.subject && info.metadata.subject.length > 0);
      assert.equal(info.metadata.isTagged, true, "PDF must be tagged");
      assert.equal(info.metadata.hasOutline, true, "PDF must have an outline");

      // Embedded self-hosted Source Sans 3 fonts.
      assert.ok(
        info.fonts.some((font) => /SourceSans3/i.test(font)),
        `expected embedded Source Sans 3 font, got: ${info.fonts.join(", ")}`,
      );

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

describe("CV variants", () => {
  for (const variant of variants)
    for (const locale of variant.languages) {
      test(`${variant.id} ${locale.toUpperCase()} fits on one page, with or without a phone number`, async () => {
        const pdf = await renderCv(variant, locale);
        assert.ok(pdf.toString("latin1").startsWith("%PDF-"), "not a PDF");
        const info = await inspectPdf(pdf);
        assert.equal(info.pageCount, 1, "should fit on one page");
        assert.equal(info.hasPhone, false, "no phone without details");

        const withPhone = await renderCv(variant, locale, { phone: fakePhone });
        const phoneInfo = await inspectPdf(withPhone);
        assert.equal(phoneInfo.pageCount, 1, "exceeds one page with phone");
        assert.ok(
          phoneInfo.links.includes(`tel:${fakePhone.replaceAll(" ", "")}`),
          "expected clickable tel: link when phone provided",
        );
      });
    }

  test("rendering identical inputs twice produces byte-identical PDFs", async () => {
    const published = variants.find((v) => v.publish);
    assert.ok(published);
    const first = await renderCv(published, "fr");
    const second = await renderCv(published, "fr");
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
  test("the example letter renders on one tagged page with embedded fonts and clickable links", async () => {
    const letter = loadLetterFile(path.join(EXAMPLES_DIR, "letter.example.md"));
    const pdf = await renderLetter(letter, variants, { phone: fakePhone });
    const info = await inspectPdf(pdf);
    assert.equal(info.pageCount, 1);
    assert.equal(info.metadata.isTagged, true);
    assert.equal(info.metadata.language, "fr");
    assert.ok(info.fonts.some((font) => /SourceSans3/i.test(font)));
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
  test("renders A4 landscape with tagged structure and embedded fonts", async () => {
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
    assert.equal(info.metadata.isTagged, true);
    assert.equal(info.metadata.language, "fr");
    assert.ok(info.fonts.some((font) => /SourceSans3/i.test(font)));
    assert.match(info.text, /Acme S\.A\./);
    assert.match(info.text, /Répartition par semaine/);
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
    for (const file of walk("packages/documents/src"))
      for (const spec of importsOf(file))
        assert.ok(
          !/(apps\/web|^@\/|@portfolio\/web)/.test(spec),
          `${file} depends on website code (${spec})`,
        );
  });
});
