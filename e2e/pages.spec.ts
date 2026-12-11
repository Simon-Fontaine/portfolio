/** Every page, in both languages and both themes, at each screen size. */
import { locales } from "../src/lib/i18n.ts";
import {
  expect,
  overflow,
  readThrough,
  ready,
  shifts,
  test,
  watchShifts,
} from "./fixtures.ts";

const paths = ["", "/cv", "/privacy"];

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(colorScheme, () => {
    test.use({ colorScheme });

    for (const locale of locales) {
      for (const path of paths) {
        test(`/${locale}${path} holds together`, async ({ page }) => {
          await watchShifts(page);

          const response = await page.goto(`/${locale}${path}`);
          expect(response?.status()).toBe(200);
          await ready(page);

          const html = page.locator("html");
          await expect(html).toHaveAttribute("lang", locale);
          await expect(html).toHaveClass(colorScheme === "dark" ? "dark" : "");
          await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
          expect(await overflow(page)).toBe(0);

          await readThrough(page);
          expect(await overflow(page)).toBe(0);
          // Nothing jumps once shown (CLS 0).
          expect(await shifts(page)).toEqual([]);
        });
      }
    }
  });
}

// Fonts that arrive after the page must not push anything around.
for (const path of paths) {
  test(`late fonts move nothing on /en${path}`, async ({ page }) => {
    await watchShifts(page);
    await page.route("**/*.woff2", async (route) => {
      await new Promise((done) => setTimeout(done, 600));
      await route.continue();
    });
    await page.goto(`/en${path}`);
    await ready(page);
    await page.evaluate(() => document.fonts.ready.then(() => true));
    if (path === "/cv") await expect(page.locator(".paper")).toBeVisible();
    expect(await shifts(page)).toEqual([]);
  });
}
