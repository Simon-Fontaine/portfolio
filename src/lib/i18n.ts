/** The first language is the default, for visitors who ask for neither. */
export const locales = ["fr", "en"] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "fr";

export const localeInfo: Record<Locale, { name: string; ogLocale: string }> = {
  fr: { name: "Français", ogLocale: "fr_BE" },
  en: { name: "English", ogLocale: "en_GB" },
};

export function isLocale(value: unknown): value is Locale {
  return locales.some((locale) => locale === value);
}

export const otherLocale = (locale: Locale): Locale =>
  locale === "fr" ? "en" : "fr";

/** The best language for an `Accept-Language` header, by its quality values. */
export function negotiateLocale(header: string | null): Locale {
  const ranked = (header ?? "")
    .split(",")
    .map((part) => {
      const [tag = "", ...params] = part.trim().split(";");
      const q = params.find((param) => param.trim().startsWith("q="));
      return {
        language: tag.toLowerCase().split("-")[0],
        quality: q ? Number(q.trim().slice(2)) : 1,
      };
    })
    .filter((entry) => entry.quality > 0)
    .toSorted((a, b) => b.quality - a.quality);
  return ranked.map((e) => e.language).find(isLocale) ?? defaultLocale;
}
