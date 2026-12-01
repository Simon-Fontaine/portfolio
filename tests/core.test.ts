import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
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
  classifyDocumentFilename,
  convertActivityToApplication,
  createActivity,
  createApplication,
  createDailySnapshot,
  createDocument,
  createEvent,
  createWeeklyFullZipBackup,
  createZip,
  detectRepeatApplications,
  duplicateDocumentAsNewVersion,
  exportJsonBackup,
  exportZipBackup,
  fetchOfferMetadata,
  formatFuzzyDate,
  formatOriginalsImportReport,
  getApplicationDetail,
  getBackupHealth,
  getDashboardTriage,
  importOriginalsFromDir,
  isDueOn,
  isoWeekInfo,
  isPrivateIpAddress,
  isSafePublicOfferUrl,
  markApplicationAsApplied,
  migrateV1Data,
  normalizeCompanyName,
  openHubDb,
  openInMemoryHubDb,
  overlapsPeriod,
  parseBackupInput,
  parseEmailFile,
  parseFuzzyDateInput,
  parseOfferHtml,
  previewBackupImport,
  readZip,
  resolveSafeDataPath,
  restoreApplication,
  sanitizeFilename,
  sanitizeUntrustedHtml,
  saveOfferHtmlSnapshot,
  searchHub,
  sha256Buffer,
  softDeleteApplication,
  storeBinaryFile,
  suggestApplicationsForEmail,
  todayBrussels,
  UploadValidationError,
  updateDocument,
  updateSettings,
  validateUploadFile,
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
              k.startsWith("preuves/candidatures/01-Odoo_S.A/"),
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

// ── Granular coverage ported from legacy tracker.test.ts ─────────────────────

describe("core: Belgian fuzzy dates (ported coverage)", () => {
  test("reads Belgian day, month, year, and uncertain dates and rejects invalid ones", () => {
    assert.deepEqual(parseFuzzyDateInput("9/8/2026"), {
      value: "2026-08-09",
      precision: "day",
      uncertain: false,
    });
    assert.deepEqual(parseFuzzyDateInput("08/2026"), {
      value: "2026-08",
      precision: "month",
      uncertain: false,
    });
    assert.deepEqual(parseFuzzyDateInput("09/08/2026 ?"), {
      value: "2026-08-09",
      precision: "day",
      uncertain: true,
    });
    assert.equal(parseFuzzyDateInput("31/02/2026"), null);
    assert.equal(parseFuzzyDateInput("not-a-date"), null);
  });

  test("formats and round-trips partial and uncertain dates", () => {
    for (const raw of [
      "19/11/2026",
      "08/2026",
      "2026",
      "12/2026 ?",
      "09/08/2026 ?",
    ]) {
      const parsed = parseFuzzyDateInput(raw);
      assert.ok(parsed, `failed to parse ${raw}`);
      const formatted = formatFuzzyDate(
        parsed.value,
        parsed.precision,
        parsed.uncertain,
      );
      assert.deepEqual(parseFuzzyDateInput(formatted), parsed);
    }
  });

  test("partial date overlaps a period and a month reminder becomes due on day 1", () => {
    assert.equal(
      overlapsPeriod("2026-08", "month", {
        from: "2026-08-15",
        to: "2026-09-01",
      }),
      true,
    );
    assert.equal(
      overlapsPeriod("2026-07", "month", {
        from: "2026-08-01",
        to: "2026-09-01",
      }),
      false,
    );
    assert.equal(isDueOn("2026-12", "month", "2026-11-30"), false);
    assert.equal(isDueOn("2026-12", "month", "2026-12-01"), true);
  });
});

