import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
} from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { inflateRawSync } from "node:zlib";
import { closePdfBrowser } from "@portfolio/documents";
import {
  daysBetween,
  formatDate,
  inRange,
  isDue,
  isFuzzyDate,
  parseDateInput,
} from "../tracker/dates";
import { reportWorkbook } from "../tracker/export/excel";
import { renderReportPdf, splitLongLine } from "../tracker/export/pdf";
import {
  type Application,
  acknowledgedOn,
  companyKey,
  emptyJobSearch,
  type JobSearch,
  likelyDuplicate,
  respondedOn,
  sameCompany,
  todos,
  validate,
} from "../tracker/model";
import { buildReport } from "../tracker/report";
import { createTracker, isAllowed } from "../tracker/server";
import { Store } from "../tracker/store";

after(async () => {
  await closePdfBrowser();
});

const app = (
  fields: Partial<Application> & Pick<Application, "id" | "company">,
): Application => ({
  date: "2026-10-01",
  kind: "offer",
  status: "sent",
  events: [],
  ...fields,
});

const sample = (): JobSearch => ({
  ...emptyJobSearch(),
  owner: { name: "Test Person", since: "2026-08-04" },
  applications: [
    app({
      id: 1,
      company: "Acme S.A.",
      position: "Développeur",
      date: "2026-08-10",
      // A long link must wrap in the PDF (and not crash it).
      reference:
        "https://be.indeed.com/viewjob?jk=b52be2ee068e10d3&from=serp&vjs=3",
      notes: "PRIVATE NOTE",
      verify: "PRIVATE CHECK",
      events: [
        { date: "2026-08-10", kind: "acknowledged" },
        { date: "2026-08-12", kind: "invitation", note: "Test & <entretien>" },
        { date: "2026-08-30", kind: "rejection" },
      ],
      status: "rejected",
    }),
    app({
      id: 2,
      company: "ACME (bureau de Wavre)",
      position: "Analyste",
      date: "2026-09?",
    }),
    app({
      id: 3,
      company: "Bounce Corp",
      date: "2026-10-02",
      status: "undelivered",
    }),
    app({ id: 4, company: "Before", date: "2026-07-01" }),
  ],
  activities: [
    {
      id: 1,
      date: "2026-08-04",
      kind: "forem",
      organisation: "Le Forem",
      title: "Inscription",
    },
    {
      id: 2,
      date: "2027-01-10",
      kind: "training",
      organisation: "Technobel",
      title: "Formation",
    },
  ],
});

describe("tracker: dates", () => {
  test("reads dates the way they are typed in Belgium", () => {
    assert.equal(parseDateInput("09/08/2026"), "2026-08-09");
    assert.equal(parseDateInput("9/8/26"), "2026-08-09");
    assert.equal(parseDateInput("09.08.2026"), "2026-08-09");
    assert.equal(parseDateInput("2026-08-09"), "2026-08-09");
    assert.equal(parseDateInput("08/2026"), "2026-08");
    assert.equal(parseDateInput("2026"), "2026");
    assert.equal(parseDateInput("09/08/2026 ?"), "2026-08-09?");
    assert.equal(parseDateInput("~08/2026"), "2026-08?");
    assert.equal(parseDateInput(""), "");
    assert.equal(parseDateInput("31/02/2026"), null);
    assert.equal(parseDateInput("demain"), null);
  });

  test("formats and round-trips partial and uncertain dates", () => {
    for (const date of [
      "2026-08-09",
      "2026-08",
      "2026",
      "2026-08-09?",
      "2026-08?",
    ]) {
      assert.ok(isFuzzyDate(date), date);
      assert.equal(parseDateInput(formatDate(date)), date);
    }
    assert.equal(formatDate("2026-08-09?"), "09/08/2026 ?");
    assert.ok(!isFuzzyDate("2026-13-01"));
  });

  test("a partial date overlaps a period, and a month is due when it starts", () => {
    assert.ok(inRange("2026-08", "2026-08-15", "2026-12-31"));
    assert.ok(!inRange("2026-07", "2026-08-01", "2026-12-31"));
    assert.ok(inRange("2026-08-09?", "2026-08-01", "2026-08-31"));
    assert.ok(isDue("2026-12", "2026-12-01"));
    assert.ok(!isDue("2026-12", "2026-11-30"));
    assert.equal(daysBetween("2026-10-01", "2026-10-22"), 21);
  });
});

