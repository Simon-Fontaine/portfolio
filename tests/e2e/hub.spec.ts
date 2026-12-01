/**
 * The hub end to end, on a temp database and a temp copy of the content:
 * profile → variant → application → tailored CV and letter → sent with frozen
 * PDFs → follow-up → Forem report → backup and restore.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, type Page, test } from "@playwright/test";

test.describe.configure({ mode: "serial" });

const contentDir = process.env.PORTFOLIO_CONTENT_DIR as string;
const readContent = (file: string) =>
  JSON.parse(readFileSync(path.join(contentDir, file), "utf8"));

async function saved(page: Page) {
  await expect(
    page.getByRole("status").filter({ hasText: "Enregistré" }).first(),
  ).toBeVisible({ timeout: 15_000 });
}

let applicationUrl = "";
let backup: Buffer;

test("the master profile is edited with forms and written to the content file", async ({
  page,
}) => {
  await page.goto("/documents/profile");
  await expect(
    page.getByRole("heading", { name: "Profil", level: 1 }),
  ).toBeVisible();
  const headlineFr = page
    .getByRole("group", { name: "Titre (sous le nom)" })
    .getByRole("textbox")
    .first();
  await headlineFr.fill("Informaticien junior | Développement et données");
  await saved(page);
  expect(readContent("profile.json").headline.fr).toBe(
    "Informaticien junior | Développement et données",
  );
  // The public CV preview follows the edit.
  await expect(
    page.locator(".print-document").getByText("Développement et données"),
  ).toBeVisible();
});

test("a CV variant is duplicated, renamed and trimmed", async ({ page }) => {
  await page.goto("/documents/variants/generic");
  await page.getByRole("button", { name: "Dupliquer" }).click();
  await page.waitForURL(/\/documents\/variants\/generic-2$/);
  const name = page.getByLabel("Nom de la variante");
  await name.fill("Données");
  await page
    .getByRole("button", { name: "Retirer Réseau d'entreprise" })
    .click();
  await saved(page);
  const variant = readContent("cv-variants.json").find(
    (v: { id: string }) => v.id === "generic-2",
  );
  expect(variant.name).toBe("Données");
  expect(variant.publish).toBe(false);
  const projects = variant.sections.find(
    (s: { id: string }) => s.id === "projects",
  );
  expect(projects.entries.map((e: { id: string }) => e.id)).toEqual([
    "scrimflow",
  ]);
  await expect(page.getByTestId("page-fit")).toContainText(
    "Tient sur une page",
  );
});

test("found an offer → tailored CV and letter → marked as sent with frozen originals", async ({
  page,
}) => {
  await page.goto("/");
  await page.keyboard.press("n");
  const dialog = page.getByRole("dialog", { name: "Nouvelle candidature" });
  await dialog.getByLabel("Entreprise").fill("Acme");
  await dialog.getByLabel("Poste").fill("Développeur junior");
  await dialog.getByLabel("Lieu").fill("Bruxelles");
  await dialog.getByLabel("Canal").selectOption("LinkedIn");
  await dialog.getByRole("button", { name: "Créer" }).click();
  await page.waitForURL(/\/applications\/\d+$/);
  applicationUrl = page.url();
  await expect(
    page.getByRole("button", { name: "Marquer comme envoyée" }),
  ).toBeVisible();

  // Tailored CV from the new variant, with one reworded bullet.
  await page.getByLabel("Variante de CV").selectOption("generic-2");
  await page.getByRole("button", { name: "Préparer le CV" }).click();
  await page.waitForURL(/\/documents\/\d+$/);
  await page
    .getByRole("button", { name: /Scrimflow/ })
    .first()
    .click();
  await page.getByRole("button", { name: "Reformuler" }).first().click();
  const reworded = page
    .getByRole("group", { name: "Reformulée" })
    .getByRole("textbox")
    .first();
  await reworded.fill("Conception de la base de données et de l'API.");
  await saved(page);
  await expect(
    page.getByText(/Différences avec « Données » : 1/),
  ).toBeVisible();
  await expect(
    page
      .locator(".print-document")
      .getByText("Conception de la base de données et de l'API."),
  ).toBeVisible();
  await page.goto(applicationUrl);

  // Letter pre-filled from the application.
  await page.getByRole("button", { name: "Préparer la lettre" }).click();
  await page.waitForURL(/\/documents\/\d+$/);
  await expect(page.getByLabel("Objet")).toHaveValue(
    "Candidature au poste de Développeur junior",
  );
  await expect(page.getByLabel("Entreprise")).toHaveValue("Acme");
  await page
    .getByLabel("Paragraphe 1")
    .fill("Diplômé de l'EPHEC, je souhaite rejoindre votre équipe.");
  await saved(page);
  await expect(page.getByTestId("page-fit")).toContainText(
    "Tient sur une page",
  );
  await page.goto(applicationUrl);

  // Send: both PDFs are frozen as originals and the documents are locked.
  await page.getByRole("button", { name: "Marquer comme envoyée" }).click();
  await page
    .getByRole("dialog", { name: "Marquer comme envoyée" })
    .getByRole("button", { name: "Confirmer l'envoi" })
    .click();
  await expect(page.getByText("Original envoyé")).toHaveCount(2, {
    timeout: 30_000,
  });
  await expect(
    page.getByRole("button", { name: "Ajouter au suivi" }),
  ).toBeVisible();
  const pdfLink = page.getByRole("link", { name: "PDF" }).first();
  const response = await page.request.get(
    (await pdfLink.getAttribute("href")) as string,
  );
  expect(response.headers()["content-type"]).toBe("application/pdf");
  expect((await response.body()).subarray(0, 5).toString()).toBe("%PDF-");
  await page.getByRole("link", { name: /Simon_Fontaine_LM_Acme/ }).click();
  await expect(
    page.getByText("Envoyée : c'est la version figée."),
  ).toBeVisible();
  await expect(page.getByLabel("Paragraphe 1")).toBeDisabled();
});

test("a follow-up moves the status, and the Forem report excludes drafts and private notes", async ({
  page,
}) => {
  await page.goto(applicationUrl);
  await page.getByLabel("Type d'événement").selectOption("interview");
  await page.getByLabel("Heure").fill("14h30");
  await page.getByLabel("Note", { exact: true }).fill("Entretien RH en visio");
  await page.getByRole("button", { name: "Ajouter", exact: true }).click();
  await expect(page.getByText("Entretien RH en visio")).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Statut" })).toHaveValue(
    "in_progress",
  );
  await page
    .getByRole("textbox", { name: "Notes privées" })
    .fill("NOTE-PRIVEE-SECRETE");
  await saved(page);

  // A draft that must not appear in the report.
  await page.keyboard.press("Escape");
  await page.locator("body").click();
  await page.keyboard.press("n");
  const dialog = page.getByRole("dialog", { name: "Nouvelle candidature" });
  await dialog.getByLabel("Entreprise").fill("BrouillonCorp");
  await dialog.getByRole("button", { name: "Créer" }).click();
  await page.waitForURL(
    (url) =>
      url.href !== applicationUrl && /\/applications\/\d+$/.test(url.pathname),
  );

  await page.goto("/forem?from=01/01/2026&to=31/12/2026");
  const report = page.locator(".print-document");
  await expect(report.getByText("Acme")).toBeVisible();
  await expect(report).toContainText("(14:30) : Entretien");
  await expect(report).not.toContainText("BrouillonCorp");
  await expect(report).not.toContainText("NOTE-PRIVEE-SECRETE");
  const pdf = await page.request.get(
    "/api/forem?format=pdf&from=2026-01-01&to=2026-12-31",
  );
  expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");
  const xlsx = await page.request.get(
    "/api/forem?format=xlsx&from=2026-01-01&to=2026-12-31",
  );
  expect((await xlsx.body()).subarray(0, 2).toString()).toBe("PK");
});

test("an upload of a forbidden type is refused", async ({ page }) => {
  await page.goto(applicationUrl);
  await page.getByRole("button", { name: "+ Preuve" }).click();
  await page.getByLabel("Fichier", { exact: true }).setInputFiles({
    name: "virus.exe",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("MZ"),
  });
  await page
    .getByRole("button", { name: "Ajouter", exact: true })
    .last()
    .click();
  await expect(page.getByText(/Type de fichier refusé/)).toBeVisible();
});

test("a backup is downloaded and restored", async ({ page }) => {
  const res = await page.request.get("/api/backup");
  expect(res.ok()).toBe(true);
  backup = await res.body();
  expect(backup.subarray(0, 15).toString()).toBe("SQLite format 3");

  await page.goto("/");
  await page.keyboard.press("n");
  const dialog = page.getByRole("dialog", { name: "Nouvelle candidature" });
  await dialog.getByLabel("Entreprise").fill("ApresSauvegarde");
  await dialog.getByRole("button", { name: "Créer" }).click();
  await page.waitForURL(/\/applications\/\d+$/);

  await page.goto("/settings");
  await page.getByLabel("Fichier de sauvegarde").setInputFiles({
    name: "hub.sqlite",
    mimeType: "application/octet-stream",
    buffer: backup,
  });
  await page
    .getByRole("checkbox", { name: /Remplacer toutes les données/ })
    .check();
  await page.getByRole("button", { name: "Restaurer" }).click();
  await expect(page.getByText(/Restauré :/)).toBeVisible({ timeout: 20_000 });
  await page.goto("/applications");
  await page.getByRole("tab", { name: /Toutes/ }).click();
  await expect(page.getByText("Acme")).toBeVisible();
  await expect(page.getByText("ApresSauvegarde")).toHaveCount(0);
});
