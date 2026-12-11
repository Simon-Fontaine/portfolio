/** The CV sheet, on screen and on paper. */
import { readPdf } from "../scripts/pdf.ts";
import { locales } from "../src/lib/i18n.ts";
import { cvPdf } from "../src/lib/site.ts";
import { expect, ready, test } from "./fixtures.ts";

for (const locale of locales) {
  test(`the ${locale} sheet fits the screen`, async ({ page, viewport }) => {
    await page.goto(`/${locale}/cv`);
    const sheet = (await page.locator(".paper").boundingBox())!;
    expect(sheet.x).toBeGreaterThanOrEqual(0);
    expect(sheet.x + sheet.width).toBeLessThanOrEqual(viewport!.width);
    // Centred, with the same room on both sides.
    expect(
      Math.abs(sheet.x - (viewport!.width - sheet.x - sheet.width)),
    ).toBeLessThan(2);
  });

  test(`the ${locale} CV prints as published`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop");
    // Paper stays white whatever the screen's theme.
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto(`/${locale}/cv`);
    await ready(page);
    await page.emulateMedia({ media: "print", colorScheme: "dark" });
    await expect(page.getByRole("banner")).toBeHidden();
    await expect(page.getByRole("contentinfo")).toBeHidden();
    await expect(page.locator("body")).toHaveCSS(
      "background-color",
      "rgb(255, 255, 255)",
    );
    await page.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
    await page.evaluate(() => document.fonts.ready.then(() => true));

    const path = testInfo.outputPath("cv.pdf");
    await page.pdf({ path, preferCSSPageSize: true, printBackground: true });
    const printed = await readPdf(path);
    const published = await readPdf(
      new URL(`../public${cvPdf(locale)}`, import.meta.url),
    );

    expect(printed.pages).toBe(1);
    expect(printed.size).toEqual([210, 297]);
    expect(printed.title).toBe(`Simon_Fontaine_CV_${locale.toUpperCase()}`);
    expect(printed.text).toBe(published.text);
    expect(printed.links).toEqual(published.links);
    expect(printed.links).toContain("mailto:simon.fontaine@live.com");
  });
}
