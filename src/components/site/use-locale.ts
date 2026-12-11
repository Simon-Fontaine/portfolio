import { useRouterState } from "@tanstack/react-router";

import { defaultLocale, isLocale, type Locale } from "../../lib/i18n.ts";

/** The language of the address, the default one for unknown addresses. */
export function useLocale(): Locale {
  const first = useRouterState({
    select: (state) => state.location.pathname.split("/")[1],
  });
  return isLocale(first) ? first : defaultLocale;
}
