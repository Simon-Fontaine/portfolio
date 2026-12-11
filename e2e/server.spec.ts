/** What the server answers: redirects, headers and what search engines read. */
import { expect, test } from "./fixtures.ts";

// The answers do not depend on the screen.
test.beforeEach(({ viewport }) => {
  test.skip(viewport?.width !== 1280);
});

for (const [header, locale] of [
  ["en-GB,en;q=0.9", "en"],
  ["nl-BE,fr;q=0.8", "fr"],
  ["de", "fr"],
]) {
  test(`/ sends "${header}" to /${locale}`, async ({ request }) => {
    const response = await request.get("/?ref=cv", {
      headers: { "accept-language": header },
      maxRedirects: 0,
    });
    expect(response.status()).toBe(307);
    expect(response.headers().location).toBe(`/${locale}?ref=cv`);
    expect(response.headers().vary).toContain("Accept-Language");
  });
}

test("pages carry the security headers", async ({ request }) => {
  for (const path of ["/fr", "/en/cv", "/en/nothing"]) {
    const headers = (await request.get(path)).headers();
    expect(headers["content-security-policy"]).toContain("default-src 'self'");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["cache-control"]).toContain("no-transform");
  }
});

test("assets are kept for good", async ({ request }) => {
  const html = await (await request.get("/en")).text();
  const stylesheet = /\/assets\/[^"]+\.css/.exec(html)?.[0];
  const response = await request.get(stylesheet!);
  expect(response.headers()["cache-control"]).toContain("immutable");
});

test("the CV PDFs are served, out of search results", async ({ request }) => {
  for (const locale of ["fr", "en"]) {
    const response = await request.get(`/api/cv/${locale}`);
    expect(response.url()).toContain(
      `/cv/Simon_Fontaine_CV_${locale.toUpperCase()}.pdf`,
    );
    expect(response.headers()["content-type"]).toBe("application/pdf");
    expect(response.headers()["x-robots-tag"]).toContain("noindex");
  }
});

test("each page describes itself", async ({ page, request }) => {
  await page.goto("/en");
  const head = page.locator("head");
  await expect(head.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    "https://www.simonfontaine.com/en",
  );
  await expect(head.locator('link[rel="alternate"]')).toHaveCount(3);
  await expect(head.locator('meta[name="description"]')).toHaveCount(1);
  const data = await head
    .locator('script[type="application/ld+json"]')
    .textContent();
  expect(JSON.parse(data!)).toMatchObject({
    "@type": "Person",
    name: "Simon Fontaine",
  });
  const image = await head
    .locator('meta[property="og:image"]')
    .getAttribute("content");
  const preview = await request.get(new URL(image!).pathname);
  expect(preview.headers()["content-type"]).toBe("image/png");

  await page.goto("/en/cv");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    "content",
    "noindex, follow",
  );
});

test("search engines get a sitemap", async ({ request }) => {
  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect([...sitemap.matchAll(/<loc>/g)]).toHaveLength(4);
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toContain("/sitemap.xml");
});
