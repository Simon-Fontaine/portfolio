/**
 * Light or dark: the system's choice until the visitor makes their own, kept
 * under "theme". The script runs in <head>, before the first paint.
 */
declare global {
  interface Window {
    setTheme(dark: boolean): void;
  }
}

/** The page colours, as hex for the browser's own bars. */
const barColors = { light: "#fbf9f5", dark: "#161311" };

export const themeScript = `(() => {
  const root = document.documentElement;
  const system = matchMedia("(prefers-color-scheme: dark)");
  const stored = () => {
    try { return localStorage.getItem("theme"); } catch { return null; }
  };
  const apply = (dark) => {
    root.classList.toggle("dark", dark);
    let meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement("meta");
      meta.name = "theme-color";
      document.head.append(meta);
    }
    meta.content = dark ? "${barColors.dark}" : "${barColors.light}";
  };
  const choice = stored();
  apply(choice ? choice === "dark" : system.matches);
  system.addEventListener("change", () => {
    if (!stored()) apply(system.matches);
  });
  window.setTheme = (dark) => {
    try { localStorage.setItem("theme", dark ? "dark" : "light"); } catch {}
    apply(dark);
  };
})()`;
