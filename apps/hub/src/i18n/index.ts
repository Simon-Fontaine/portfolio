import type { HubLanguage } from "@portfolio/core";
import { en } from "./en";
import { fr } from "./fr";
import type { HubDictionary } from "./types";

export function getDictionary(lang: HubLanguage): HubDictionary {
  return lang === "en" ? en : fr;
}

export type { HubDictionary };
