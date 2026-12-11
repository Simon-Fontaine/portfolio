/** The site's address and its pages. Also read by the build configuration. */
import { locales } from "./i18n.ts";

export const siteOrigin = "https://www.simonfontaine.com";

const paths = ["", "/cv", "/privacy"];

/** Every page that is written to a file at build time. */
export const prerenderedPages = locales.flatMap((locale) =>
  paths.map((path) => ({ path: `/${locale}${path}` })),
);

export const cvPdf = (locale: string) =>
  `/cv/Simon_Fontaine_CV_${locale.toUpperCase()}.pdf`;