describe("tracker: data", () => {
  test("a mistake in the file names the record and the field", () => {
    const data = sample() as unknown as {
      applications: Record<string, unknown>[];
    };
    data.applications[0].date = "09/08/2026";
    assert.throws(
      () => validate(data),
      /applications\[0\] \(Acme S\.A\.\)\.date/,
    );
    data.applications[0].date = "2026-08-09";
    data.applications[0].compnay = "typo";
    assert.throws(() => validate(data), /unknown field `compnay`/);
  });

  test("acknowledgment and response dates come from the timeline", () => {
    const [first, second] = sample().applications;
    assert.equal(acknowledgedOn(first), "2026-08-10");
    assert.equal(respondedOn(first), "2026-08-12");
    assert.equal(respondedOn(second), undefined);
  });

  test("the same company is recognised despite case, accents, brackets and legal form", () => {
    assert.equal(companyKey("Acme S.A."), companyKey("ACME (bureau de Wavre)"));
    assert.equal(
      companyKey("Mutualité chrétienne"),
      companyKey("Mutualite Chretienne"),
    );
    const data = sample();
    assert.deepEqual(
      sameCompany(data.applications[1], data.applications).map((a) => a.id),
      [1],
    );
    // A second application to the same company is fine; the same position again is probably a mistake.
    assert.equal(
      likelyDuplicate(
        { id: 0, company: "acme", position: "Comptable" },
        data.applications,
      ),
      undefined,
    );
    assert.equal(
      likelyDuplicate(
        { id: 0, company: "acme", position: "développeur" },
        data.applications,
      )?.id,
      1,
    );
  });

  test("to-do: reminders that are due, applications without news, things to check", () => {
    const data = sample();
    data.applications[3].remind = "2026-12";
    const list = todos(data, "2026-12-01");
    assert.ok(
      list.some((t) => t.kind === "remind" && t.href === "/applications/4"),
    );
    assert.ok(
      list.some((t) => t.kind === "follow-up" && t.href === "/applications/2"),
    );
    assert.ok(
      list.some((t) => t.kind === "verify" && t.href === "/applications/1"),
    );
    // Undelivered and closed applications are not waiting for news.
    assert.ok(
      !list.some(
        (t) =>
          t.href === "/applications/3" ||
          (t.kind === "follow-up" && t.href === "/applications/1"),
      ),
    );
  });
});

describe("tracker: report and exports", () => {
  const report = buildReport(
    sample(),
    { from: "2026-08-04", to: "2026-12-01" },
    "2026-12-01",
  );

  test("covers the period only and never shows private notes", () => {
    assert.deepEqual(
      report.applications.map((r) => r.number),
      [1, 2, 3],
    );
    assert.deepEqual(
      report.activities.map((r) => r.title),
      ["Inscription"],
    );
    assert.ok(report.hasUncertainDates);
    assert.match(report.summary.join("\n"), /1 non transmise/);
    assert.doesNotMatch(JSON.stringify(report), /PRIVATE/);
  });

  test("the PDF renders", async () => {
    const pdf = await renderReportPdf(report);
    assert.ok(pdf.toString("latin1").startsWith("%PDF-"));
  });

  test("long links are cut into lines that fit a PDF column", () => {
    const url =
      "Réf. https://be.indeed.com/viewjob?jk=b52be2ee068e10d3&from=serp";
    const lines = splitLongLine(url);
    assert.ok(lines.length > 1);
    assert.ok(
      lines.every((line) => line.length <= 24),
      lines.join(" | "),
    );
    assert.equal(lines.join("").replaceAll(" ", ""), url.replaceAll(" ", ""));
    assert.deepEqual(splitLongLine("Texte normal, sans mot long."), [
      "Texte normal, sans mot long.",
    ]);
  });

  test("the Excel file is a valid zip with escaped text and real dates", () => {
    const xlsx = reportWorkbook(report);
    assert.equal(xlsx.subarray(0, 2).toString(), "PK");
    // Read the first sheet back out of the zip.
    const files = new Map<string, string>();
    let offset = 0;
    while (xlsx.readUInt32LE(offset) === 0x04034b50) {
      const size = xlsx.readUInt32LE(offset + 18);
      const nameLength = xlsx.readUInt16LE(offset + 26);
      const name = xlsx
        .subarray(offset + 30, offset + 30 + nameLength)
        .toString();
      const start = offset + 30 + nameLength;
      files.set(
        name,
        inflateRawSync(xlsx.subarray(start, start + size)).toString(),
      );
      offset = start + size;
    }
    assert.ok(files.has("[Content_Types].xml") && files.has("xl/workbook.xml"));
    const sheet = files.get("xl/worksheets/sheet1.xml") ?? "";
    assert.match(sheet, /Test &amp; &lt;entretien&gt;/);
    assert.match(sheet, /<c r="B\d+" s="2"><v>46244<\/v>/); // 10/08/2026 as an Excel date
    assert.match(sheet, />09\/2026 \?</); // an uncertain month stays text
  });
});

