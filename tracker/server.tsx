/**
 * Local job-search tracker: `npm run tracker` → http://localhost:4310
 *
 * A small HTTP server that renders pages with React on the server and saves
 * forms to `private/job-search.json`. It only listens on this computer
 * (127.0.0.1) and refuses requests coming from other websites.
 */
import { spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { compareDates, formatDate, parseDateInput, today } from "./dates";
import { reportWorkbook } from "./export/excel";
import { renderReportPdf } from "./export/pdf";
import {
  type Errors,
  type Fields,
  formFields,
  parseActivity,
  parseApplication,
  parseEvent,
  parseOwner,
} from "./forms";
import {
  type Application,
  DataError,
  type JobSearch,
  likelyDuplicate,
  nextId,
  type Period,
  sortEvents,
  statusAfterEvent,
  type TimelineEvent,
} from "./model";
import { buildReport, defaultPeriod } from "./report";
import { Store } from "./store";
import { ActivitiesPage, ActivityForm, activityFields } from "./ui/activities";
import {
  ApplicationForm,
  ApplicationPage,
  applicationFields,
  type DocumentNames,
} from "./ui/application";
import { Dashboard, type ListFilter } from "./ui/dashboard";
import { ownerFields, ReportPage } from "./ui/report";

const ROOT = process.cwd();
const UI = path.join(import.meta.dirname, "ui");

// ── Responses ───────────────────────────────────────────────────────────────

interface Reply {
  status?: number;
  type?: string;
  headers?: Record<string, string>;
  body: string | Buffer;
}

const html = (page: ReactElement, status = 200): Reply => ({
  status,
  type: "text/html; charset=utf-8",
  body: `<!doctype html>${renderToStaticMarkup(page)}`,
});

const redirect = (location: string): Reply => ({
  status: 303,
  headers: { location },
  body: "",
});

const download = (
  body: Buffer | string,
  type: string,
  filename: string,
): Reply => ({
  type,
  headers: { "content-disposition": `attachment; filename="${filename}"` },
  body,
});

const notFound = (): Reply => ({
  status: 404,
  type: "text/plain; charset=utf-8",
  body: "Page introuvable.",
});

/** Short messages shown after an action (?ok=…). */
const notices: Record<string, string> = {
  created: "Candidature enregistrée.",
  saved: "Modifications enregistrées.",
  event: "Étape ajoutée au suivi.",
  "event-saved": "Étape modifiée.",
  "event-deleted": "Étape supprimée.",
  deleted: "Supprimé.",
  activity: "Démarche enregistrée.",
  owner: "En-tête du relevé enregistré.",
};

// ── Helpers ─────────────────────────────────────────────────────────────────

function documentNames(): DocumentNames {
  const ids = (dir: string) =>
    existsSync(dir)
      ? readdirSync(dir)
          .filter((f) => f.endsWith(".md"))
          .map((f) => f.slice(0, -3))
      : [];
  return {
    cvs: ids(path.join(ROOT, "packages", "content", "cvs")),
    letters: ids(path.join(ROOT, "private", "letters")),
  };
}

/** Event forms prefix their fields ("e2-date") so that ids stay unique on the page. */
const unprefix = (fields: Fields): Fields =>
  Object.fromEntries(
    Object.entries(fields).map(([k, v]) => [k.replace(/^e\d+-/, ""), v]),
  );

/** Add or replace an event, keep the timeline in order, and move the status on when it is the latest step. */
function putEvent(app: Application, event: TimelineEvent, index?: number) {
  const events = [...app.events];
  if (index === undefined) events.push(event);
  else events[index] = event;
  app.events = sortEvents(events);
  const next = statusAfterEvent[event.kind];
  const isLatest = app.events.every(
    (e) => compareDates(e.date, event.date) <= 0,
  );
  if (next && isLatest) app.status = next;
}

function findApplication(data: JobSearch, id: string) {
  return data.applications.find((a) => a.id === Number(id));
}

function periodFrom(
  url: URL,
  data: JobSearch,
): { period: Period; fields: Fields; errors?: Errors } {
  const fallback = defaultPeriod(data);
  const fields: Fields = {
    from: url.searchParams.get("from") ?? formatDate(fallback.from),
    to: url.searchParams.get("to") ?? formatDate(fallback.to),
  };
  const errors: Errors = {};
  const period: Period = {};
  for (const key of ["from", "to"] as const) {
    const parsed = parseDateInput(fields[key]);
    if (parsed === null) errors[key] = "Date non reconnue (jj/mm/aaaa).";
    else if (parsed) period[key] = parsed.replace("?", "");
  }
  // A month or year means its whole length: "to 11/2026" includes 30/11.
  if (period.to?.length === 7) period.to += "-31";
  if (period.to?.length === 4) period.to += "-12-31";
  return {
    period,
    fields,
    errors: Object.keys(errors).length ? errors : undefined,
  };
}

const fileStamp = (period: Period) =>
  [period.from, period.to].filter(Boolean).join("_au_") || today();

// ── Routes ──────────────────────────────────────────────────────────────────

type Handler = (ctx: {
  url: URL;
  params: string[];
  fields: Fields;
  store: Store;
}) => Reply | Promise<Reply>;
const routes: [method: string, pattern: RegExp, handler: Handler][] = [];
const get = (pattern: RegExp, handler: Handler) =>
  routes.push(["GET", pattern, handler]);
const post = (pattern: RegExp, handler: Handler) =>
  routes.push(["POST", pattern, handler]);

get(/^\/$/, ({ url, store }) => {
  const filter = (url.searchParams.get("filter") ?? "all") as ListFilter;
  return html(
    <Dashboard
      data={store.read()}
      now={today()}
      filter={["open", "closed", "all"].includes(filter) ? filter : "all"}
      query={url.searchParams.get("q") ?? ""}
      notice={notices[url.searchParams.get("ok") ?? ""]}
    />,
  );
});

// Applications
get(/^\/applications\/new$/, ({ store }) =>
  html(
    <ApplicationForm
      data={store.read()}
      fields={{ date: formatDate(today()), kind: "offer", status: "sent" }}
      documents={documentNames()}
    />,
  ),
);

post(/^\/applications$/, ({ fields, store }) => {
  const data = store.read();
  const parsed = parseApplication(fields);
  if (!parsed.ok)
    return html(
      <ApplicationForm
        data={data}
        fields={fields}
        errors={parsed.errors}
        documents={documentNames()}
      />,
      400,
    );
  const { acknowledged, ...values } = parsed.value;
  const duplicate = likelyDuplicate({ id: 0, ...values }, data.applications);
  if (duplicate && fields.confirmDuplicate !== "1")
    return html(
      <ApplicationForm
        data={data}
        fields={fields}
        duplicate={duplicate}
        documents={documentNames()}
      />,
      409,
    );
  const id = nextId(data.applications);
  store.update((d) => {
    d.applications.push({
      id,
      ...values,
      events: acknowledged
        ? [{ date: acknowledged, kind: "acknowledged" }]
        : [],
    });
  });
  return redirect(`/applications/${id}?ok=created`);
});

get(/^\/applications\/(\d+)$/, ({ url, params, store }) => {
  const data = store.read();
  const app = findApplication(data, params[0]);
  if (!app) return notFound();
  return html(
    <ApplicationPage
      data={data}
      app={app}
      now={today()}
      notice={notices[url.searchParams.get("ok") ?? ""]}
    />,
  );
});

get(/^\/applications\/(\d+)\/edit$/, ({ params, store }) => {
  const data = store.read();
  const app = findApplication(data, params[0]);
  if (!app) return notFound();
  return html(
    <ApplicationForm
      data={data}
      app={app}
      fields={applicationFields(app)}
      documents={documentNames()}
    />,
  );
});

post(/^\/applications\/(\d+)$/, ({ params, fields, store }) => {
  const data = store.read();
  const app = findApplication(data, params[0]);
  if (!app) return notFound();
  const parsed = parseApplication(fields);
  if (!parsed.ok)
    return html(
      <ApplicationForm
        data={data}
        app={app}
        fields={fields}
        errors={parsed.errors}
        documents={documentNames()}
      />,
      400,
    );
  const { acknowledged: _, ...values } = parsed.value;
  store.update((d) => {
    const target = findApplication(d, params[0]);
    if (target) Object.assign(target, values);
  });
  return redirect(`/applications/${app.id}?ok=saved`);
});

post(/^\/applications\/(\d+)\/delete$/, ({ params, store }) => {
  store.update((d) => {
    d.applications = d.applications.filter((a) => a.id !== Number(params[0]));
  });
  return redirect("/?ok=deleted");
});

post(
  /^\/applications\/(\d+)\/events(?:\/(\d+))?$/,
  ({ params, fields, store }) => {
    const data = store.read();
    const app = findApplication(data, params[0]);
    if (!app) return notFound();
    const index = params[1] === undefined ? undefined : Number(params[1]);
    if (index !== undefined && !app.events[index]) return notFound();
    const values = unprefix(fields);
    const parsed = parseEvent(values);
    if (!parsed.ok)
      return html(
        <ApplicationPage
          data={data}
          app={app}
          now={today()}
          eventFields={values}
          eventErrors={parsed.errors}
        />,
        400,
      );
    store.update((d) => {
      const target = findApplication(d, params[0]);
      if (target) putEvent(target, parsed.value, index);
    });
    return redirect(
      `/applications/${app.id}?ok=${index === undefined ? "event" : "event-saved"}#timeline`,
    );
  },
);

post(/^\/applications\/(\d+)\/events\/(\d+)\/delete$/, ({ params, store }) => {
  store.update((d) => {
    const target = findApplication(d, params[0]);
    if (target)
      target.events = target.events.filter((_, i) => i !== Number(params[1]));
  });
  return redirect(`/applications/${params[0]}?ok=event-deleted#timeline`);
});

// Other activities
get(/^\/activities$/, ({ url, store }) =>
  html(
    <ActivitiesPage
      data={store.read()}
      now={today()}
      notice={notices[url.searchParams.get("ok") ?? ""]}
    />,
  ),
);

get(/^\/activities\/new$/, ({ store }) =>
  html(
    <ActivityForm
      data={store.read()}
      fields={{ date: formatDate(today()), kind: "forem" }}
    />,
  ),
);

post(/^\/activities$/, ({ fields, store }) => {
  const parsed = parseActivity(fields);
  if (!parsed.ok)
    return html(
      <ActivityForm
        data={store.read()}
        fields={fields}
        errors={parsed.errors}
      />,
      400,
    );
  store.update((d) => {
    d.activities.push({ id: nextId(d.activities), ...parsed.value });
  });
  return redirect("/activities?ok=activity");
});

get(/^\/activities\/(\d+)\/edit$/, ({ params, store }) => {
  const data = store.read();
  const act = data.activities.find((a) => a.id === Number(params[0]));
  if (!act) return notFound();
  return html(
    <ActivityForm data={data} act={act} fields={activityFields(act)} />,
  );
});

post(/^\/activities\/(\d+)$/, ({ params, fields, store }) => {
  const data = store.read();
  const act = data.activities.find((a) => a.id === Number(params[0]));
  if (!act) return notFound();
  const parsed = parseActivity(fields);
  if (!parsed.ok)
    return html(
      <ActivityForm
        data={data}
        act={act}
        fields={fields}
        errors={parsed.errors}
      />,
      400,
    );
  store.update((d) => {
    const target = d.activities.find((a) => a.id === act.id);
    if (target) Object.assign(target, parsed.value);
  });
  return redirect("/activities?ok=activity");
});

post(/^\/activities\/(\d+)\/delete$/, ({ params, store }) => {
  store.update((d) => {
    d.activities = d.activities.filter((a) => a.id !== Number(params[0]));
  });
  return redirect("/activities?ok=deleted");
});

// Report and exports
get(/^\/report$/, ({ url, store }) => {
  const data = store.read();
  const { period, fields, errors } = periodFrom(url, data);
  return html(
    <ReportPage
      report={buildReport(data, period)}
      periodFields={fields}
      periodErrors={errors}
      ownerForm={ownerFields(data.owner)}
      notice={notices[url.searchParams.get("ok") ?? ""]}
    />,
  );
});

post(/^\/owner$/, ({ fields, store }) => {
  const data = store.read();
  const parsed = parseOwner(fields);
  if (!parsed.ok) {
    const { period, fields: periodFields } = periodFrom(
      new URL("http://local/report"),
      data,
    );
    return html(
      <ReportPage
        report={buildReport(data, period)}
        periodFields={periodFields}
        ownerForm={fields}
        ownerErrors={parsed.errors}
      />,
      400,
    );
  }
  store.update((d) => {
    d.owner = parsed.value;
  });
  return redirect("/report?ok=owner");
});

get(/^\/export\/releve\.pdf$/, async ({ url, store }) => {
  const data = store.read();
  const { period } = periodFrom(url, data);
  const pdf = await renderReportPdf(buildReport(data, period));
  return download(
    pdf,
    "application/pdf",
    `Releve_demarches_${fileStamp(period)}.pdf`,
  );
});

get(/^\/export\/releve\.xlsx$/, ({ url, store }) => {
  const data = store.read();
  const { period } = periodFrom(url, data);
  return download(
    reportWorkbook(buildReport(data, period)),
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    `Suivi_candidatures_${fileStamp(period)}.xlsx`,
  );
});

get(/^\/export\/job-search\.json$/, ({ store }) =>
  download(
    `${JSON.stringify(store.read(), null, 2)}\n`,
    "application/json",
    `job-search-${today()}.json`,
  ),
);

// Static files
const statics: Record<string, [file: string, type: string]> = {
  "/style.css": [path.join(UI, "style.css"), "text/css; charset=utf-8"],
  "/app.js": [path.join(UI, "app.js"), "text/javascript; charset=utf-8"],
  "/fonts/figtree.woff2": [
    path.join(
      ROOT,
      "node_modules/@fontsource-variable/figtree/files/figtree-latin-wght-normal.woff2",
    ),
    "font/woff2",
  ],
  "/fonts/bricolage.woff2": [
    path.join(
      ROOT,
      "node_modules/@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-opsz-normal.woff2",
    ),
    "font/woff2",
  ],
};
for (const [route, [file, type]] of Object.entries(statics))
  get(new RegExp(`^${route.replace(/[.]/g, "\\.")}$`), () => ({
    type,
    body: readFileSync(file),
  }));

// ── Server ──────────────────────────────────────────────────────────────────

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > 1_000_000) reject(new Error("Request too large"));
      else chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

