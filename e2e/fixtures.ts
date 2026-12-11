/** Every test fails on a console error or warning, hydration ones included. */
import { expect, type Page, test as base } from "@playwright/test";

export { expect };

export const test = base.extend<{ problems: string[] }>({
  problems: [
    async ({ page }, use) => {
      const problems: string[] = [];
      page.on("console", (message) => {
        if (["error", "warning"].includes(message.type()))
          problems.push(message.text());
      });
      page.on("pageerror", (error) => problems.push(error.message));
      await use(problems);
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});

/** Scrolls through the page so that lazy images load. */
export async function readThrough(page: Page) {
  await page.evaluate(async () => {
    const frame = () => new Promise((done) => requestAnimationFrame(done));
    for (let y = 0; y < document.body.scrollHeight; y += innerHeight / 2) {
      scrollTo({ top: y, behavior: "instant" });
      await frame();
    }
  });
  await expect
    .poll(() =>
      page.evaluate(
        () => [...document.images].filter((i) => !i.naturalWidth).length,
      ),
    )
    .toBe(0);
}

export const overflow = (page: Page) =>
  page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );

/** The scripts have arrived and run: React is listening. */
export async function ready(page: Page) {
  await page.waitForLoadState("networkidle");
}

/** Records what moves after being shown, from the first paint on. */
export const watchShifts = (page: Page) =>
  page.addInitScript(() => {
    const moved: string[] = [];
    Object.assign(window, { moved });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const shift = entry as unknown as {
          value: number;
          hadRecentInput: boolean;
          sources: {
            node?: Node;
            previousRect: DOMRect;
            currentRect: DOMRect;
          }[];
        };
        if (shift.hadRecentInput || shift.value < 0.001) continue;
        const box = (r: DOMRect) =>
          [r.x, r.y, r.width, r.height].map(Math.round);
        for (const source of shift.sources)
          moved.push(
            `${source.node?.textContent?.slice(0, 40)} ${box(source.previousRect)} → ${box(source.currentRect)}`,
          );
      }
    }).observe({ type: "layout-shift", buffered: true });
  });

export const shifts = (page: Page) =>
  page.evaluate(() => (window as unknown as { moved: string[] }).moved);