describe("tracker: server", () => {
  let dir: string;
  let store: Store;
  let server: ReturnType<typeof createTracker>;
  let base: string;
  const post = (
    route: string,
    fields: Record<string, string>,
    headers: Record<string, string> = {},
  ) =>
    fetch(base + route, {
      method: "POST",
      redirect: "manual",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        ...headers,
      },
      body: new URLSearchParams(fields),
    });

  before(async () => {
    dir = mkdtempSync(path.join(tmpdir(), "tracker-"));
    store = new Store(path.join(dir, "job-search.json"));
    server = createTracker(store);
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  after(() => {
    server.close();
    rmSync(dir, { recursive: true, force: true });
  });

  test("records an application, asks before a duplicate, and follows its timeline", async () => {
    const fields = {
      date: "14/10/2026",
      company: "MeTech",
      position: "Junior Developer",
      kind: "offer",
      channel: "Email",
      acknowledged: "15/10/2026",
    };
    let res = await post("/applications", fields);
    assert.equal(res.status, 303);
    assert.equal(res.headers.get("location"), "/applications/1?ok=created");
    assert.deepEqual(store.read().applications[0].events, [
      { date: "2026-10-15", kind: "acknowledged" },
    ]);

    res = await post("/applications", fields);
    assert.equal(res.status, 409, "same company and position: asks first");
    res = await post("/applications", { ...fields, confirmDuplicate: "1" });
    assert.equal(res.status, 303);
    assert.equal(store.read().applications.length, 2);

    res = await post("/applications/1/events", {
      date: "20/10/2026",
      kind: "rejection",
      note: "Non",
    });
    assert.equal(res.status, 303);
    assert.equal(store.read().applications[0].status, "rejected");
    // An older event added later does not change the current status.
    res = await post("/applications/1/events", {
      date: "16/10/2026",
      kind: "invitation",
    });
    assert.equal(store.read().applications[0].status, "rejected");
    assert.deepEqual(
      store.read().applications[0].events.map((e) => e.kind),
      ["acknowledged", "invitation", "rejection"],
    );

    res = await post("/applications", {
      ...fields,
      date: "le 14 octobre",
      company: "",
    });
    assert.equal(res.status, 400);
    const page = await res.text();
    assert.match(page, /Date non reconnue/);
    assert.match(page, /value="le 14 octobre"/, "what was typed is kept");

    for (const route of [
      "/",
      "/applications/1",
      "/activities",
      "/report",
      "/export/releve.pdf",
      "/export/releve.xlsx",
    ])
      assert.equal((await fetch(base + route)).status, 200, route);
  });

  test("keeps a daily backup before changing the file", () => {
    assert.ok(existsSync(store.file));
    const backups = readdirSync(path.join(dir, "backups"));
    assert.equal(backups.length, 1);
    assert.ok(
      readFileSync(path.join(dir, "backups", backups[0]), "utf8").includes(
        '"version": 1',
      ),
    );
  });

  test("refuses forms sent from another website and foreign host names", async () => {
    const res = await post(
      "/applications/1/delete",
      {},
      { origin: "https://evil.example" },
    );
    assert.equal(res.status, 403);
    assert.equal(store.read().applications.length, 2);
    const ok = {
      method: "POST",
      headers: { host: "localhost:4310", origin: "http://localhost:4310" },
    };
    assert.ok(isAllowed(ok, 4310));
    assert.ok(
      !isAllowed(
        { method: "GET", headers: { host: "evil.example:4310" } },
        4310,
      ),
    );
    assert.ok(
      !isAllowed(
        { ...ok, headers: { ...ok.headers, "sec-fetch-site": "cross-site" } },
        4310,
      ),
    );
  });
});

test("tracker: the data file is never committed", () => {
  const ignored = (file: string) => {
    try {
      execFileSync("git", ["check-ignore", "-q", file]);
      return true;
    } catch {
      return false;
    }
  };
  assert.ok(ignored("private/job-search.json"));
  assert.ok(ignored("private/backups/job-search-2026-12-01.json"));
});

test("tracker: the website does not import it", () => {
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
      entry.isDirectory()
        ? walk(path.join(dir, entry.name))
        : /\.tsx?$/.test(entry.name)
          ? [path.join(dir, entry.name)]
          : [],
    );
  for (const file of walk("apps/web/src"))
    assert.doesNotMatch(
      readFileSync(file, "utf8"),
      /from\s+["'][^"']*tracker[/"']/,
      `${file} imports the tracker`,
    );
});