/**
 * Only this computer, only this page: the Host must be localhost (no DNS
 * rebinding) and a form must come from the tracker itself, not from another
 * website open in the browser.
 */
export function isAllowed(
  req: Pick<IncomingMessage, "method" | "headers">,
  port: number,
) {
  const hosts = [`localhost:${port}`, `127.0.0.1:${port}`];
  if (!hosts.includes(req.headers.host ?? "")) return false;
  if (req.method === "GET") return true;
  const origin = req.headers.origin;
  if (origin && !hosts.some((h) => origin === `http://${h}`)) return false;
  const site = req.headers["sec-fetch-site"];
  return site === undefined || site === "same-origin" || site === "none";
}

export function createTracker(store: Store) {
  const server = createServer(
    async (req: IncomingMessage, res: ServerResponse) => {
      let reply: Reply;
      try {
        if (!isAllowed(req, (server.address() as AddressInfo).port))
          reply = { status: 403, type: "text/plain", body: "Forbidden" };
        else {
          const url = new URL(req.url ?? "/", `http://${req.headers.host}`);
          const route = routes.find(
            ([method, pattern]) =>
              method === req.method && pattern.test(url.pathname),
          );
          if (!route) reply = notFound();
          else {
            const fields =
              req.method === "POST" ? formFields(await readBody(req)) : {};
            const params = (route[1].exec(url.pathname) ?? []).slice(1);
            reply = await route[2]({ url, params, fields, store });
          }
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        const dataError = error instanceof DataError;
        if (!dataError) console.error(error);
        const title = dataError
          ? "Les données n'ont pas pu être lues"
          : "Une erreur est survenue";
        reply = {
          status: 500,
          type: "text/html; charset=utf-8",
          body: `<!doctype html><html lang="fr"><meta charset="utf-8"><link rel="stylesheet" href="/style.css"><main class="page"><h1>${title}</h1><p class="notice notice-error">${message.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`)}</p><p>Corrigez le fichier, puis rechargez la page. Une copie de chaque jour se trouve dans <code>private/backups/</code>.</p></main></html>`,
        };
      }
      res.writeHead(reply.status ?? 200, {
        ...(reply.type ? { "content-type": reply.type } : {}),
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
        "x-frame-options": "DENY",
        "referrer-policy": "no-referrer",
        ...reply.headers,
      });
      res.end(reply.body);
    },
  );
  return server;
}

// `npm run tracker` (not when imported by the tests).
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(import.meta.filename)
) {
  const port = Number(process.env.TRACKER_PORT ?? 4310);
  const store = new Store(
    process.env.TRACKER_DATA
      ? path.resolve(process.env.TRACKER_DATA)
      : undefined,
  );
  try {
    store.read();
  } catch (error) {
    console.error(`\n${(error as Error).message}\n`);
    process.exit(1);
  }
  const server = createTracker(store);
  server.on("error", (error: NodeJS.ErrnoException) => {
    console.error(
      error.code === "EADDRINUSE"
        ? `Port ${port} is already in use: is the tracker already running? (or set TRACKER_PORT)`
        : error.message,
    );
    process.exit(1);
  });
  server.listen(port, "127.0.0.1", () => {
    const url = `http://localhost:${port}`;
    console.log(`Job-search tracker: ${url}`);
    console.log(
      `Data: ${path.relative(ROOT, store.file)}${existsSync(store.file) ? "" : " (created on the first save)"}`,
    );
    console.log("Stop with Ctrl+C.");
    if (!process.argv.includes("--no-open")) {
      const [command, args] =
        process.platform === "win32"
          ? ["cmd", ["/c", "start", "", url]]
          : [process.platform === "darwin" ? "open" : "xdg-open", [url]];
      spawn(command, args as string[], { stdio: "ignore", detached: true })
        .on("error", () => {})
        .unref();
    }
  });
}