describe("core: validation, company normalization, timeline derivation, triage & exports (ported coverage)", () => {
  test("Zod validation error names the offending field on bad input", () => {
    const ctx = openInMemoryHubDb();
    try {
      assert.throws(
        () =>
          createApplication(ctx, {
            companyName: "TestCo",
            date: "bad-date",
            status: "not_a_real_status",
          }),
        (err: unknown) => {
          const msg = err instanceof Error ? err.message : String(err);
          return msg.includes("status") || msg.includes("date");
        },
      );
    } finally {
      ctx.close();
    }
  });

  test("acknowledgment and response dates are derived strictly from the timeline", () => {
    const ctx = openInMemoryHubDb();
    try {
      const app = createApplication(ctx, {
        companyName: "DeriveCo",
        position: "Dev",
        date: "2026-11-01",
        status: "sent",
      });
      createEvent(ctx, {
        applicationId: app.id,
        date: "2026-11-02",
        kind: "acknowledged",
      });
      createEvent(ctx, {
        applicationId: app.id,
        date: "2026-11-05",
        kind: "interview",
        note: "Technical screen",
      });
      const report = buildForemReport(ctx, {
        from: "2026-11-01",
        to: "2026-11-30",
      });
      assert.equal(report.applications.length, 1);
      assert.equal(report.applications[0].acknowledgedFormatted, "02/11/2026");
      assert.equal(report.applications[0].respondedFormatted, "05/11/2026");
      assert.equal(report.applications[0].statusKey, "in_progress");
    } finally {
      ctx.close();
    }
  });

  test("same company is recognized despite case, accents, brackets, and legal form", () => {
    assert.equal(
      normalizeCompanyName("Odoo S.A. (Louvain-la-Neuve)"),
      normalizeCompanyName("ODOO"),
    );
    assert.equal(
      normalizeCompanyName("Éasi SRL"),
      normalizeCompanyName("easi"),
    );
    assert.equal(
      normalizeCompanyName("Mutualité chrétienne ASBL"),
      normalizeCompanyName("mutualite chretienne"),
    );
  });

  test("dashboard triage lists due reminders, stale waiting apps, and verify flags", () => {
    const ctx = openInMemoryHubDb();
    try {
      createApplication(ctx, {
        companyName: "DueCo",
        position: "Dev",
        date: "2026-11-25",
        status: "on_hold",
        nextActionAt: "2026-12",
        nextActionNote: "Follow up in Dec",
      });
      createApplication(ctx, {
        companyName: "StaleCo",
        position: "Dev",
        date: "2026-10-01",
        status: "sent",
      });
      createApplication(ctx, {
        companyName: "VerifyCo",
        position: "Dev",
        date: "2026-11-28",
        status: "sent",
        verify: "Double-check email address",
      });
      const { triage } = getDashboardTriage(ctx, "2026-12-01");
      assert.ok(
        triage.some(
          (t) => t.kind === "next_action" && t.title.includes("DueCo"),
        ),
      );
      assert.ok(
        triage.some((t) => t.kind === "stale" && t.title.includes("StaleCo")),
      );
      assert.ok(
        triage.some(
          (t) =>
            t.kind === "verify_application" && t.title.includes("VerifyCo"),
        ),
      );
    } finally {
      ctx.close();
    }
  });

  test("Forem report covers only the chosen period and never leaks drafts or private notes", () => {
    const ctx = openInMemoryHubDb();
    try {
      createApplication(ctx, {
        companyName: "BeforePeriodCo",
        position: "Dev",
        date: "2026-07-01",
        status: "sent",
      });
      createApplication(ctx, {
        companyName: "InPeriodCo",
        position: "Dev",
        date: "2026-11-10",
        status: "sent",
        notes: "PRIVATE_SECRET_DO_NOT_EXPORT",
        verify: "PRIVATE_VERIFY_FLAG",
      });
      createApplication(ctx, {
        companyName: "DraftOnlyCo",
        position: "Dev",
        date: "2026-11-12",
        status: "draft",
      });
      const report = buildForemReport(ctx, {
        from: "2026-11-01",
        to: "2026-11-30",
      });
      assert.deepEqual(
        report.applications.map((a) => a.company),
        ["InPeriodCo"],
      );
      const serialized = JSON.stringify(report);
      assert.ok(!serialized.includes("PRIVATE_SECRET_DO_NOT_EXPORT"));
      assert.ok(!serialized.includes("PRIVATE_VERIFY_FLAG"));
    } finally {
      ctx.close();
    }
  });

  test("Forem XLSX is a valid 3-sheet ZIP with escaped XML text and real Excel dates", () => {
    const ctx = openInMemoryHubDb();
    try {
      createApplication(ctx, {
        companyName: 'R&D <Alpha> "Beta"',
        position: "Engineer & QA",
        date: "2026-11-15",
        status: "sent",
      });
      const report = buildForemReport(ctx, {
        from: "2026-11-01",
        to: "2026-11-30",
      });
      const xlsx = buildForemXlsx(report);
      const entries = readZip(xlsx);
      assert.ok(entries.has("xl/worksheets/sheet1.xml"));
      assert.ok(entries.has("xl/worksheets/sheet2.xml"));
      assert.ok(entries.has("xl/worksheets/sheet3.xml"));
      const sheet1 =
        entries.get("xl/worksheets/sheet1.xml")?.toString("utf8") ?? "";
      assert.ok(sheet1.includes("R&amp;D &lt;Alpha&gt; &quot;Beta&quot;"));
      // Real Excel date cells use style index s="3" with numeric serial value.
      assert.match(sheet1, /s="3"><v>\d+<\/v>/);
    } finally {
      ctx.close();
    }
  });

  test("duplicate detection flags same company & position within 30 days", () => {
    const ctx = openInMemoryHubDb();
    try {
      createApplication(ctx, {
        companyName: "Odoo S.A.",
        position: "Software Engineer",
        date: "2026-11-10",
        status: "sent",
      });
      const dup = detectRepeatApplications(
        ctx,
        "ODOO",
        "software engineer",
        "2026-11-20",
      );
      assert.ok(dup.likelyDuplicate);
      const nonDup = detectRepeatApplications(
        ctx,
        "ODOO",
        "Security Engineer",
        "2026-11-20",
      );
      assert.equal(nonDup.likelyDuplicate, null);
      assert.equal(nonDup.previousApplications.length, 1);
    } finally {
      ctx.close();
    }
  });

  test("daily snapshots prune older backups beyond retention limit", () => {
    withTempDir((dir) => {
      const ctx = openHubDb(dir);
      try {
        createDailySnapshot(ctx, { today: "2026-11-01", retentionDays: 2 });
        createDailySnapshot(ctx, { today: "2026-11-02", retentionDays: 2 });
        const third = createDailySnapshot(ctx, {
          today: "2026-11-03",
          retentionDays: 2,
        });
        assert.deepEqual(third.pruned, ["hub-2026-11-01.sqlite"]);
        const remaining = readdirSync(path.join(dir, "backups")).filter((f) =>
          f.endsWith(".sqlite"),
        );
        assert.deepEqual(remaining.sort(), [
          "hub-2026-11-02.sqlite",
          "hub-2026-11-03.sqlite",
        ]);
      } finally {
        ctx.close();
      }
    });
  });

  test("private hub database, files, and backups are git-ignored", () => {
    for (const rel of [
      "private/hub.sqlite",
      "private/backups/hub-2026-12-01.sqlite",
      "private/files/sent/sample.pdf",
    ]) {
      const res = spawnSync("git", ["check-ignore", "-q", rel]);
      assert.equal(res.status, 0, `${rel} must be git-ignored`);
    }
  });
});

