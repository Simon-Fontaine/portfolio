import { localize, resolveCv } from "@portfolio/content";
import { loadCvVariants, loadProfile } from "@portfolio/content/master";
import type {
  LocalizedProfile,
  PrivateDetails,
} from "@/documents/engine/types";
import { getPrivateDetails } from "./db";

export interface StudioVariantOption {
  id: string;
  name: string;
  publish: boolean;
  languages: ("fr" | "en")[];
  fr: LocalizedProfile;
  en: LocalizedProfile;
}

export interface StudioCatalog {
  variants: StudioVariantOption[];
  privateDetails: PrivateDetails;
}

export function getStudioCatalog(): StudioCatalog {
  const master = loadProfile();
  const variants = loadCvVariants(master).map((v) => {
    const narrowed = resolveCv(master, v).profile;
    return {
      id: v.id,
      name: v.fileName,
      publish: v.publish,
      languages: ["fr", "en"] as ("fr" | "en")[],
      fr: localize(narrowed, "fr"),
      en: localize(narrowed, "en"),
    };
  });
  return { variants, privateDetails: getPrivateDetails() };
}
