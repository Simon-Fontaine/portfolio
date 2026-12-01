import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const routes = ["/fr", "/en", "/fr/privacy", "/en/privacy"] as const;
const themes = ["light", "dark"] as const;

for (const route of routes) {
  for (const theme of themes) {
    test(`axe a11y ${route} · ${theme} has zero serious/critical violations`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.emulateMedia({
        colorScheme: theme,
        reducedMotion: "reduce",
      });
      await page.addInitScript((mode) => {
        localStorage.setItem("theme", mode);
      }, theme);
      await page.goto(route, { waitUntil: "networkidle" });
      await page.evaluate(() => document.fonts.ready);

      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();

      const blocking = results.violations.filter(
        (v) => v.impact === "serious" || v.impact === "critical",
      );
      expect(
        blocking,
        blocking
          .map(
            (v) =>
              `[${v.impact}] ${v.id}: ${v.help} (${v.nodes.length} nodes: ${v.nodes
                .slice(0, 2)
                .map((n) => n.target.join(" "))
                .join(", ")})`,
          )
          .join("\n"),
      ).toEqual([]);
    });
  }
}