// ── Security & Untrusted Content Hardening ───────────────────────────────────

describe("core: security hardening (HTML sanitization, path safety, ZIP bombs, uploads, SSRF)", () => {
  test("sanitizeUntrustedHtml strips scripts, iframes, forms, event handlers, javascript: URLs, and external resources", () => {
    const hostile = [
      '<html><head><link rel="stylesheet" href="https://evil.example/a.css"><base href="https://evil.example/">',
      '<meta http-equiv="refresh" content="0;url=https://evil.example">',
      "<style>@import url('https://evil.example/x.css'); body { background: url(https://evil.example/track.png); color: #111; }</style>",
      "</head><body>",
      "<script>fetch('/api/backup/json')</script>",
      '<iframe src="https://evil.example/frame"></iframe>',
      '<form action="/api/backup/import"><input name="x"><button>Go</button></form>',
      '<img src="https://evil.example/pixel.png" onerror="window.__xss=1">',
      '<img src="data:image/png;base64,iVBORw0KGgo=" alt="ok">',
      '<a href="javascript:alert(1)" onclick="steal()">Bad Link</a>',
      "<p>Safe Offer Text</p>",
      "</body></html>",
    ].join("");

    const clean = sanitizeUntrustedHtml(hostile);
    assert.ok(!/<script/i.test(clean));
    assert.ok(!/<iframe/i.test(clean));
    assert.ok(!/<form/i.test(clean));
    assert.ok(!/<link/i.test(clean));
    assert.ok(!/<base/i.test(clean));
    assert.ok(!/http-equiv/i.test(clean));
    assert.ok(!/onerror\s*=/i.test(clean));
    assert.ok(!/onclick\s*=/i.test(clean));
    assert.ok(!/javascript:/i.test(clean));
    assert.ok(!/https:\/\/evil\.example/i.test(clean));
    assert.ok(clean.includes("data:image/png;base64,iVBORw0KGgo="));
    assert.ok(clean.includes("Safe Offer Text"));
  });

  test("saveOfferHtmlSnapshot sanitizes hostile HTML before writing to disk", () => {
    withTempDir((dir) => {
      const ctx = openHubDb(dir);
      try {
        const app = createApplication(ctx, {
          companyName: "SnapCo",
          position: "Dev",
          date: "2026-12-01",
        });
        const { stored } = saveOfferHtmlSnapshot(
          ctx,
          app.id,
          '<div>Hello</div><script>fetch("/api/backup/json")</script><img src="x" onerror="alert(1)">',
        );
        const onDisk = resolveSafeDataPath(ctx.dataDir, stored.relPath);
        assert.match(stored.relPath, /^files\/snapshots\/[0-9a-f]{64}\.html$/);
        assert.ok(existsSync(onDisk));
        const content = readZip(
          createZip([{ name: "snap.html", data: Buffer.from(onDisk) }]),
        );
        assert.ok(content.has("snap.html"));
        const raw = readFileSync(onDisk, "utf8");
        assert.ok(!raw.includes("<script"));
        assert.ok(!raw.includes("onerror"));
        assert.ok(raw.includes("Hello"));
      } finally {
        ctx.close();
      }
    });
  });

  test("storeBinaryFile uses pure hash-based generated filenames and sanitizeFilename/resolveSafeDataPath block traversal & symlinks", () => {
    withTempDir((dir) => {
      const stored = storeBinaryFile(
        dir,
        "evidence",
        "../../../C:\\Windows\\System32\\..\\evil-file.pdf",
        Buffer.from("%PDF-1.4 safe"),
      );
      assert.match(stored.relPath, /^files\/evidence\/[0-9a-f]{64}\.pdf$/);
      assert.ok(!stored.relPath.includes("evil"));
      assert.ok(!stored.relPath.includes(".."));

      assert.equal(sanitizeFilename("../../../etc/passwd"), "passwd");
      assert.equal(sanitizeFilename("C:\\Users\\evil\\..\\pwn.pdf"), "pwn.pdf");

      for (const bad of [
        "../outside.txt",
        "files/../../outside.txt",
        "/etc/passwd",
        "C:\\Windows\\win.ini",
        "files/evidence/foo\\bar.pdf",
        "files/evidence/bad\0name.pdf",
      ]) {
        assert.throws(
          () => resolveSafeDataPath(dir, bad),
          /rejected|outside|traversal/i,
        );
      }

      // Symlink rejection inside HUB_DATA_DIR (best-effort if platform permits symlink creation)
      const targetDir = path.join(dir, "files", "evidence");
      mkdirSync(targetDir, { recursive: true });
      const linkPath = path.join(targetDir, "sym.pdf");
      try {
        symlinkSync(path.join(dir, "outside.txt"), linkPath);
        assert.throws(
          () => resolveSafeDataPath(dir, "files/evidence/sym.pdf"),
          /symlink/i,
        );
      } catch (err) {
        // Windows without Developer Mode may return EPERM for symlinkSync; ignore only EPERM.
        if ((err as NodeJS.ErrnoException)?.code !== "EPERM") throw err;
      }
    });
  });

  test("readZip & parseBackupInput reject zip-slip paths, POSIX symlinks, excess entries, and zip bombs", () => {
    // Craft a ZIP with a malicious traversal filename directly via raw header patching
    const normalZip = createZip([
      { name: "aaaa/bbbb.txt", data: Buffer.from("hello") },
    ]);
    const zipSlip = Buffer.from(normalZip);
    const needle = Buffer.from("aaaa/bbbb.txt");
    const replacement = Buffer.from("../../pwn.txt");
    let idx = zipSlip.indexOf(needle);
    while (idx >= 0) {
      replacement.copy(zipSlip, idx);
      idx = zipSlip.indexOf(needle, idx + replacement.length);
    }
    assert.throws(() => readZip(zipSlip), /Unsafe ZIP entry path rejected/i);

    // Craft a ZIP with Windows drive letter
    const driveZip = Buffer.from(normalZip);
    const driveRep = Buffer.from("C:/evil01.txt");
    idx = driveZip.indexOf(needle);
    while (idx >= 0) {
      driveRep.copy(driveZip, idx);
      idx = driveZip.indexOf(needle, idx + driveRep.length);
    }
    assert.throws(() => readZip(driveZip), /Unsafe ZIP entry path rejected/i);

    // Craft a ZIP with POSIX symlink external attributes (0o120777 << 16)
    const symZip = Buffer.from(normalZip);
    const centralSig = Buffer.from([0x50, 0x4b, 0x01, 0x02]);
    const cOff = symZip.indexOf(centralSig);
    assert.ok(cOff > 0);
    symZip.writeUInt32LE((0o120777 << 16) >>> 0, cOff + 38);
    assert.throws(() => readZip(symZip), /symlink/i);

    // Excess entry count rejection
    const multiZip = createZip([
      { name: "a.txt", data: Buffer.from("1") },
      { name: "b.txt", data: Buffer.from("2") },
      { name: "c.txt", data: Buffer.from("3") },
    ]);
    assert.throws(
      () => readZip(multiZip, { maxEntries: 2 }),
      /maximum entry count/i,
    );

    // Zip-bomb (highly compressible payload exceeding maxEntryBytes / maxOutputLength)
    const bombPayload = Buffer.alloc(2 * 1024 * 1024, 0x41); // 2 MB of 'A' compresses to ~2 KB
    const bombZip = createZip([{ name: "bomb.txt", data: bombPayload }]);
    assert.throws(
      () =>
        readZip(bombZip, {
          maxEntryBytes: 64 * 1024,
          maxTotalUncompressedBytes: 64 * 1024,
        }),
      /exceeds maximum|ZIP bomb/i,
    );

    // Backup ZIP with unsafe files/ subpath rejected by parseBackupInput
    const badBackupZip = createZip([
      {
        name: "backup.json",
        data: Buffer.from(
          JSON.stringify(exportJsonBackup(openInMemoryHubDb())),
        ),
      },
      { name: "files/unknown/evil.sh", data: Buffer.from("#!/bin/sh") },
    ]);
    assert.throws(
      () => parseBackupInput(badBackupZip),
      /Unsafe backup binary file path/i,
    );
  });

  test("validateUploadFile enforces max upload size and extension/MIME allow-lists", () => {
    assert.throws(
      () =>
        validateUploadFile({
          filename: "huge.pdf",
          mimeType: "application/pdf",
          sizeBytes: 30 * 1024 * 1024,
          maxBytes: 25 * 1024 * 1024,
        }),
      (err: unknown) =>
        err instanceof UploadValidationError && err.statusCode === 413,
    );
    for (const badName of [
      "malware.exe",
      "run.bat",
      "script.ps1",
      "xss.svg",
      "hack.js",
    ]) {
      assert.throws(
        () =>
          validateUploadFile({
            filename: badName,
            mimeType: "application/octet-stream",
            sizeBytes: 128,
          }),
        (err: unknown) =>
          err instanceof UploadValidationError && err.statusCode === 400,
      );
    }
    const ok = validateUploadFile({
      filename: "../../../offer-confirm.pdf",
      mimeType: "application/pdf",
      sizeBytes: 1024,
    });
    assert.equal(ok.sanitizedFilename, "offer-confirm.pdf");
    assert.equal(ok.extension, ".pdf");
  });

  test("parseEmailFile sanitizes malicious attachment filenames and HTML email bodies", () => {
    const maliciousEml = Buffer.from(
      [
        "From: hr@example.com",
        "To: simon@example.com",
        "Subject: Offer details",
        'Content-Type: multipart/mixed; boundary="B"',
        "",
        "--B",
        "Content-Type: text/html; charset=utf-8",
        "",
        '<p>Welcome</p><script>fetch("/api/backup/json")</script><img src="https://evil.example/px.gif" onerror="alert(1)">',
        "--B",
        'Content-Type: application/pdf; name="../../evil\\pwn.pdf"',
        "Content-Transfer-Encoding: base64",
        'Content-Disposition: attachment; filename="../../evil\\pwn.pdf"',
        "",
        Buffer.from("%PDF-1.4 ok").toString("base64"),
        "--B--",
      ].join("\r\n"),
      "utf8",
    );
    const parsed = parseEmailFile("evil.eml", maliciousEml);
    assert.equal(parsed.attachments.length, 1);
    assert.equal(parsed.attachments[0].filename, "pwn.pdf");
    assert.ok(parsed.sanitizedHtmlBody);
    assert.ok(!parsed.sanitizedHtmlBody.includes("<script"));
    assert.ok(!parsed.sanitizedHtmlBody.includes("onerror"));
    assert.ok(!parsed.sanitizedHtmlBody.includes("evil.example"));
    assert.ok(parsed.sanitizedHtmlBody.includes("Welcome"));
  });

  test("offer fetch SSRF guard blocks private/loopback IPs, non-http protocols, private redirects, and oversized bodies", async () => {
    assert.equal(isSafePublicOfferUrl("file:///etc/passwd"), false);
    assert.equal(isSafePublicOfferUrl("ftp://example.com/job"), false);
    assert.equal(isSafePublicOfferUrl("http://127.0.0.1:4310/"), false);
    assert.equal(isSafePublicOfferUrl("http://[::1]:4310/"), false);
    assert.equal(isSafePublicOfferUrl("http://2130706433/"), false);
    assert.equal(
      isSafePublicOfferUrl("http://169.254.169.254/latest/meta-data"),
      false,
    );
    assert.equal(isPrivateIpAddress("127.0.0.1"), true);
    assert.equal(isPrivateIpAddress("::ffff:127.0.0.1"), true);
    assert.equal(isPrivateIpAddress("10.0.0.5"), true);
    assert.equal(isPrivateIpAddress("172.16.0.1"), true);
    assert.equal(isPrivateIpAddress("192.168.1.1"), true);
    assert.equal(isPrivateIpAddress("fc00::1"), true);
    assert.equal(isPrivateIpAddress("93.184.216.34"), false);

    // Redirect to loopback must be blocked before fetching the redirect target
    let calledLoopback = false;
    const redirectResult = await fetchOfferMetadata(
      "https://jobs.example.com/role",
      {
        verifyHost: async (u) => isSafePublicOfferUrl(u),
        fetchImpl: async (input) => {
          const u = String(input);
          if (u.includes("127.0.0.1")) calledLoopback = true;
          return new Response(null, {
            status: 302,
            headers: { location: "http://127.0.0.1:4310/api/backup/json" },
          });
        },
      },
    );
    assert.equal(redirectResult, null);
    assert.equal(calledLoopback, false);

    // Oversized HTML response must return null cleanly
    const hugeResult = await fetchOfferMetadata(
      "https://jobs.example.com/huge",
      {
        maxBytes: 1024,
        verifyHost: async () => true,
        fetchImpl: async () =>
          new Response("x".repeat(4096), {
            status: 200,
            headers: { "content-type": "text/html" },
          }),
      },
    );
    assert.equal(hugeResult, null);
  });

  test("originals-dir dry-run reports exact mapping/provenance/SHA-256 without writes, handles multiple files of the same kind, and matches alternative filenames", () => {
    // 1. Flexible filename classification (legacy & non-current naming)
    assert.equal(
      classifyDocumentFilename("Simon_Fontaine_CL_MeTech.pdf"),
      "letter",
    );
    assert.equal(classifyDocumentFilename("CoverLetter_MeTech.pdf"), "letter");
    assert.equal(
      classifyDocumentFilename("LettreDeMotivation_RTBF.pdf"),
      "letter",
    );
    assert.equal(classifyDocumentFilename("CurriculumVitae2026.pdf"), "cv");
    assert.equal(classifyDocumentFilename("SimonFontaineCV2026.pdf"), "cv");
    assert.equal(classifyDocumentFilename("CV_Stage_2025.pdf"), "cv");
    assert.equal(
      classifyDocumentFilename("Simon_Fontaine_Eval_Stage.pdf"),
      "internship_eval",
    );
    assert.equal(
      classifyDocumentFilename("Simon_Fontaine_Evaluation_Stage_3D-Side.pdf"),
      "internship_eval",
    );
    assert.equal(classifyDocumentFilename("Diplome_Bachelier.pdf"), "other");

    const dataDir = mkdtempSync(path.join(tmpdir(), "portfolio-originals-"));
    const originalsRoot = path.join(dataDir, "originals-source");
    const ctx = openHubDb(dataDir);
    try {
      // Seed 2 Accent Jobs apps (for ambiguity check) + 1 MeTech app with
      // reconstructed CV/letter and a missing internship_eval placeholder.
      const metech = createApplication(ctx, {
        companyName: "MeTech",
        position: "Junior Developer on Z",
        date: "2026-10-14",
        status: "sent",
        language: "fr",
      });
      createApplication(ctx, {
        companyName: "Accent Jobs",
        position: "Dev Web 1",
        date: "2026-09-26",
        status: "sent",
      });
      createApplication(ctx, {
        companyName: "Accent Jobs",
        position: "Dev Web 2",
        date: "2026-10-27",
        status: "sent",
      });

      const reconstructedCv = createDocument(ctx, {
        applicationId: metech.id,
        kind: "cv",
        lang: "fr",
        title: "Simon_Fontaine_CV_FR",
        contentJson: "{}",
      });
      const reconstructedLetter = createDocument(ctx, {
        applicationId: metech.id,
        kind: "letter",
        lang: "fr",
        title: "Simon_Fontaine_LM_MeTech",
        contentJson: "{}",
      });

      // Mark those baseline docs reconstructed and seed a missing internship_eval placeholder.
      ctx.sqlite
        .prepare(
          `UPDATE documents SET provenance = 'reconstructed', locked = 1 WHERE id IN (?, ?)`,
        )
        .run(reconstructedCv.id, reconstructedLetter.id);
      ctx.sqlite
        .prepare(
          `INSERT INTO sent_attachments (application_id, document_id, label, kind, provenance, sent_at, created_at)
           VALUES (?, ?, 'Simon_Fontaine_CV_FR.pdf', 'cv', 'reconstructed', '2026-10-14', '2026-10-14T00:00:00Z'),
                  (?, ?, 'Simon_Fontaine_LM_MeTech.pdf', 'letter', 'reconstructed', '2026-10-14', '2026-10-14T00:00:00Z'),
                  (?, NULL, 'Évaluation de stage 3D-Side', 'internship_eval', 'missing', '2026-10-14', '2026-10-14T00:00:00Z')`,
        )
        .run(
          metech.id,
          reconstructedCv.id,
          metech.id,
          reconstructedLetter.id,
          metech.id,
        );

      // Prepare subfolder with:
      // - legacy cover letter name (`Simon_Fontaine_CL_MeTech.pdf`)
      // - TWO files of the same kind (`cv`: 2 distinct versions + 1 duplicate copy)
      // - TWO files of the same kind (`internship_eval`: first replaces missing, second inserts)
      // - plus an ambiguous folder `accent-jobs/` without ID prefix
      const metechDir = path.join(originalsRoot, `${metech.id}-metech`);
      mkdirSync(metechDir, { recursive: true });
      mkdirSync(path.join(originalsRoot, "accent-jobs"), { recursive: true });
      writeFileSync(
        path.join(metechDir, "Simon_Fontaine_CL_MeTech.pdf"),
        Buffer.from("%PDF-1.4 METECH ORIGINAL CL"),
      );
      writeFileSync(
        path.join(metechDir, "Simon_Fontaine_CV_FR.pdf"),
        Buffer.from("%PDF-1.4 METECH CV V1"),
      );
      writeFileSync(
        path.join(metechDir, "CurriculumVitae_2026_Revised.pdf"),
        Buffer.from("%PDF-1.4 METECH CV V2"),
      );
      writeFileSync(
        path.join(metechDir, "Simon_Fontaine_CV_FR_dup.pdf"),
        Buffer.from("%PDF-1.4 METECH CV V1"), // duplicate SHA-256 of CV V1
      );
      writeFileSync(
        path.join(metechDir, "Simon_Fontaine_Eval_Stage.pdf"),
        Buffer.from("%PDF-1.4 EVAL PART 1"),
      );
      writeFileSync(
        path.join(metechDir, "Simon_Fontaine_Evaluation_Stage_3D-Side.pdf"),
        Buffer.from("%PDF-1.4 EVAL PART 2"),
      );

      // 2. Dry-run: must write NOTHING to DB or files/sent, yet plan exact versions/placeholders/SHA-256.
      const sentDir = path.join(dataDir, "files", "sent");
      const filesBefore = existsSync(sentDir) ? readdirSync(sentDir).length : 0;
      const dry = importOriginalsFromDir(ctx, originalsRoot, {
        dryRun: true,
        sourceLabel: "Sent Outlook Mail",
      });
      const filesAfterDry = existsSync(sentDir)
        ? readdirSync(sentDir).length
        : 0;
      assert.equal(filesAfterDry, filesBefore, "dry-run must not write files");
      assert.equal(
        getApplicationDetail(ctx, metech.id)?.sentAttachments.length,
        3,
        "dry-run must not mutate SQLite",
      );

      assert.equal(dry.dryRun, true);
      assert.equal(dry.attachedCount, 5);
      assert.equal(dry.skippedAlreadyAttached, 1);
      assert.equal(dry.missingPlaceholdersCleared, 1);
      assert.equal(dry.unmatchedFolders.length, 1);
      assert.match(dry.unmatchedFolders[0].reason, /Ambiguous match/);

      const clPlan = dry.matched.find(
        (m) => m.filename === "Simon_Fontaine_CL_MeTech.pdf",
      );
      assert.ok(clPlan);
      assert.equal(clPlan.kind, "letter");
      assert.equal(clPlan.provenanceBefore, "reconstructed");
      assert.equal(clPlan.provenanceAfter, "original");
      assert.equal(clPlan.targetDocument.operation, "create_version");
      assert.equal(clPlan.targetDocument.version, 2);
      assert.match(clPlan.sha256, /^[a-f0-9]{64}$/);

      // Two CV versions get v2 and v3; the duplicate SHA-256 is marked already_attached.
      const cvPlans = dry.matched.filter((m) => m.kind === "cv");
      assert.equal(cvPlans.length, 3);
      assert.deepEqual(
        cvPlans
          .filter((c) => c.action === "attach")
          .map((c) => c.targetDocument.version),
        [2, 3],
      );
      assert.equal(
        cvPlans.filter((c) => c.action === "already_attached").length,
        1,
      );

      // Two internship_eval files: first replaces missing placeholder, second inserts a new row.
      const evalPlans = dry.matched.filter((m) => m.kind === "internship_eval");
      assert.equal(evalPlans.length, 2);
      assert.equal(evalPlans[0].targetAttachment.operation, "replace_missing");
      assert.equal(evalPlans[0].provenanceBefore, "missing");
      assert.equal(evalPlans[1].targetAttachment.operation, "insert");
      assert.equal(evalPlans[1].replacesMissingPlaceholder, false);

      const formatted = formatOriginalsImportReport(dry);
      assert.ok(formatted.includes("DRY RUN"));
      assert.ok(formatted.includes("Simon_Fontaine_CL_MeTech.pdf"));
      assert.ok(formatted.includes("reconstructed → original"));
      assert.ok(formatted.includes(clPlan.sha256));

      // 3. Real run: must match dry-run counts identically and keep reconstructed docs intact.
      const real = importOriginalsFromDir(ctx, originalsRoot, {
        dryRun: false,
        sourceLabel: "Sent Outlook Mail",
      });
      assert.equal(real.attachedCount, dry.attachedCount);
      assert.equal(real.skippedAlreadyAttached, dry.skippedAlreadyAttached);
      assert.equal(
        real.missingPlaceholdersCleared,
        dry.missingPlaceholdersCleared,
      );

      const detail = getApplicationDetail(ctx, metech.id);
      assert.ok(detail);
      // 2 reconstructed docs + 3 newly created original docs (2 CV + 1 CL)
      assert.equal(detail.documents.length, 5);
      assert.equal(
        detail.documents.filter((d) => d.provenance === "reconstructed").length,
        2,
      );
      assert.equal(
        detail.documents.filter((d) => d.provenance === "original").length,
        3,
      );
      // 2 reconstructed attachments + 5 originals (0 missing left!)
      assert.equal(
        detail.sentAttachments.filter((a) => a.provenance === "missing").length,
        0,
      );
      assert.equal(
        detail.sentAttachments.filter(
          (a) => a.kind === "internship_eval" && a.provenance === "original",
        ).length,
        2,
      );

      // 4. Second real run is 100% idempotent (0 new attachments).
      const rerun = importOriginalsFromDir(ctx, originalsRoot, {
        dryRun: false,
      });
      assert.equal(rerun.attachedCount, 0);
      assert.equal(rerun.skippedAlreadyAttached, 6);
    } finally {
      ctx.close();
      rmSync(dataDir, { recursive: true, force: true });
    }
  });
});
