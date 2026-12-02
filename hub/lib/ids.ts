/** Short random ids (also used in the browser: 127.0.0.1 is a secure context). */
export function newId() {
  return crypto.randomUUID().replace(/-/g, "").slice(0, 10);
}
