/** The public CV, as printed into public/cv (`npm run cv`). */
import italic from "@fontsource/source-sans-3/files/source-sans-3-latin-400-italic.woff2?url";
import regular from "@fontsource/source-sans-3/files/source-sans-3-latin-400-normal.woff2?url";
import bold from "@fontsource/source-sans-3/files/source-sans-3-latin-700-normal.woff2?url";
import { createFileRoute, Link, ScriptOnce } from "@tanstack/react-router";
import { useEffect } from "react";

import { buttonClass } from "../../components/ui/button.ts";
import { ArrowDownBox, ArrowLeft, Paper } from "../../components/ui/glyphs.ts";
import { Icon } from "../../components/ui/icon.tsx";
import { textLink } from "../../components/ui/links.tsx";
import { ui } from "../../content/ui.ts";
import { CvPaper } from "../../cv/cv-paper.tsx";
import { resolveCv } from "../../cv/resolve.ts";
import { profile, site } from "../../lib/content.ts";
import type { Locale } from "../../lib/i18n.ts";
import { pageHead, preloadFont } from "../../lib/seo.ts";
import { cvPdf } from "../../lib/site.ts";

export const Route = createFileRoute("/$locale/cv")({
  head: ({ params }) => {
    const locale = params.locale as Locale;
    const head = pageHead({
      locale,
      path: "/cv",
      title: `${ui[locale].cv.title} | ${profile.name}`,
      description: ui[locale].cv.description,
      // The PDFs are kept out of search results; so is their preview.
      index: false,
    });
    // The sheet's own fonts, so its lines do not move once it shows.
    return {
      ...head,
      links: [...head.links, ...[regular, italic, bold].map(preloadFont)],
    };
  },
  component: Cv,
});

/**
 * The sheet stays blank until its own fonts are there, so that its lines never
 * move under the reader's eyes. Without scripts it simply shows.
 */
const awaitSheetFonts = `(() => {
  const root = document.documentElement;
  const show = () => root.classList.remove("sheet-loading");
  root.classList.add("sheet-loading");
  setTimeout(show, 3000);
  Promise.all(["400", "italic 400", "700"].map((font) =>
    document.fonts.load(font + ' 12px "Source Sans 3"'))).finally(show);
})()`;

/** While printing, the title is the PDF's file name. */
function usePrintTitle(title: string) {
  useEffect(() => {
    let previous = document.title;
    const before = () => {
      previous = document.title;
      document.title = title;
    };
    const after = () => {
      document.title = previous;
    };
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
    };
  }, [title]);
}

function Cv() {
  const locale = Route.useParams().locale as Locale;
  const t = ui[locale];
  const pdf = cvPdf(locale);
  usePrintTitle(pdf.replace(/^.*\/|\.pdf$/g, ""));

  return (
    // The sheet's own width, plus the margins around it.
    <div className="mx-auto w-full max-w-[calc(210mm+4rem)] px-5 py-8 sm:px-8 sm:py-14 print:p-0">
      <div data-chrome className="mb-8">
        <Link
          to="/$locale"
          params={{ locale }}
          className={`inline-flex items-center gap-2 py-1 text-meta text-ink-2 ${textLink}`}
        >
          <Icon glyph={ArrowLeft} className="size-4" />
          {t.errors.home}
        </Link>
        <h1 className="mt-4 text-4xl font-bold sm:text-5xl">{t.cv.title}</h1>
        <p className="mt-3 text-ink-2">{t.cv.description}</p>
        <div className="mt-6 flex flex-wrap gap-2">
          <a href={pdf} className={buttonClass("primary")}>
            <Icon glyph={Paper} />
            {t.cv.open}
          </a>
          <a href={pdf} download className={buttonClass("secondary")}>
            <Icon glyph={ArrowDownBox} />
            {t.cv.download}
          </a>
          <button
            type="button"
            onClick={() => window.print()}
            className={buttonClass("secondary")}
          >
            {t.cv.print}
          </button>
        </div>
      </div>
      <ScriptOnce>{awaitSheetFonts}</ScriptOnce>
      <div className="cv-frame">
        <CvPaper view={resolveCv(profile, site.cv, locale)} />
      </div>
    </div>
  );
}
