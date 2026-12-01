import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, test } from "node:test";
import {
  addEvidence,
  applyBackupImport,
  buildForemProofBundleZip,
  buildForemReport,
  buildForemXlsx,
  convertActivityToApplication,
  createActivity,
  createApplication,
  createDailySnapshot,
  createDocument,
  createEvent,
  detectRepeatApplications,
  duplicateDocumentAsNewVersion,
  exportJsonBackup,
  exportZipBackup,
  formatFuzzyDate,
  getApplicationDetail,
  getDashboardTriage,
  isDueOn,
  isoWeekInfo,
  isSafePublicOfferUrl,
  listCompaniesWithStats,
  markApplicationAsApplied,
  migrateV1Data,
  normalizeCompanyName,
  openHubDb,
  openInMemoryHubDb,
  overlapsPeriod,
  parseFuzzyDateInput,
  parseOfferHtml,
  previewBackupImport,
  readZip,
  restoreApplication,
  searchHub,
  sha256Buffer,
  softDeleteApplication,
  todayBrussels,
  updateDocument,
  updateSettings,
  verifyStoredFile,
} from "@portfolio/core";

function withTempDir<T>(fn: (dir: string) => T): T {
  const dir = mkdtempSync(path.join(tmpdir(), "hub-core-test-"));
  try {
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("core: Belgian fuzzy dates & Europe/Brussels timezone", () => {
  test("todayBrussels uses Europe/Brussels local day across UTC midnight", () => {
    // 23:30 UTC on 2026-11-30 is 00:30 CET on 2026-12-01 in Brussels!
    assert.equal(todayBrussels(new Date("2026-11-30T23:30:00Z")), "2026-12-01");
    assert.equal(todayBrussels(new Date("2026-07-15T22:30:00Z")), "2026-07-16");
  });

  test("parses and formats day, month, year, and uncertain dates", () => {
    assert.deepEqual(parseFuzzyDateInput("19/11/2026"), {
      value: "2026-11-19",
      precision: "day",
      uncertain: false,
    });
    assert.deepEqual(parseFuzzyDateInput("12/2026?"), {
      value: "2026-12",
      precision: "month",
      uncertain: true,
    });
    assert.deepEqual(parseFuzzyDateInput("2026"), {
      value: "2026",
      precision: "year",
      uncertain: false,
    });
    assert.equal(formatFuzzyDate("2026-11-19", "day", false), "19/11/2026");
    assert.equal(formatFuzzyDate("2026-12", "month", true), "12/2026 ?");
    assert.equal(
      overlapsPeriod("2026-11", "month", {
        from: "2026-11-15",
        to: "2026-12-01",
      }),
      true,
    );
    assert.equal(isDueOn("2026-12", "month", "2026-12-01"), true);
    assert.equal(isDueOn("2026-12", "month", "2026-11-30"), false);
    assert.equal(isoWeekInfo("2026-11-19").week, "2026-W47");
  });
});

describe("core: SQLite WAL, Zod validation, CRUD, FTS5 search, soft-delete, locking", () => {
  test("initializes SQLite with WAL, foreign keys, and handles full application lifecycle", () => {
    withTempDir((dir) => {
      const ctx = openHubDb(dir);
      try {
        const journal = ctx.sqlite.pragma("journal_mode", { simple: true });
        const fk = ctx.sqlite.pragma("foreign_keys", { simple: true });
        assert.equal(String(journal).toLowerCase(), "wal");
        assert.equal(fk, 1);

        // Zod rejects bad input at boundary.
        assert.throws(() =>
          createApplication(ctx, {
            companyName: "Acme",
            date: "not-a-date",
          }),
        );

        // Create draft application + repeat company normalization check.
        const app1 = createApplication(ctx, {
          companyName: "Mutualité chrétienne",
          date: "19/11/2026",
          position: "Java Software Engineer",
          location: "Aéropolis, Schaerbeek",
          channel: "jobs.cm.be",
          status: "draft",
          offerText: "Développement backend Spring Boot et microservices",
          notes: "Note privée confidentielle",
          verify: "Vérifier référence",
        });

        // Accent-insensitive & legal-form-normalized repeat detection.
        assert.equal(
          normalizeCompanyName("Mutualité chrétienne S.A."),
          normalizeCompanyName("Mutualite Chretienne"),
        );
        const dupCheck = detectRepeatApplications(
          ctx,
          "Mutualite Chretienne",
          "Java Software Engineer",
          "2026-11-22",
        );
        assert.equal(dupCheck.previousApplications.length, 1);
        assert.equal(dupCheck.likelyDuplicate?.id, app1.id);

        // Create CV + Cover Letter drafts and run atomic Mark as Applied.
        const cvDoc = createDocument(ctx, {
          applicationId: app1.id,
          kind: "cv",
          lang: "fr",
          title: "CV FR",
          slug: "generic",
          contentJson: JSON.stringify({ variant: "generic" }),
        });
        const letterDoc = createDocument(ctx, {
          applicationId: app1.id,
          kind: "letter",
          lang: "fr",
          title: "Lettre CM",
          slug: "2026-11-cm",
          contentJson: JSON.stringify({ paragraphs: ["Bonjour"] }),
        });

        const fakeCvPdf = Buffer.from("%PDF-1.4 fake cv bytes");
        const fakeLetterPdf = Buffer.from("%PDF-1.4 fake letter bytes");
        const fakeEvalPdf = Buffer.from("%PDF-1.4 fake eval bytes");

        const detail = markApplicationAsApplied(
          ctx,
          {
            applicationId: app1.id,
            sentDate: "19/11/2026",
            documentIds: [cvDoc.id, letterDoc.id],
            note: "Dossier complet déposé",
          },
          [
            {
              documentId: cvDoc.id,
              pdfBuffer: fakeCvPdf,
              filename: "Simon_Fontaine_CV_FR.pdf",
              frozenProfileJson: JSON.stringify({ name: "Simon Fontaine" }),
            },
            {
              documentId: letterDoc.id,
              pdfBuffer: fakeLetterPdf,
              filename: "Simon_Fontaine_LM_CM.pdf",
            },
          ],
          [
            {
              label: "Évaluation de stage 3D-Side",
              kind: "internship_eval",
              filename: "Evaluation_Stage.pdf",
              buffer: fakeEvalPdf,
            },
          ],
        );

        assert.equal(detail.status, "sent");
        assert.equal(detail.sentAttachments.length, 3);
        assert.equal(
          detail.documents.every((d) => d.locked),
          true,
        );
        for (const att of detail.sentAttachments) {
          assert.ok(att.fileRelPath && att.fileSha256);
          assert.equal(
            verifyStoredFile(ctx.dataDir, att.fileRelPath, att.fileSha256).ok,
            true,
          );
        }

        // Locked documents cannot be edited; duplicating creates editable v2.
        assert.throws(
          () => updateDocument(ctx, cvDoc.id, { title: "Tampered" }),
          /Cannot edit a locked sent document/,
        );
        const v2 = duplicateDocumentAsNewVersion(ctx, cvDoc.id);
        assert.equal(v2.version, 2);
        assert.equal(v2.locked, false);

        // Timeline event with optional time & location auto-updates status.
        const ev = createEvent(ctx, {
          applicationId: app1.id,
          date: "25/11/2026",
          time: "14:30",
          location: "Google Meet",
          kind: "interview",
          note: "Entretien technique avec l'équipe Java",
        });
        assert.equal(ev.time, "14:30");
        assert.equal(ev.location, "Google Meet");
        assert.equal(getApplicationDetail(ctx, app1.id)?.status, "in_progress");

        // Accent-insensitive FTS5 search matches accented company, offerText & events.
        const hits1 = searchHub(ctx, "mutualite");
        assert.ok(
          hits1.some(
            (h) => h.entityType === "application" && h.entityId === app1.id,
          ),
        );
        const hits2 = searchHub(ctx, "developpement microservices");
        assert.ok(
          hits2.some(
            (h) => h.entityType === "application" && h.entityId === app1.id,
          ),
        );

        // Soft-delete removes from FTS5 search; restore brings it right back (Undo toast).
        softDeleteApplication(ctx, app1.id);
        assert.equal(
          searchHub(ctx, "microservices").some((h) => h.entityId === app1.id),
          false,
        );
        restoreApplication(ctx, app1.id);
        assert.equal(
          searchHub(ctx, "microservices").some((h) => h.entityId === app1.id),
          true,
        );

        // Activity conversion & stale / next-action triage.
        const act = createActivity(ctx, {
          date: "01/10/2026",
          kind: "contact",
          organisation: "Facily & Services",
          title: "Contact recruteur",
          detail: "Poste junior",
          verify: "Relancer",
        });
        const converted = convertActivityToApplication(ctx, act.id, {
          status: "sent",
          date: "01/10/2026",
        });
        assert.equal(converted.kind, "inbound");
        updateSettings(ctx, { staleAfterDays: 21 });
        const dashboard = getDashboardTriage(ctx, "2026-12-01");
        assert.ok(
          dashboard.triage.some(
            (t) => t.kind === "stale" && t.entityId === converted.id,
          ),
        );
        assert.ok(
          dashboard.triage.some(
            (t) => t.kind === "verify_activity" && t.entityId === act.id,
          ),
        );
      } finally {
        ctx.close();
      }
    });
  });
});

describe("core: offer URL HTML extraction & SSRF guard", () => {
  test("extracts JobPosting JSON-LD and falls back to Open Graph while blocking local IPs", () => {
    assert.equal(isSafePublicOfferUrl("https://jobs.cm.be/offer/123"), true);
    assert.equal(isSafePublicOfferUrl("http://127.0.0.1:4310/secret"), false);
    assert.equal(isSafePublicOfferUrl("http://localhost:3000"), false);
    assert.equal(isSafePublicOfferUrl("http://192.168.1.10/admin"), false);
    assert.equal(isSafePublicOfferUrl("file:///etc/passwd"), false);

    const ldHtml = `<html><head><script type="application/ld+json">${JSON.stringify(
      {
        "@context": "https://schema.org",
        "@type": "JobPosting",
        title: "Junior Cybersecurity Engineer",
        hiringOrganization: {
          "@type": "Organization",
          name: "Leonardo Belgium",
        },
        jobLocation: {
          address: { addressLocality: "Brussels", addressCountry: "BE" },
        },
        description: "<p>Hardening Linux &amp; Docker infrastructure.</p>",
      },
    )}</script></head></html>`;
    const parsedLd = parseOfferHtml(ldHtml, "https://example.com/job/1");
    assert.equal(parsedLd.title, "Junior Cybersecurity Engineer");
    assert.equal(parsedLd.company, "Leonardo Belgium");
    assert.equal(parsedLd.location, "Brussels, BE");
    assert.match(parsedLd.description ?? "", /Hardening Linux & Docker/);

    const ogHtml = `<html><head><meta property="og:title" content="Java Developer" /><meta property="og:site_name" content="Smals" /><meta property="og:description" content="Join our team" /></head></html>`;
    const parsedOg = parseOfferHtml(ogHtml, "https://jobs.smals.be/1");
    assert.equal(parsedOg.title, "Java Developer");
    assert.equal(parsedOg.company, "Smals");
    assert.equal(parsedOg.description, "Join our team");
  });
});

describe("core: Forem report, XLSX, proof bundle ZIP, backups & export/import round-trip", () => {
  test("Forem excludes drafts/private notes, generates 3-sheet XLSX + proof bundle ZIP, and survives full backup round-trip", () => {
    withTempDir((dirA) => {
      withTempDir((dirB) => {
        const ctxA = openHubDb(dirA);
        const ctxB = openHubDb(dirB);
        try {
          updateSettings(ctxA, {
            ownerName: "Simon Fontaine",
            ownerIntro: "Bachelier EPHEC",
            ownerSince: "04/08/2026",
          });
          // Sent application (included in Forem)
          const sentApp = createApplication(ctxA, {
            companyName: "Odoo S.A.",
            date: "09/08/2026",
            position: "Développeur logiciel",
            status: "sent",
            notes: "SECRET_PRIVATE_NOTE",
            offerText: "SECRET_OFFER_TEXT",
            verify: "SECRET_VERIFY_TEXT",
          });
          createEvent(ctxA, {
            applicationId: sentApp.id,
            date: "09/08/2026",
            kind: "acknowledged",
            note: "Accusé reçu",
          });
          addEvidence(
            ctxA,
            {
              applicationId: sentApp.id,
              label: "Email accusé Odoo",
              originalFilename: "odoo-ack.pdf",
              mimeType: "application/pdf",
            },
            Buffer.from("%PDF-1.4 odoo proof"),
          );

          // Draft application (MUST be excluded from Forem!)
          createApplication(ctxA, {
            companyName: "Draft Corp",
            date: "10/08/2026",
            position: "Draft Role",
            status: "draft",
          });

          createActivity(ctxA, {
            date: "04/08/2026",
            kind: "forem",
            organisation: "Le Forem",
            title: "Inscription",
            detail: "Plan d'actions reçu",
          });

          // 1. Forem report + XLSX + Proof Bundle ZIP
          const report = buildForemReport(
            ctxA,
            { from: "2026-08-04", to: "2026-12-01" },
            "2026-12-01",
          );
          assert.equal(report.applications.length, 1);
          assert.equal(report.activities.length, 1);
          assert.ok(report.weekly.length >= 1);
          const reportJson = JSON.stringify(report);
          assert.ok(!reportJson.includes("SECRET_PRIVATE_NOTE"));
          assert.ok(!reportJson.includes("SECRET_OFFER_TEXT"));
          assert.ok(!reportJson.includes("SECRET_VERIFY_TEXT"));
          assert.ok(!reportJson.includes("Draft Corp"));

          const xlsx = buildForemXlsx(report);
          const xlsxEntries = readZip(xlsx);
          assert.ok(xlsxEntries.has("xl/worksheets/sheet1.xml"));
          assert.ok(xlsxEntries.has("xl/worksheets/sheet2.xml"));
          assert.ok(xlsxEntries.has("xl/worksheets/sheet3.xml"));
          const workbookEntry = xlsxEntries.get("xl/workbook.xml");
          assert.ok(workbookEntry);
          const workbookXml = workbookEntry.toString("utf8");
          assert.match(workbookXml, /Par semaine/);
          assert.match(workbookXml, /_xlnm\.Print_Titles/);

          const bundle = buildForemProofBundleZip(
            ctxA,
            report,
            Buffer.from("%PDF-1.4 report"),
          );
          const bundleEntries = readZip(bundle);
          assert.ok(
            bundleEntries.has("Releve_demarches_2026-08-04_au_2026-12-01.pdf"),
          );
          assert.ok(
            bundleEntries.has(
              "Suivi_candidatures_2026-08-04_au_2026-12-01.xlsx",
            ),
          );
          assert.ok(bundleEntries.has("manifest.json"));
          assert.ok(
            [...bundleEntries.keys()].some((k) =>
              k.startsWith("preuves/candidatures/01-Odoo_S.A./"),
            ),
          );

          // 2. Daily VACUUM INTO snapshot + retention pruning
          for (let d = 1; d <= 5; d++) {
            createDailySnapshot(ctxA, {
              today: `2026-11-0${d}`,
              retentionDays: 3,
            });
          }
          const dailyBackups = readdirSync(path.join(dirA, "backups")).filter(
            (f) => f.startsWith("hub-"),
          );
          assert.equal(dailyBackups.length, 3);
          assert.deepEqual(dailyBackups.sort(), [
            "hub-2026-11-03.sqlite",
            "hub-2026-11-04.sqlite",
            "hub-2026-11-05.sqlite",
          ]);

          // 3. Full ZIP export → diff preview → transactional restore into fresh DB B
          const exportedJsonA = exportJsonBackup(ctxA);
          const zipBackup = exportZipBackup(ctxA);
          const preview = previewBackupImport(ctxB, zipBackup);
          assert.equal(preview.tables.applications.added, 2);
          assert.equal(preview.tables.activities.added, 1);
          assert.equal(preview.binaryFilesIncoming, 1);

          const applied = applyBackupImport(ctxB, zipBackup);
          assert.ok(existsSync(applied.preImportBackupPath));

          const exportedJsonB = exportJsonBackup(ctxB);
          // Compare all tables identically (ignoring exportedAt timestamp).
          assert.deepEqual(
            { ...exportedJsonB, exportedAt: "" },
            { ...exportedJsonA, exportedAt: "" },
          );
          // Verify restored evidence binary matches SHA-256 on disk.
          const restoredEv = exportedJsonB.evidence[0];
          assert.equal(
            verifyStoredFile(
              ctxB.dataDir,
              restoredEv.fileRelPath,
              restoredEv.fileSha256,
            ).ok,
            true,
          );
          // FTS5 index was rebuilt during restore.
          assert.ok(searchHub(ctxB, "odoo").length >= 1);
        } finally {
          ctxA.close();
          ctxB.close();
        }
      });
    });
  });
});

describe("core: safe v1 migration (dry-run zero-write, auto-backup, idempotency, originals)", () => {
  test("dry-run writes nothing, real run preserves originals & flags missing eval, second run is 100% idempotent, third run backfills supplied eval", () => {
    withTempDir((dir) => {
      // Seed a synthetic v1 workspace.
      mkdirSync(path.join(dir, "letters"), { recursive: true });
      mkdirSync(path.join(dir, "baseline", "pdfs", "cvs"), { recursive: true });
      mkdirSync(path.join(dir, "baseline", "pdfs", "letters"), {
        recursive: true,
      });

      writeFileSync(
        path.join(dir, "job-search.json"),
        JSON.stringify(
          {
            version: 1,
            owner: {
              name: "Simon Fontaine",
              intro: "Bachelier",
              since: "2026-08-04",
            },
            applications: [
              {
                id: 1,
                date: "2026-11-17",
                company: "NN",
                position: "Développement / IT",
                kind: "spontaneous",
                channel: "Portail carrières NN (Workday)",
                status: "sent",
                letter: "2026-11-nn",
                notes: "CV, évaluation de stage et lettre déposés.",
                events: [
                  {
                    date: "2026-12-01",
                    kind: "note",
                    note: "Statut : New Applicant.",
                  },
                ],
              },
              {
                id: 2,
                date: "2026-11-19",
                company: "Mutualité chrétienne",
                position: "Java Software Engineer",
                location: "Aéropolis, Schaerbeek",
                kind: "offer",
                channel: "Site jobs.cm.be",
                status: "sent",
                events: [],
              },
              {
                id: 3,
                date: "2026-11-19",
                company: "Mutualité chrétienne",
                position: "Java Software Engineer / Tester / AI",
                location: "Aéropolis, Schaerbeek",
                kind: "offer",
                channel: "Site jobs.cm.be",
                status: "sent",
                events: [],
              },
            ],
            activities: [
              {
                id: 1,
                date: "2026-08-04",
                kind: "forem",
                organisation: "Le Forem",
                title: "Inscription",
              },
            ],
          },
          null,
          2,
        ),
      );
      writeFileSync(
        path.join(dir, "letters", "2026-11-nn.md"),
        "---\nlang: fr\ncompany: NN\ndate: 2026-11-17\nname: Simon_Fontaine_LM_NN\n---\n\nBonjour NN.\n",
      );
      writeFileSync(
        path.join(dir, "letters", "2026-09-open-application.md"),
        "---\nlang: fr\ndate: 2026-09-20\nname: Simon_Fontaine_LM_Open_Application\n---\n\nCandidature spontanée.\n",
      );

      const origCvBytes = Buffer.from("%PDF-1.4 LEGACY REACT-PDF CV FR");
      const origNnLetter = Buffer.from("%PDF-1.4 LEGACY REACT-PDF LM NN");
      const origOpenLetter = Buffer.from("%PDF-1.4 LEGACY REACT-PDF LM OPEN");
      writeFileSync(
        path.join(dir, "baseline", "pdfs", "cvs", "Simon_Fontaine_CV_FR.pdf"),
        origCvBytes,
      );
      writeFileSync(
        path.join(
          dir,
          "baseline",
          "pdfs",
          "letters",
          "Simon_Fontaine_LM_NN.pdf",
        ),
        origNnLetter,
      );
      writeFileSync(
        path.join(
          dir,
          "baseline",
          "pdfs",
          "letters",
          "Simon_Fontaine_LM_Open_Application.pdf",
        ),
        origOpenLetter,
      );

      // 1. Dry run writes NOTHING to disk.
      const dryCtx = openInMemoryHubDb(dir);
      try {
        const dryReport = migrateV1Data(dryCtx, { dryRun: true });
        assert.equal(dryReport.dryRun, true);
        assert.equal(dryReport.v1BackupDir, null);
        assert.equal(dryReport.insertedCounts.applications, 3);
        assert.equal(dryReport.insertedCounts.activities, 1);
        assert.equal(dryReport.missingOrReconstructed.length, 1);
        assert.equal(
          dryReport.missingOrReconstructed[0].expectedFilename,
          "Simon_Fontaine_Evaluation_Stage_3D-Side.pdf",
        );
        assert.equal(existsSync(path.join(dir, "hub.sqlite")), false);
        assert.equal(existsSync(path.join(dir, "backups")), false);
      } finally {
        dryCtx.close();
      }

      // 2. Real run backs up v1, preserves exact legacy PDF bytes, and flags missing eval.
      const ctx = openHubDb(dir);
      try {
        const run1 = migrateV1Data(ctx, { dryRun: false });
        assert.ok(run1.v1BackupDir && existsSync(run1.v1BackupDir));
        assert.ok(existsSync(path.join(run1.v1BackupDir, "job-search.json")));
        assert.equal(run1.dbTotalsAfter.companies, 2); // NN + Mutualité chrétienne
        assert.equal(run1.dbTotalsAfter.applications, 3);
        assert.equal(run1.dbTotalsAfter.activities, 1);
        // 3 CVs + 1 linked letter + 1 standalone letter = 5 documents
        assert.equal(run1.dbTotalsAfter.documents, 5);
        assert.equal(run1.missingOrReconstructed.length, 1);

        // Verify Mutualité chrétienne deduplicated into 1 company with 2 applications!
        const companiesList = listCompaniesWithStats(ctx);
        const cm = companiesList.find((c) =>
          c.name.includes("Mutualité chrétienne"),
        );
        assert.equal(cm?.applicationCount, 2);

        // Verify original legacy bytes were stored untouched (exact SHA-256 match).
        const nnDetail = getApplicationDetail(ctx, 1);
        assert.ok(nnDetail);
        const cvAtt = nnDetail.sentAttachments.find((a) => a.kind === "cv");
        assert.ok(cvAtt);
        assert.equal(cvAtt.reconstructed, false);
        assert.equal(cvAtt.fileSha256, sha256Buffer(origCvBytes));
        const evalAtt = nnDetail.sentAttachments.find(
          (a) => a.kind === "internship_eval",
        );
        assert.ok(evalAtt);
        assert.equal(evalAtt.missingOriginal, true);
        assert.equal(evalAtt.reconstructed, true);

        // 3. Re-running is strictly idempotent (zero duplicates, zero inserts).
        const run2 = migrateV1Data(ctx, { dryRun: false });
        assert.equal(run2.insertedCounts.companies, 0);
        assert.equal(run2.insertedCounts.applications, 0);
        assert.equal(run2.insertedCounts.events, 0);
        assert.equal(run2.insertedCounts.documents, 0);
        assert.equal(run2.insertedCounts.sentAttachments, 0);
        assert.equal(run2.insertedCounts.activities, 0);
        assert.deepEqual(run2.dbTotalsAfter, run1.dbTotalsAfter);

        // 4. Supplying the missing internship evaluation PDF later backfills cleanly!
        const extraOriginals = path.join(dir, "external-originals");
        mkdirSync(extraOriginals, { recursive: true });
        const evalBytes = Buffer.from("%PDF-1.4 REAL 3D-SIDE EVALUATION");
        writeFileSync(
          path.join(
            extraOriginals,
            "Simon_Fontaine_Evaluation_Stage_3D-Side.pdf",
          ),
          evalBytes,
        );
        const run3 = migrateV1Data(ctx, {
          dryRun: false,
          originalsDirs: [extraOriginals],
        });
        assert.equal(run3.updatedAttachments, 1);
        assert.equal(run3.missingOrReconstructed.length, 0);
        const updatedDetail = getApplicationDetail(ctx, 1);
        const updatedEval = updatedDetail?.sentAttachments.find(
          (a) => a.kind === "internship_eval",
        );
        assert.ok(updatedEval?.fileRelPath);
        assert.equal(updatedEval.missingOriginal, false);
        assert.equal(updatedEval.reconstructed, false);
        assert.equal(updatedEval.fileSha256, sha256Buffer(evalBytes));
        assert.ok(
          readFileSync(path.join(dir, updatedEval.fileRelPath)).equals(
            evalBytes,
          ),
        );
      } finally {
        ctx.close();
      }
    });
  });
});
