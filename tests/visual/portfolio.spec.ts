import { expect, type Page, test } from "@playwright/test";

type Theme = "light" | "dark";

async function preparePage(
  page: Page,
  path: string,
  viewport: { width: number; height: number },
  theme: Theme,
  media: "screen" | "print" = "screen",
) {
  await page.setViewportSize(viewport);
  await page.emulateMedia({
    colorScheme: theme,
    reducedMotion: "reduce",
    media,
  });
  await page.addInitScript((mode) => {
    localStorage.setItem("theme", mode);
  }, theme);
  await page.goto(path, { waitUntil: "networkidle" });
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
}

async function tabUntilFocused(page: Page, selector: string, maxTabs = 25) {
  for (let i = 0; i < maxTabs; i++) {
    await page.keyboard.press("Tab");
    const matched = await page.evaluate((sel) => {
      const target = document.querySelector(sel);
      return Boolean(target && document.activeElement === target);
    }, selector);
    if (matched) return;
  }
  throw new Error(
    `Could not reach ${selector} with keyboard Tab within ${maxTabs} presses`,
  );
}

const themes: readonly Theme[] = ["light", "dark"];

const homeViewports = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "laptop", width: 1024, height: 768 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "mobile", width: 390, height: 844 },
] as const;

const privacyViewports = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "mobile", width: 390, height: 844 },
] as const;

// 1. Main portfolio pages across desktop, laptop, tablet, and mobile × light/dark.
for (const route of [
  { slug: "fr", path: "/fr" },
  { slug: "en", path: "/en" },
] as const) {
  for (const viewport of homeViewports) {
    for (const theme of themes) {
      test(`portfolio ${route.slug} · ${viewport.name} · ${theme}`, async ({
        page,
      }) => {
        await preparePage(page, route.path, viewport, theme);
        await expect(page).toHaveScreenshot(
          `${route.slug}-${viewport.name}-${theme}.png`,
          { fullPage: true },
        );
      });
    }
  }
}

// 2. Privacy pages in both locales across desktop & mobile × light/dark.
for (const route of [
  { slug: "fr-privacy", path: "/fr/privacy" },
  { slug: "en-privacy", path: "/en/privacy" },
] as const) {
  for (const viewport of privacyViewports) {
    for (const theme of themes) {
      test(`portfolio ${route.slug} · ${viewport.name} · ${theme}`, async ({
        page,
      }) => {
        await preparePage(page, route.path, viewport, theme);
        await expect(page).toHaveScreenshot(
          `${route.slug}-${viewport.name}-${theme}.png`,
          { fullPage: true },
        );
      });
    }
  }
}

// 3. 404 pages in both locales × light/dark.
for (const route of [
  { slug: "fr-404", path: "/fr/does-not-exist" },
  { slug: "en-404", path: "/en/does-not-exist" },
] as const) {
  for (const theme of themes) {
    test(`portfolio ${route.slug} · desktop · ${theme}`, async ({ page }) => {
      await preparePage(page, route.path, { width: 1440, height: 900 }, theme);
      await expect(page).toHaveScreenshot(
        `${route.slug}-desktop-${theme}.png`,
        { fullPage: true },
      );
    });
  }
}

// 4. Mobile menu dialog open state × light/dark.
for (const theme of themes) {
  test(`portfolio fr · mobile menu open · ${theme}`, async ({ page }) => {
    await preparePage(page, "/fr", { width: 390, height: 844 }, theme);
    await page.locator('header button[aria-haspopup="dialog"]').click();
    await expect(page.locator("dialog[open]")).toBeVisible();
    await expect(page).toHaveScreenshot(`fr-mobile-menu-${theme}.png`);
  });
}

// 5. Keyboard focus-visible states on primary interactive elements × light/dark.
const focusTargets = [
  {
    name: "nav",
    selector: 'aside nav a[href="/fr#top"]',
    region: "aside",
  },
  {
    name: "rail-cv",
    selector: "aside a[download]",
    region: "aside",
  },
  {
    name: "lang-switch",
    selector: 'aside a[hreflang="en"]',
    region: "aside",
  },
  {
    name: "theme-toggle",
    selector: "aside button[aria-label]",
    region: "aside",
  },
  {
    name: "hero-cv",
    selector: "main a[download]",
    region: "main section#top",
  },
] as const;

for (const target of focusTargets) {
  for (const theme of themes) {
    test(`portfolio focus-visible · ${target.name} · ${theme}`, async ({
      page,
    }) => {
      await preparePage(page, "/fr", { width: 1440, height: 900 }, theme);
      await tabUntilFocused(page, target.selector);
      await expect(page.locator(target.region)).toHaveScreenshot(
        `focus-${target.name}-${theme}.png`,
      );
    });
  }
}

// 6. Print media stylesheet snapshot.
test("portfolio fr · print media", async ({ page }) => {
  await preparePage(
    page,
    "/fr",
    { width: 794, height: 1123 },
    "light",
    "print",
  );
  await expect(page).toHaveScreenshot("fr-print.png", { fullPage: true });
});
