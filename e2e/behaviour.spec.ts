/** Theme, language, navigation and the states in between. */
import { ui } from "../src/content/ui.ts";
import { expect, overflow, ready, test } from "./fixtures.ts";

const t = ui.en;

test("a chosen theme is set before any of the app runs", async ({
  page,
  problems,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.addInitScript(() => localStorage.setItem("theme", "dark"));
  // Only the HTML, its inline script and the styles.
  await page.route("**/assets/*.js", (route) => route.abort());
  await page.goto("/en");
  await expect(page.locator("html")).toHaveClass("dark");
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute(
    "content",
    "#161311",
  );
  // The blocked bundle is the only complaint expected.
  problems.length = 0;
});

test("the theme switches and stays", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/en");
  await ready(page);
  await page.getByRole("button", { name: t.nav.theme }).click();
  await expect(page.locator("html")).toHaveClass("dark");
  await page.reload();
  await expect(page.locator("html")).toHaveClass("dark");
});

test("the other language opens on the same section", async ({ page }) => {
  await page.goto("/fr#experience");
  await ready(page);
  // Past the smooth scroll: the section sits under the top bar.
  const top = () =>
    page
      .locator("#experience")
      .evaluate((section) => section.getBoundingClientRect().top);
  await expect.poll(top).toBeLessThan(100);
  await page.getByRole("link", { name: ui.fr.nav.language }).click();
  await expect(page).toHaveURL("/en#experience");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator("#experience")).toBeInViewport();
});

test("the sections can be reached from the top bar", async ({
  page,
  viewport,
}) => {
  await page.goto("/en");
  await ready(page);
  const menu = page.locator("#menu");
  if (viewport!.width < 1024) {
    await page.getByRole("button", { name: t.nav.open }).click();
    await expect(menu).toBeVisible();
    await menu.getByRole("link", { name: t.nav.skills }).click();
    await expect(menu).toBeHidden();
  } else {
    await page
      .getByRole("banner")
      .getByRole("link", { name: t.nav.skills })
      .click();
  }
  await expect(page).toHaveURL("/en#skills");
  await expect(
    page.getByRole("heading", { name: t.sections.skills }),
  ).toBeInViewport();
});

test("the CV opens without reloading, and back returns", async ({ page }) => {
  await page.goto("/en");
  await ready(page);
  await page.evaluate(() => Object.assign(window, { sameDocument: true }));
  await page.getByRole("link", { name: t.actions.viewCv }).first().click();
  await expect(page).toHaveURL("/en/cv");
  await expect(page).toHaveTitle(`${t.cv.title} | Simon Fontaine`);
  await page.goBack();
  await expect(page).toHaveURL("/en");
  expect(await page.evaluate(() => "sameDocument" in window)).toBe(true);
});

test("the e-mail address can be copied", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/en");
  await ready(page);
  await page.getByRole("button", { name: t.actions.copy }).click();
  await expect(page.locator("[aria-live]")).toHaveText(t.actions.copied);
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
    "@",
  );
});

test("a project's details unfold", async ({ page }) => {
  await page.goto("/en");
  await ready(page);
  const details = page.locator("details").first();
  await expect(details.getByRole("listitem").first()).toBeHidden();
  await details.locator("summary").click();
  await expect(details.getByRole("listitem").first()).toBeVisible();
});

test("reduced motion stops smooth scrolling", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/en");
  const behaviour = await page
    .locator("html")
    .evaluate((html) => getComputedStyle(html).scrollBehavior);
  expect(behaviour).toBe("auto");
});

test("a missing picture leaves its place and says so", async ({
  page,
  problems,
}) => {
  await page.route("**/images/**", (route) => route.abort());
  await page.goto("/en");
  await ready(page);
  const note = page.getByText(t.labels.imageMissing).first();
  await note.scrollIntoViewIfNeeded();
  await expect(note).toBeVisible();
  expect(await overflow(page)).toBe(0);
  problems.length = 0;
});

for (const path of ["/en/nothing", "/en/cv/nothing", "/nothing"]) {
  test(`${path} is a page not found`, async ({ page, problems }) => {
    const response = await page.goto(path);
    expect(response?.status()).toBe(404);
    const text = path.startsWith("/en") ? t : ui.fr;
    await expect(
      page.getByRole("heading", { name: text.errors.notFoundTitle }),
    ).toBeVisible();
    await ready(page);
    // The browser reports the 404 itself.
    expect(
      problems.filter((problem) => !problem.includes("status of 404")),
    ).toEqual([]);
    problems.length = 0;
  });
}
