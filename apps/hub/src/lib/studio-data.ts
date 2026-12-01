import { localize } from "@portfolio/content";
import { profile } from "@portfolio/content/master";
import type {
  LocalizedProfile,
  PrivateDetails,
} from "@portfolio/documents/engine/types";
import {
  applyVariant,
  loadVariants,
} from "@portfolio/documents/engine/variant";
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
  const variants = loadVariants().map((v) => {
    const narrowed = applyVariant(profile, v);
    return {
      id: v.id,
      name: v.name,
      publish: v.publish,
      languages: v.languages,
      fr: localize(narrowed, "fr"),
      en: localize(narrowed, "en"),
    };
  });

  return {
    variants,
    privateDetails: getPrivateDetails(),
  };
}
