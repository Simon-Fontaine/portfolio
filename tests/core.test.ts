import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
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
  createWeeklyFullZipBackup,
  detectRepeatApplications,
  duplicateDocumentAsNewVersion,
  exportJsonBackup,
  exportZipBackup,
  formatFuzzyDate,
  getApplicationDetail,
  getBackupHealth,
  getDashboardTriage,
  importOriginalsFromDir,
  isDueOn,
  isoWeekInfo,
  isSafePublicOfferUrl,
  markApplicationAsApplied,
  migrateV1Data,
  normalizeCompanyName,
  openHubDb,
  openInMemoryHubDb,
  overlapsPeriod,
  parseEmailFile,
  parseFuzzyDateInput,
  parseOfferHtml,
  previewBackupImport,
  readZip,
  restoreApplication,
  searchHub,
  sha256Buffer,
  softDeleteApplication,
  suggestApplicationsForEmail,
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

describe("core: safe v1 migration, honest provenance, --originals-dir subfolders, email import, mirror backups", () => {
  test("dry-run writes nothing, legacy baselines stay reconstructed (never original), --originals-dir attaches authentic originals alongside reconstructed versions, and Forem proof bundle labels provenance", () => {
    withTempDir((dir) => {
      withTempDir((mirrorDir) => {
        mkdirSync(path.join(dir, "letters"), { recursive: true });
        mkdirSync(path.join(dir, "baseline", "pdfs", "cvs"), {
          recursive: true,
        });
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
                  id: 2,
                  date: "2026-09-26",
                  company: "Easi",
                  position: "Développeur junior",
                  kind: "spontaneous",
                  channel: "Email au recruteur",
                  contact: "M. Dupont",
                  status: "on_hold",
                  remind: "2026-12",
                  notes: "Envoi du CV et de l'évaluation de stage.",
                  events: [],
                },
                {
                  id: 8,
                  date: "2026-11-12",
                  company: "Plateforme Citoyenne de Soutien aux Réfugiés asbl",
                  position: "Data Officer",
                  kind: "offer",
                  channel: "Guide Social (Emploi)",
                  status: "sent",
                  events: [],
                },
                {
                  id: 10,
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
                  id: 14,
                  date: "2026-11-25",
                  company: "Leonardo Belgium",
                  position: "Cybersecurity Engineer",
                  kind: "offer",
                  channel: "Indeed",
                  reference: "https://be.indeed.com/viewjob?jk=abc123",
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

        const baselineCv = Buffer.from("%PDF-1.4 BASELINE RE-RENDER CV FR");
        const baselineNn = Buffer.from("%PDF-1.4 BASELINE RE-RENDER LM NN");
        writeFileSync(
          path.join(dir, "baseline", "pdfs", "cvs", "Simon_Fontaine_CV_FR.pdf"),
          baselineCv,
        );
        writeFileSync(
          path.join(
            dir,
            "baseline",
            "pdfs",
            "letters",
            "Simon_Fontaine_LM_NN.pdf",
          ),
          baselineNn,
        );

        // 1. Dry-run writes zero files.
        const dryCtx = openInMemoryHubDb(dir);
        try {
          const dryReport = migrateV1Data(dryCtx, { dryRun: true });
          assert.equal(dryReport.dryRun, true);
          assert.equal(dryReport.v1BackupDir, null);
          assert.equal(dryReport.insertedCounts.applications, 4);
          assert.equal(existsSync(path.join(dir, "hub.sqlite")), false);
        } finally {
          dryCtx.close();
        }

        // 2. Real run marks all baseline renders as `reconstructed` (never `original`).
        const ctx = openHubDb(dir);
        try {
          const run1 = migrateV1Data(ctx, { dryRun: false });
          assert.ok(run1.v1BackupDir && existsSync(run1.v1BackupDir));
          // Only Guide Social #8 form letter is `original`; all 5 baseline PDFs are `reconstructed`!
          assert.equal(run1.provenanceSummary.documents.original, 1);
          assert.equal(run1.provenanceSummary.documents.reconstructed, 5);
          assert.equal(run1.provenanceSummary.sentAttachments.original, 0);
          assert.equal(run1.provenanceSummary.sentAttachments.reconstructed, 5);
          assert.equal(run1.provenanceSummary.sentAttachments.missing, 2);

          // Verify minor fixes: Easi nextActionNote, Leonardo duplicate reference cleared, Guide Social letter.
          const easiDetail = getApplicationDetail(ctx, 1);
          assert.equal(
            easiDetail?.nextActionNote,
            "Recontacter M. Dupont",
          );

          const gsDetail = getApplicationDetail(ctx, 2);
          const gsLetter = gsDetail?.documents.find((d) => d.kind === "letter");
          assert.equal(gsLetter?.provenance, "original");
          assert.equal(
            gsLetter?.provenanceSource,
            "Guide Social confirmation email 2026-11-12",
          );

          const leoDetail = getApplicationDetail(ctx, 4);
          assert.equal(
            leoDetail?.offerUrl,
            "https://be.indeed.com/viewjob?jk=abc123",
          );
          assert.equal(leoDetail?.reference, null);

          // Idempotency check
          const run2 = migrateV1Data(ctx, { dryRun: false });
          assert.equal(run2.insertedCounts.applications, 0);
          assert.equal(run2.insertedCounts.documents, 0);
          assert.equal(run2.insertedCounts.sentAttachments, 0);

          // 3. Per-application subfolder `--originals-dir` import (two different physical eval files!)
          const originalsRoot = path.join(dir, "authentic-originals");
          mkdirSync(path.join(originalsRoot, "02-easi"), { recursive: true });
          mkdirSync(path.join(originalsRoot, "10-nn"), { recursive: true });
          const easiRealCv = Buffer.from(
            "%PDF-1.4 AUTHENTIC EASI SEPT CV 73KB",
          );
          const easiRealEval = Buffer.from(
            "%PDF-1.4 AUTHENTIC EASI EVAL 1.8MB",
          );
          const nnRealEval = Buffer.from("%PDF-1.4 AUTHENTIC NN EVAL 336KB");
          writeFileSync(
            path.join(originalsRoot, "02-easi", "Simon_Fontaine_CV_FR.pdf"),
            easiRealCv,
          );
          writeFileSync(
            path.join(
              originalsRoot,
              "02-easi",
              "Simon_Fontaine_Eval_Stage.pdf",
            ),
            easiRealEval,
          );
          writeFileSync(
            path.join(
              originalsRoot,
              "10-nn",
              "Simon_Fontaine_Evaluation_Stage_3D-Side.pdf",
            ),
            nnRealEval,
          );

          // Dry-run matching report first
          const origDry = importOriginalsFromDir(ctx, originalsRoot, {
            dryRun: true,
            sourceLabel: "Outlook & Workday exports",
          });
          assert.equal(origDry.attachedCount, 3);
          assert.equal(origDry.missingPlaceholdersCleared, 2);

          // Real originals import keeps reconstructed CV v1 AND adds original CV v2!
          const origRun = importOriginalsFromDir(ctx, originalsRoot, {
            dryRun: false,
            sourceLabel: "Outlook & Workday exports",
          });
          assert.equal(origRun.attachedCount, 3);

          const easiAfter = getApplicationDetail(ctx, 1);
          const easiCvDocs =
            easiAfter?.documents.filter((d) => d.kind === "cv") ?? [];
          assert.equal(easiCvDocs.length, 2);
          assert.ok(easiCvDocs.some((d) => d.provenance === "reconstructed"));
          assert.ok(
            easiCvDocs.some(
              (d) =>
                d.provenance === "original" &&
                d.pdfSha256 === sha256Buffer(easiRealCv),
            ),
          );

          // Two different physical internship evaluation files stored cleanly on Easi vs NN!
          const easiEvalAtt = easiAfter?.sentAttachments.find(
            (a) => a.kind === "internship_eval",
          );
          const nnEvalAtt = getApplicationDetail(ctx, 3)?.sentAttachments.find(
            (a) => a.kind === "internship_eval",
          );
          assert.equal(easiEvalAtt?.label, "Simon_Fontaine_Eval_Stage.pdf");
          assert.equal(easiEvalAtt?.provenance, "original");
          assert.equal(
            nnEvalAtt?.label,
            "Simon_Fontaine_Evaluation_Stage_3D-Side.pdf",
          );
          assert.equal(nnEvalAtt?.provenance, "original");
          assert.notEqual(easiEvalAtt?.fileSha256, nnEvalAtt?.fileSha256);

          // Forem proof bundle prefers original on Easi CV and appends _RECONSTITUE on NN CV!
          const foremReport = buildForemReport(
            ctx,
            { from: "2026-08-04", to: "2026-12-01" },
            "2026-12-01",
          );
          const proofZip = buildForemProofBundleZip(
            ctx,
            foremReport,
            Buffer.from("%PDF-1.4 report"),
          );
          const proofEntries = readZip(proofZip);
          const paths = [...proofEntries.keys()];
          assert.ok(
            paths.some((p) => p.endsWith("01-Easi/Simon_Fontaine_CV_FR.pdf")),
            `expected original Easi CV in proof bundle: ${paths.join(", ")}`,
          );
          assert.ok(
            paths.some((p) =>
              p.includes("NN/Simon_Fontaine_CV_FR_RECONSTITUE.pdf"),
            ),
            `expected _RECONSTITUE label on reconstructed NN CV: ${paths.join(", ")}`,
          );

          // 4. Email `.eml` MIME parser & application suggestion
          const pdfB64 = Buffer.from("%PDF-1.4 email cv").toString("base64");
          const sampleEml = Buffer.from(
            [
              "Date: Tue, 17 Nov 2026 10:15:00 +0100",
              "From: careers@nn.be",
              "To: simon.fontaine@live.com",
              "Subject: Confirmation de votre candidature chez NN",
              'Content-Type: multipart/mixed; boundary="BOUND"',
              "",
              "--BOUND",
              "Content-Type: text/plain; charset=utf-8",
              "",
              "Merci pour votre candidature spontanee chez NN.",
              "--BOUND",
              'Content-Type: application/pdf; name="Simon_Fontaine_CV_FR.pdf"',
              "Content-Transfer-Encoding: base64",
              'Content-Disposition: attachment; filename="Simon_Fontaine_CV_FR.pdf"',
              "",
              pdfB64,
              "--BOUND--",
            ].join("\r\n"),
            "utf8",
          );
          const parsedEmail = parseEmailFile("nn-confirm.eml", sampleEml);
          assert.equal(parsedEmail.dateIso, "2026-11-17");
          assert.equal(parsedEmail.from, "careers@nn.be");
          assert.equal(parsedEmail.attachments.length, 1);
          assert.equal(parsedEmail.attachments[0].suggestedKind, "cv");
          const suggestions = suggestApplicationsForEmail(ctx, parsedEmail);
          assert.equal(suggestions[0]?.companyName, "NN");

          // 5. Secondary backup mirror (daily + weekly) & >7-day stale health check
          updateSettings(ctx, { backupMirrorDir: mirrorDir });
          const dailyRes = createDailySnapshot(ctx, { today: "2026-12-01" });
          assert.ok(dailyRes.mirrorPath && existsSync(dailyRes.mirrorPath));
          const weeklyRes = createWeeklyFullZipBackup(ctx, {
            today: "2026-12-01",
          });
          assert.ok(weeklyRes.mirrorPath && existsSync(weeklyRes.mirrorPath));
          assert.equal(getBackupHealth(ctx, new Date()).isStale, false);
          assert.equal(
            getBackupHealth(ctx, new Date(Date.now() + 9 * 86_400_000)).isStale,
            true,
          );
        } finally {
          ctx.close();
        }
      });
    });
  });
});
