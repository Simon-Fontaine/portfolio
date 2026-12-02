/**
 * The visitor's choice about analytics. It is kept in their browser (local
 * storage, no cookie). Until they choose, nothing is measured, and a browser
 * that sends Global Privacy Control counts as a refusal.
 */
export const CONSENT_KEY = "analytics-consent";

/** Event that shows the choice again (the footer link). */
export const CONSENT_OPEN = "consent:open";

export type Choice = "granted" | "denied";

// Used only when local storage is blocked: the choice then lasts for this page.
let unsaved: Choice | null = null;

/** The visitor's own choice, read fresh so a change in another tab counts too. */
export function readChoice(): Choice | null {
  try {
    const value = localStorage.getItem(CONSENT_KEY);
    return value === "granted" || value === "denied" ? value : null;
  } catch {
    return unsaved;
  }
}

export function saveChoice(choice: Choice) {
  unsaved = choice;
  try {
    localStorage.setItem(CONSENT_KEY, choice);
  } catch {
    // Storage blocked (private mode, settings): keep it for this page only.
  }
}

export function sendsGpc() {
  return (
    (navigator as Navigator & { globalPrivacyControl?: boolean })
      .globalPrivacyControl === true
  );
}

/** What applies now: the visitor's choice, else a refusal under GPC, else nothing yet. */
export function currentChoice(): Choice | null {
  return readChoice() ?? (sendsGpc() ? "denied" : null);
}
