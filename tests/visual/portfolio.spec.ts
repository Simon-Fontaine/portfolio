import { expect, test } from "@playwright/test";

const routes = [
  { slug: "fr", path: "/fr" },
  { slug: "en", path: "/en" },
  { slug: "fr-privacy", path: "/fr/privacy" },
] as const;

const viewports = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "mobile", width: 390, height: 844 },
] as const;

const themes = ["light", "dark"] as const;

for (const route of routes) {
  for (const viewport of viewports) {
    for (const theme of themes) {
      test(`portfolio ${route.slug} · ${viewport.name} · ${theme}`, async ({
        page,
      }) => {
        await page.setViewportSize({
          width: viewport.width,
          height: viewport.height,
        });
        await page.emulateMedia({
          colorScheme: theme,
          reducedMotion: "reduce",
        });
        await page.addInitScript((mode) => {
          localStorage.setItem("theme", mode);
        }, theme);

        await page.goto(route.path, { waitUntil: "networkidle" });
        await page.evaluate(async () => {
          await document.fonts.ready;
          const images = Array.from(document.images);
          await Promise.all(
            images.map((img) => {
              img.loading = "eager";
              if (img.complete) return Promise.resolve();
              return new Promise<void>((resolve) => {
                img.addEventListener("load", () => resolve(), { once: true });
                img.addEventListener("error", () => resolve(), { once: true });
              });
            }),
          );
        });

        await expect(page).toHaveScreenshot(
          `${route.slug}-${viewport.name}-${theme}.png`,
          { fullPage: true },
        );
      });
    }
  }
}
