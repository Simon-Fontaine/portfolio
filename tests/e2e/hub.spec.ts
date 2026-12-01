import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { readZip } from "../../apps/hub/src/server";

let acmeAppUrl = "";

function buildSampleEml(pdfPayload: Buffer): Buffer {
  const boundary = "----=_Part_E2E_12345";
  const b64 = pdfPayload.toString("base64");
  const lines = [
    "From: HR Team <hr@acmecorp.be>",
    "To: Simon Fontaine <contact@simonfontaine.be>",
    "Date: Tue, 01 Dec 2026 09:30:00 +0100",
    "Subject: Confirmation candidature Acme Corp",
    "MIME-Version: 1.0",
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    'Content-Type: text/plain; charset="utf-8"',
    "",
    "Bonjour Simon, nous confirmons la bonne reception de votre candidature chez Acme Corp.",
    "",
    `--${boundary}`,
    'Content-Type: application/pdf; name="Simon_Fontaine_Eval_Stage.pdf"',
    "Content-Transfer-Encoding: base64",
    'Content-Disposition: attachment; filename="Simon_Fontaine_Eval_Stage.pdf"',
    "",
    b64,
    "",
    `--${boundary}--`,
    "",
  ];
  return Buffer.from(lines.join("\r\n"), "utf8");
}

