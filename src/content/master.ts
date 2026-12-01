/**
 * The master profile: everything true about Simon, in `profile.json`.
 *
 * That file is the single source of truth for this website and every CV. It
 * is edited in the private hub (`npm run hub`, page "Profil"), which also
 * checks it before saving. It holds public information only.
 */
import data from "./profile.json";
import type { Profile } from "./types";

export const profile = data as unknown as Profile;

/** The name as used in file names: "Simon_Fontaine". */
export const fileStem = profile.name.replace(/\s+/g, "_");
