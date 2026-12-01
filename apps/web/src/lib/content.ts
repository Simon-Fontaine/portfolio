import { type Locale, localize } from "@portfolio/content";
import { profile } from "@portfolio/content/master";
import { ui } from "@/content/ui";

/** All content (career data + interface text) resolved for one language. */
export function getContent(locale: Locale) {
  return {
    locale,
    profile: localize(profile, locale),
    t: localize(ui, locale),
  };
}

export type Content = ReturnType<typeof getContent>;
export type LocalizedProfile = Content["profile"];
export type UiText = Content["t"];
