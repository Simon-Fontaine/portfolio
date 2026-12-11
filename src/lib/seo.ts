/** Each page's <head>: title, description, social card and languages. */
import { say } from "../cv/text.ts";
import { entries, headline, profile, skillGroups } from "./content.ts";
import { defaultLocale, type Locale, localeInfo, otherLocale } from "./i18n.ts";
import { siteOrigin } from "./site.ts";

/** A font the page needs at once, fetched before the stylesheet asks. */
export const preloadFont = (href: string) => ({
  rel: "preload",
  as: "font",
  type: "font/woff2",
  href,
  crossOrigin: "anonymous" as const,
});

export function pageHead({
  locale,
  path = "",
  title,
  description,
  index = true,
}: {
  locale: Locale;
  /** After the language: "", "/cv", "/privacy". */
  path?: string;
  title: string;
  description: string;
  index?: boolean;
}) {
  const url = (l: Locale) => `${siteOrigin}/${l}${path}`;
  const image = `${siteOrigin}/og/${locale}.png`;
  const property = (name: string, content: string) => ({
    property: name,
    content,
  });
  return {
    meta: [
      { title },
      { name: "description", content: description },
      ...(index ? [] : [{ name: "robots", content: "noindex, follow" }]),
      property("og:type", "website"),
      property("og:site_name", profile.name),
      property("og:title", title),
      property("og:description", description),
      property("og:url", url(locale)),
      property("og:image", image),
      property("og:image:width", "1200"),
      property("og:image:height", "630"),
      property("og:locale", localeInfo[locale].ogLocale),
      property("og:locale:alternate", localeInfo[otherLocale(locale)].ogLocale),
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      { rel: "canonical", href: url(locale) },
      { rel: "alternate", hrefLang: "fr", href: url("fr") },
      { rel: "alternate", hrefLang: "en", href: url("en") },
      { rel: "alternate", hrefLang: "x-default", href: url(defaultLocale) },
    ],
  };
}

/** schema.org Person, for search engines. */
export function personJsonLd(locale: Locale) {
  const { contact } = profile;
  const data = {
    "@context": "https://schema.org",
    "@type": "Person",
    name: profile.name,
    jobTitle: headline(locale).role,
    description: say(profile.summary, locale),
    url: `${siteOrigin}/${locale}`,
    email: `mailto:${contact.email}`,
    address: {
      "@type": "PostalAddress",
      addressLocality: say(contact.location.city, locale),
      addressCountry: say(contact.location.country, locale),
    },
    sameAs: contact.links.map((link) => link.url),
    alumniOf: entries("education")
      .slice(0, 2)
      .map((school) => ({
        "@type": "EducationalOrganization",
        name: say(school.subtitle, locale),
        url: school.url,
      })),
    knowsAbout: skillGroups()
      .filter((group) => group.id !== "languages")
      .flatMap((group) => group.items.map((item) => say(item, locale))),
  };
  return {
    type: "application/ld+json",
    // "<" is escaped so the data can never close its <script>.
    children: JSON.stringify(data).replaceAll("<", "\\u003c"),
  };
}