test.describe
  .serial("Hub E2E full job-hunting lifecycle", () => {
    test("1. Loads in French by default, toggles EN/FR, theme, shortcuts, and Ctrl+K command palette", async ({
      page,
    }) => {
      await page.goto("/");
      await expect(page.locator("html")).toHaveAttribute("lang", "fr");
      await expect(
        page.getByRole("heading", { name: "Tableau de bord" }),
      ).toBeVisible();

      // Switch to EN
      await page.getByRole("button", { name: "EN", exact: true }).click();
      await expect(
        page.getByRole("heading", { name: "Dashboard" }),
      ).toBeVisible({
        timeout: 10_000,
      });
      await expect(page.locator("html")).toHaveAttribute("lang", "en");

      // Switch back to FR
      await page.getByRole("button", { name: "FR", exact: true }).click();
      await expect(
        page.getByRole("heading", { name: "Tableau de bord" }),
      ).toBeVisible({ timeout: 10_000 });

      // Theme toggle
      const initialTheme = await page
        .locator("html")
        .getAttribute("data-theme");
      await page.getByRole("button", { name: /Mode (sombre|clair)/ }).click();
      const toggledTheme = await page
        .locator("html")
        .getAttribute("data-theme");
      expect(toggledTheme).not.toBe(initialTheme);

      // Shortcuts modal via `?`
      await page.keyboard.press("?");
      await expect(
        page.getByRole("heading", { name: "Raccourcis clavier" }),
      ).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(
        page.getByRole("heading", { name: "Raccourcis clavier" }),
      ).toBeHidden();

      // Command palette via Ctrl+K
      await page.keyboard.press("Control+k");
      await expect(
        page.getByRole("heading", { name: "Palette de commandes" }),
      ).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(
        page.getByRole("heading", { name: "Palette de commandes" }),
      ).toBeHidden();
    });

    test("2. Creates draft application, warns on duplicate, and edits CV & Letter in WYSIWYG A4 Studio", async ({
      page,
    }) => {
      await page.goto("/");
      await page
        .getByRole("button", { name: "Nouvelle candidature" })
        .first()
        .click();

      await expect(
        page.getByRole("heading", { name: "Nouvelle candidature" }),
      ).toBeVisible();

      await page.locator("#quick-company").fill("Acme Corp");
      await page.locator("#quick-position").fill("Full-Stack Developer");
      await page.locator("#quick-date").fill("2026-12-01");
      await page.locator("#quick-location").fill("Louvain-la-Neuve");
      await page.locator("#quick-channel").fill("Email");
      await page.locator("#quick-notes").fill("TOP_SECRET_PRIVATE_NOTE");

      await page.getByRole("button", { name: "Créer" }).click();
      await page.waitForURL(/\/applications\/\d+$/);
      acmeAppUrl = page.url();

      await expect(
        page.getByRole("heading", { name: "Acme Corp" }),
      ).toBeVisible();

      // Verify duplicate detection warns when creating a matching application
      await page
        .getByRole("button", { name: "Nouvelle candidature" })
        .first()
        .click();
      await page.locator("#quick-company").fill("Acme Corp");
      await page.locator("#quick-position").fill("Full-Stack Developer");
      await page.locator("#quick-date").fill("2026-12-01");
      await expect(page.getByText("Doublon probable détecté")).toBeVisible({
        timeout: 5_000,
      });
      await page.keyboard.press("Escape");

      // Open Documents tab & create CV draft
      await page.getByRole("tab", { name: /CV & Lettre/ }).click();
      await page.getByRole("button", { name: /\+ Nouveau CV/ }).click();

      await expect(page.getByTestId("a4-preview-pane")).toBeVisible({
        timeout: 10_000,
      });
      await expect(page.getByTestId("page-fit-badge")).toContainText(
        "Tient sur 1 page A4",
      );

      await page.locator("#studio-headline").fill("Custom E2E Headline");
      await expect(page.getByTestId("a4-preview-pane")).toContainText(
        "Custom E2E Headline",
      );
      await page.getByRole("button", { name: "Enregistrer" }).first().click();
      await expect(page.getByText("Modifications enregistrées.")).toBeVisible();

      // Create Cover Letter draft & verify WYSIWYG preview updates live
      await page.getByRole("button", { name: /\+ Nouvelle lettre/ }).click();
      await page
        .locator("#letter-body")
        .fill("Je suis ravi de postuler chez Acme Corp pour ce poste.");
      await expect(page.getByTestId("a4-preview-pane")).toContainText(
        "Je suis ravi de postuler chez Acme Corp pour ce poste.",
      );
      await page.getByRole("button", { name: "Enregistrer" }).first().click();
      await expect(
        page.getByText("Modifications enregistrées.").first(),
      ).toBeVisible();
    });

    test("3. Marks application as applied atomically, locks docs as Original envoyé, and serves PDFs", async ({
      page,
      request,
    }) => {
      await page.goto(acmeAppUrl);
      await page.getByRole("button", { name: "Marquer comme envoyée" }).click();
      await expect(
        page.getByRole("heading", {
          name: "Confirmer l'envoi de la candidature",
        }),
      ).toBeVisible();

      await page
        .getByRole("button", { name: "Confirmer & verrouiller" })
        .click();
      await expect(
        page.getByText(
          "Candidature marquée comme envoyée et documents verrouillés.",
        ),
      ).toBeVisible({ timeout: 30_000 });

      // Verify Documents tab shows locked + Original envoyé badges and valid PDF response
      await page.getByRole("tab", { name: /CV & Lettre/ }).click();
      await expect(page.getByText("Verrouillé").first()).toBeVisible();
      await expect(page.getByText("Original envoyé").first()).toBeVisible();

      const pdfHref = await page
        .locator('a[href^="/api/documents/"][href$="/pdf"]')
        .first()
        .getAttribute("href");
      expect(pdfHref).toBeTruthy();

      const pdfRes = await request.get(pdfHref ?? "");
      expect(pdfRes.status()).toBe(200);
      expect(pdfRes.headers()["content-type"]).toContain("application/pdf");
      const pdfBytes = await pdfRes.body();
      expect(pdfBytes.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    });

    test("4. Adds timeline interview event, transitions status to En cours, and supports soft-delete Undo", async ({
      page,
    }) => {
      await page.goto(acmeAppUrl);
      await page.getByRole("tab", { name: /Suivi & événements/ }).click();

      await page.getByLabel("Heure (ex. 14:30)").fill("14:00");
      await page.getByLabel("Lieu / lien visio").fill("Microsoft Teams");
      await page.getByLabel("Type").first().selectOption("interview");
      await page.getByLabel("Détail").fill("Entretien technique avec le CTO");
      await page.getByRole("button", { name: "Ajouter" }).click();

      await expect(
        page.getByText("Entretien technique avec le CTO"),
      ).toBeVisible();
      await expect(page.getByText("14:00")).toBeVisible();
      await expect(page.getByText("En cours").first()).toBeVisible();

      // Soft-delete event and restore via Undo toast
      const eventRow = page
        .locator("div")
        .filter({ hasText: "Entretien technique avec le CTO" })
        .filter({ has: page.getByRole("button", { name: "Supprimer" }) })
        .last();
      await eventRow.getByRole("button", { name: "Supprimer" }).click();
      await expect(page.getByText("Élément supprimé.")).toBeVisible();

      await page
        .locator("output")
        .getByRole("button", { name: "Annuler" })
        .click();
      await expect(page.getByText("Élément restauré.")).toBeVisible();
      await expect(
        page.getByText("Entretien technique avec le CTO"),
      ).toBeVisible();
    });

    test("5. Imports .eml email, matches Acme Corp, attaches evidence, and promotes original PDF", async ({
      page,
    }) => {
      await page.goto(acmeAppUrl);
      await page
        .getByRole("button", { name: "Importer un email" })
        .first()
        .click();
      await expect(
        page.getByRole("heading", { name: "Importer un email (.eml / .msg)" }),
      ).toBeVisible();

      const fakePdf = Buffer.from(
        "%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n",
        "latin1",
      );
      const emlBuf = buildSampleEml(fakePdf);

      const dialog = page.locator("dialog[open]");
      await dialog.locator('input[type="file"]').setInputFiles({
        name: "confirmation-acme.eml",
        mimeType: "message/rfc822",
        buffer: emlBuf,
      });

      await expect(
        dialog.getByText("Confirmation candidature Acme Corp"),
      ).toBeVisible({ timeout: 10_000 });
      await expect(
        dialog.getByText("Simon_Fontaine_Eval_Stage.pdf"),
      ).toBeVisible();

      await dialog
        .getByRole("button", { name: "Importer sur cette candidature" })
        .click();
      await expect(
        page.getByText("Email et pièces jointes importés."),
      ).toBeVisible();

      await page.getByRole("tab", { name: /Preuves & pièces/ }).click();
      await expect(
        page.getByText("Simon_Fontaine_Eval_Stage.pdf"),
      ).toBeVisible();
      await expect(
        page.getByText(/confirmation-acme\.eml · \d+ B/),
      ).toBeVisible();
    });

    test("6. Flags stale sent application on Dashboard triage", async ({
      page,
    }) => {
      await page.goto("/");
      await page
        .getByRole("button", { name: "Nouvelle candidature" })
        .first()
        .click();
      await page.locator("#quick-company").fill("OldStaleCo");
      await page.locator("#quick-position").fill("Backend Engineer");
      await page.locator("#quick-date").fill("2026-09-01");
      await page.locator("#quick-status").selectOption("sent");
      await page.getByRole("button", { name: "Créer" }).click();
      await page.waitForURL(/\/applications\/\d+$/);

      await page.goto("/");
      await expect(page.getByText("OldStaleCo").first()).toBeVisible();
      await expect(page.getByText("Sans nouvelle").first()).toBeVisible();
    });

    test("7. Forem report excludes drafts & private notes and downloads PDF, 3-sheet XLSX, and Proof Bundle ZIP", async ({
      page,
      request,
    }) => {
      // Create a draft that MUST NOT appear in Forem
      await page.goto("/");
      await page
        .getByRole("button", { name: "Nouvelle candidature" })
        .first()
        .click();
      await page.locator("#quick-company").fill("DraftSecretCo");
      await page.locator("#quick-position").fill("Draft Role");
      await page.locator("#quick-date").fill("2026-12-01");
      await page.locator("#quick-status").selectOption("draft");
      await page.getByRole("button", { name: "Créer" }).click();
      await page.waitForURL(/\/applications\/\d+$/);

      await page.goto("/forem?from=2026-08-01&to=2026-12-31");
      await expect(
        page.getByRole("heading", { name: "Relevé Forem" }),
      ).toBeVisible();
      await expect(page.getByText("Acme Corp")).toBeVisible();
      await expect(page.getByText("OldStaleCo")).toBeVisible();
      await expect(page.getByText("DraftSecretCo")).toHaveCount(0);
      await expect(page.getByText("TOP_SECRET_PRIVATE_NOTE")).toHaveCount(0);

      // Forem PDF
      const pdfRes = await request.get(
        "/api/export/forem.pdf?from=2026-08-01&to=2026-12-31",
      );
      expect(pdfRes.status()).toBe(200);
      const pdfBuf = await pdfRes.body();
      expect(pdfBuf.subarray(0, 5).toString("latin1")).toBe("%PDF-");

      // Forem 3-sheet XLSX
      const xlsxRes = await request.get(
        "/api/export/forem.xlsx?from=2026-08-01&to=2026-12-31",
      );
      expect(xlsxRes.status()).toBe(200);
      const xlsxEntries = readZip(await xlsxRes.body());
      expect(xlsxEntries.has("xl/worksheets/sheet1.xml")).toBe(true);
      expect(xlsxEntries.has("xl/worksheets/sheet2.xml")).toBe(true);
      expect(xlsxEntries.has("xl/worksheets/sheet3.xml")).toBe(true);

      // Forem Proof Bundle ZIP
      const zipRes = await request.get(
        "/api/export/proof-bundle.zip?from=2026-08-01&to=2026-12-31",
      );
      expect(zipRes.status()).toBe(200);
      const bundleEntries = readZip(await zipRes.body());
      const names = [...bundleEntries.keys()];
      expect(
        names.some(
          (n) => n.startsWith("Releve_demarches_") && n.endsWith(".pdf"),
        ),
      ).toBe(true);
      expect(
        names.some(
          (n) => n.startsWith("Suivi_candidatures_") && n.endsWith(".xlsx"),
        ),
      ).toBe(true);
      expect(names.includes("manifest.json")).toBe(true);
      expect(names.some((n) => n.startsWith("documents_envoyes/"))).toBe(true);
      expect(names.some((n) => n.startsWith("preuves/"))).toBe(true);
    });

    test("8. Settings backup export, mutation, diff preview, and full ZIP restore", async ({
      page,
      request,
    }) => {
      await page.goto("/settings");
      await expect(
        page.getByRole("heading", { name: "Paramètres & Sauvegardes" }),
      ).toBeVisible();

      await page
        .getByRole("button", { name: "Créer snapshot quotidien" })
        .click();
      await expect(page.getByText("Modifications enregistrées.")).toBeVisible();

      const zipRes = await request.get("/api/backup/zip");
      expect(zipRes.status()).toBe(200);
      const backupZip = await zipRes.body();
      expect(backupZip.readUInt32LE(0)).toBe(0x04034b50);

      // Mutate DB: add an activity that didn't exist in the backup
      await page.goto("/activities");
      await page
        .getByRole("button", { name: /\+ Nouvelle démarche/ })
        .first()
        .click();
      await page.locator("#act-org").fill("Forem Temp");
      await page.locator("#act-title").fill("Temporary Activity To Rollback");
      await page.getByRole("button", { name: "Créer" }).click();
      await expect(
        page.getByText("Temporary Activity To Rollback"),
      ).toBeVisible();

      // Restore backup via UI diff preview + confirm
      await page.goto("/settings");
      await page.locator('input[type="file"]').setInputFiles({
        name: "backup.zip",
        mimeType: "application/zip",
        buffer: backupZip,
      });
      await page
        .getByRole("button", { name: "Analyser la sauvegarde" })
        .click();
      await expect(
        page.getByRole("button", { name: "Confirmer la restauration" }),
      ).toBeVisible();

      await page
        .getByRole("button", { name: "Confirmer la restauration" })
        .click();
      await expect(
        page.getByText("Sauvegarde restaurée avec succès."),
      ).toBeVisible();

      // Verify rollback removed the temporary activity while Acme Corp stays intact
      await page.goto("/activities");
      await expect(
        page.getByText("Temporary Activity To Rollback"),
      ).toHaveCount(0);

      await page.goto("/applications");
      await expect(page.getByText("Acme Corp")).toBeVisible();
    });

    test("9. Untrusted HTML snapshot renders only inside <iframe sandbox> with strict CSP and cannot execute scripts or reach hub endpoints", async ({
      page,
      request,
    }) => {
      const appIdMatch = acmeAppUrl.match(/\/applications\/(\d+)$/);
      expect(appIdMatch).toBeTruthy();
      const appId = appIdMatch?.[1] ?? "1";

      const hostileHtml = [
        "<!doctype html><html><body>",
        "<h1>Archived Offer Heading</h1>",
        '<script>window.__xss=true; fetch("/api/backup/json");</script>',
        '<img src="x" onerror="window.__xss=true; fetch(\'/api/backup/json\');">',
        '<form action="/api/backup/import"><button type="submit">Submit</button></form>',
        "<p>Safe Offer Snapshot Body</p>",
        "</body></html>",
      ].join("");

      const postRes = await request.post(
        `/api/applications/${appId}/snapshot`,
        {
          data: { html: hostileHtml },
        },
      );
      expect(postRes.status()).toBe(200);

      const snapRes = await request.get(`/api/applications/${appId}/snapshot`);
      expect(snapRes.status()).toBe(200);
      expect(snapRes.headers()["x-content-type-options"]).toBe("nosniff");
      expect(snapRes.headers()["content-disposition"]).toContain("inline");
      expect(snapRes.headers()["content-security-policy"]).toContain(
        "default-src 'none'",
      );
      expect(snapRes.headers()["content-security-policy"]).toContain(
        "img-src data:",
      );
      const snapText = await snapRes.text();
      expect(snapText).not.toContain("<script");
      expect(snapText).not.toContain("onerror");
      expect(snapText).not.toContain("<form");
      expect(snapText).toContain("Safe Offer Snapshot Body");

      const suspiciousRequests: string[] = [];
      page.on("request", (req) => {
        if (req.url().includes("/api/backup/")) {
          suspiciousRequests.push(req.url());
        }
      });

      await page.goto(acmeAppUrl);
      await page.getByRole("tab", { name: /Offre & Notes/ }).click();

      const iframe = page.getByTestId("offer-snapshot-iframe");
      await expect(iframe).toBeVisible();
      await expect(iframe).toHaveAttribute("sandbox", "");

      const frame = page.frameLocator('[data-testid="offer-snapshot-iframe"]');
      await expect(frame.getByText("Safe Offer Snapshot Body")).toBeVisible();

      const parentPwned = await page.evaluate(
        () => (window as unknown as { __xss?: boolean }).__xss ?? false,
      );
      expect(parentPwned).toBe(false);
      expect(suspiciousRequests).toEqual([]);

      // Disallowed executable uploads are rejected cleanly with HTTP 400
      const badUpload = await request.post("/api/evidence", {
        multipart: {
          applicationId: appId,
          file: {
            name: "trojan.exe",
            mimeType: "application/x-msdownload",
            buffer: Buffer.from("MZ"),
          },
        },
      });
      expect(badUpload.status()).toBe(400);
    });

    test("10. Restores a full ZIP backup cleanly into a brand-new empty data directory", async ({
      page,
      request,
    }) => {
      const zipRes = await request.get("/api/backup/zip");
      expect(zipRes.status()).toBe(200);
      const fullBackupZip = await zipRes.body();

      // Launch a fresh hub instance backed by a brand-new, completely empty HUB_DATA_DIR
      const emptyDataDir = mkdtempSync(
        path.join(tmpdir(), "portfolio-hub-empty-restore-"),
      );
      const hubDir = path.resolve(process.cwd(), "apps", "hub");
      const nextBin = path.resolve(
        process.cwd(),
        "node_modules",
        "next",
        "dist",
        "bin",
        "next",
      );
      const restorePort = 4319;
      const restoreBaseUrl = `http://127.0.0.1:${restorePort}`;
      const child = spawn(
        process.execPath,
        [
          nextBin,
          "start",
          hubDir,
          "--hostname",
          "127.0.0.1",
          "--port",
          String(restorePort),
        ],
        {
          env: { ...process.env, HUB_DATA_DIR: emptyDataDir },
          stdio: "ignore",
        },
      );

      try {
        let ready = false;
        for (let i = 0; i < 60; i++) {
          try {
            const probe = await fetch(`${restoreBaseUrl}/`);
            if (probe.ok) {
              ready = true;
              break;
            }
          } catch {
            // wait for startup
          }
          await new Promise((r) => setTimeout(r, 250));
        }
        expect(ready).toBe(true);

        // Confirm the fresh instance starts completely empty
        await page.goto(`${restoreBaseUrl}/applications`);
        await expect(page.getByText("Aucune candidature")).toBeVisible();

        // Restore the full ZIP backup via Settings UI on the fresh instance
        await page.goto(`${restoreBaseUrl}/settings`);
        await page.locator('input[type="file"]').setInputFiles({
          name: "full-restore.zip",
          mimeType: "application/zip",
          buffer: fullBackupZip,
        });
        await page
          .getByRole("button", { name: "Analyser la sauvegarde" })
          .click();
        await expect(
          page.getByRole("button", { name: "Confirmer la restauration" }),
        ).toBeVisible();
        await page
          .getByRole("button", { name: "Confirmer la restauration" })
          .click();
        await expect(
          page.getByText("Sauvegarde restaurée avec succès."),
        ).toBeVisible();

        // Verify applications AND binary PDF files are restored in the new data dir
        await page.goto(`${restoreBaseUrl}/applications`);
        await expect(page.getByText("Acme Corp")).toBeVisible();
        await expect(page.getByText("OldStaleCo")).toBeVisible();

        await page.getByRole("link", { name: "Acme Corp" }).first().click();
        await page.getByRole("tab", { name: /CV & Lettre/ }).click();
        const pdfHref = await page
          .locator('a[href^="/api/documents/"][href$="/pdf"]')
          .first()
          .getAttribute("href");
        expect(pdfHref).toBeTruthy();
        const restoredPdf = await fetch(`${restoreBaseUrl}${pdfHref ?? ""}`);
        expect(restoredPdf.status).toBe(200);
        const pdfBytes = Buffer.from(await restoredPdf.arrayBuffer());
        expect(pdfBytes.subarray(0, 5).toString("latin1")).toBe("%PDF-");
      } finally {
        child.kill("SIGTERM");
        await new Promise((r) => setTimeout(r, 400));
        try {
          rmSync(emptyDataDir, { recursive: true, force: true });
        } catch {
          // ignore transient Windows handle cleanup
        }
      }
    });
  });
