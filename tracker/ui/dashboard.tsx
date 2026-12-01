import {
  compareDates,
  daysBetween,
  type FuzzyDate,
  formatDate,
} from "../dates";
import {
  type Application,
  acknowledgedOn,
  companyKey,
  isOpen,
  type JobSearch,
  kindAndChannel,
  respondedOn,
  sameCompany,
  todos,
  totals,
  upcoming,
  waitingFor,
} from "../model";
import {
  AddIcon,
  BellIcon,
  CalendarIcon,
  DateText,
  Layout,
  StatusPill,
} from "./parts";

export type ListFilter = "open" | "closed" | "all";

const filters: Record<ListFilter, string> = {
  open: "En cours",
  closed: "Clôturées",
  all: "Toutes",
};

const todoTags = {
  remind: "À recontacter",
  "follow-up": "Relancer ?",
  verify: "À vérifier",
};

function matches(app: Application, query: string) {
  if (!query) return true;
  const haystack = companyKey(
    [
      app.company,
      app.position,
      app.location,
      app.channel,
      app.contact,
      app.reference,
      app.notes,
    ].join(" "),
  );
  return companyKey(query)
    .split(" ")
    .every((word) => haystack.includes(word));
}

export function Dashboard({
  data,
  now,
  filter,
  query,
  notice,
}: {
  data: JobSearch;
  now: FuzzyDate;
  filter: ListFilter;
  query: string;
  notice?: string;
}) {
  const t = totals(data.applications, data.activities);
  const tasks = todos(data, now);
  const next = upcoming(data, now);
  const lastMonth = data.applications.filter((a) => {
    const days = daysBetween(a.date, now);
    return days >= 0 && days < 30;
  }).length;
  const list = data.applications
    .filter((a) =>
      filter === "all"
        ? true
        : filter === "open"
          ? isOpen(a.status)
          : !isOpen(a.status),
    )
    .filter((a) => matches(a, query))
    .sort((a, b) => compareDates(b.date, a.date) || b.id - a.id);
  const query_ = query ? `&q=${encodeURIComponent(query)}` : "";

  return (
    <Layout title="Candidatures" section="/" notice={notice}>
      <div className="page-head">
        <div>
          <h1>Candidatures</h1>
          <p className="meta">
            {data.owner.name ? `${data.owner.name} · ` : ""}aujourd'hui, le{" "}
            {formatDate(now)}
          </p>
        </div>
        <div className="actions">
          <a className="btn btn-secondary" href="/activities/new">
            <AddIcon aria-hidden="true" /> Autre démarche
          </a>
          <a className="btn btn-primary" href="/applications/new">
            <AddIcon aria-hidden="true" /> Nouvelle candidature
          </a>
        </div>
      </div>

      <section className="stats" aria-label="Chiffres">
        <Stat value={t.applications} label="candidatures" />
        <Stat value={lastMonth} label="ces 30 derniers jours" />
        <Stat value={t.waiting} label="en attente" />
        <Stat value={t.inProgress} label="en cours" />
        <Stat value={t.rejected} label="refusées" />
        <Stat value={t.activities} label="autres démarches" />
      </section>

      {(tasks.length > 0 || next.length > 0) && (
        <div className="columns">
          {next.length > 0 && (
            <section className="panel" aria-labelledby="next">
              <div className="panel-head">
                <span className="icon-tile">
                  <CalendarIcon aria-hidden="true" />
                </span>
                <h2 id="next">À venir</h2>
              </div>
              <ul className="todo">
                {next.map((item) => (
                  <li key={`${item.href}${item.date}${item.text}`}>
                    <a href={item.href}>
                      <span className="when">{formatDate(item.date)}</span>
                      <span>{item.text}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {tasks.length > 0 && (
            <section className="panel" aria-labelledby="todo">
              <div className="panel-head">
                <span className="icon-tile">
                  <BellIcon aria-hidden="true" />
                </span>
                <h2 id="todo">À faire</h2>
              </div>
              <ul className="todo">
                {tasks.map((item) => (
                  <li key={`${item.kind}${item.href}${item.text}`}>
                    <a href={item.href}>
                      <span
                        className={`tag${item.kind === "verify" ? " tag-warn" : ""}`}
                      >
                        {todoTags[item.kind]}
                      </span>
                      <span>
                        {item.date && (
                          <strong>{formatDate(item.date)} · </strong>
                        )}
                        {item.text}
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      <section aria-labelledby="list" style={{ display: "grid", gap: "1rem" }}>
        <h2 id="list" className="sr-only">
          Liste des candidatures
        </h2>
        <div className="filters">
          {(Object.keys(filters) as ListFilter[]).map((f) => (
            <a
              key={f}
              href={`/?filter=${f}${query_}`}
              aria-current={f === filter ? "page" : undefined}
            >
              {filters[f]}
            </a>
          ))}
          <form method="get" action="/">
            <input type="hidden" name="filter" value={filter} />
            <input
              type="search"
              name="q"
              defaultValue={query}
              placeholder="Rechercher une entreprise, un poste…"
              aria-label="Rechercher"
            />
          </form>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>N°</th>
                <th>Date</th>
                <th>Entreprise et poste</th>
                <th>Type · canal</th>
                <th>Accusé</th>
                <th>Réponse</th>
                <th>Statut</th>
              </tr>
            </thead>
            <tbody>
              {list.map((app) => (
                <Row key={app.id} app={app} all={data.applications} now={now} />
              ))}
              {list.length === 0 && (
                <tr>
                  <td colSpan={7} className="empty">
                    {data.applications.length === 0 ? (
                      <>
                        Aucune candidature pour l'instant.{" "}
                        <a href="/applications/new">Ajouter la première</a>.
                      </>
                    ) : (
                      "Aucune candidature ne correspond."
                    )}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </Layout>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <div className="stat">
      <strong>{value}</strong>
      <span className="meta">{label}</span>
    </div>
  );
}

function Row({
  app,
  all,
  now,
}: {
  app: Application;
  all: Application[];
  now: FuzzyDate;
}) {
  const others = sameCompany(app, all);
  const rank =
    [...others, app]
      .sort((a, b) => compareDates(a.date, b.date) || a.id - b.id)
      .indexOf(app) + 1;
  const waiting = waitingFor(app, now);
  return (
    <tr className="clickable">
      <td className="num">{app.id}</td>
      <td className="date">
        <DateText date={app.date} />
      </td>
      <td>
        <a className="row-link" href={`/applications/${app.id}`}>
          {app.company}
        </a>
        <div className="meta small">
          {app.position ||
            (app.kind === "spontaneous" ? "Candidature spontanée" : "–")}
        </div>
        {(others.length > 0 || waiting !== undefined || app.verify) && (
          <div className="tags">
            {others.length > 0 && (
              <span
                className="tag"
                title={`Aussi : ${others.map((o) => `n° ${o.id} du ${formatDate(o.date)}`).join(", ")}`}
              >
                {rank === 1 ? "1re" : `${rank}e`} candidature ici
              </span>
            )}
            {waiting !== undefined && (
              <span className="tag">sans nouvelles depuis {waiting} j</span>
            )}
            {app.verify && <span className="tag tag-warn">à vérifier</span>}
          </div>
        )}
      </td>
      <td className="small">{kindAndChannel(app)}</td>
      <td className="date">
        <DateText date={acknowledgedOn(app)} />
      </td>
      <td className="date">
        <DateText date={respondedOn(app)} />
      </td>
      <td>
        <StatusPill status={app.status} />
      </td>
    </tr>
  );
}
