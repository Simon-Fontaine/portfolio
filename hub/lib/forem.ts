/**
 * The report for the Forem: applications sent in a period with what
 * happened since, and the other job-search activities. Facts only.
 */

import type { Profile } from "@/content/types";
import { addDays, endOf, short, sortKey, startOf, today } from "./dates";
import { needsOutcome, shownStatus } from "./insights";
import {
  type ApplicationKind,
  answerKinds,
  type ShownStatus,
  type Store,
  shownStatuses,
} from "./types";
import { activityInfo, eventInfo, kindInfo, statusInfo } from "./vocab";

export interface ReportRow {
  n: number;
  date: string;
  company: string;
  location: string;
  contact: string;
  position: string;
  reference: string;
  offerUrl: string;
  kind: string;
  channel: string;
  sent: string;
  status: string;
  events: { date: string; text: string }[];
}

export interface ReportActivity {
  date: string;
  kind: string;
  organisation: string;
  title: string;
  detail: string;
  outcome: string;
}

export interface Report {
  name: string;
  subtitle: string;
  from: string;
  to: string;
  madeOn: string;
  summary: string[];
  rows: ReportRow[];
  activities: ReportActivity[];
}

const plural = (n: number, one: string, many: string) =>
  `${n} ${n > 1 ? many : one}`;

/** Default period: since the registration with the Forem (or 3 months). */
export function defaultPeriod(store: Store) {
  const to = today();
  return { from: store.settings.foremSince || addDays(to, -90), to };
}

export function inPeriod(date: string, from: string, to: string) {
  if (!date) return false;
  return endOf(date) >= from && startOf(date) <= to;
}

export function buildReport(
  store: Store,
  profile: Profile,
  from: string,
  to: string,
): Report {
  const applications = store.applications
    .filter((a) => a.appliedOn && inPeriod(a.appliedOn, from, to))
    .sort((a, b) => sortKey(a.appliedOn).localeCompare(sortKey(b.appliedOn)));

  const rows: ReportRow[] = applications.map((a, index) => {
    const sent = store.files
      .filter((f) => f.applicationId === a.id && f.role === "sent")
      .map((f) =>
        f.label.startsWith("CV")
          ? "CV"
          : f.label.startsWith("Lettre")
            ? "lettre de motivation"
            : f.label.charAt(0).toLowerCase() + f.label.slice(1),
      );
    return {
      n: index + 1,
      date: short(a.appliedOn),
      company: a.company,
      location: a.location,
      contact: a.contact,
      position: a.position,
      reference: a.reference,
      offerUrl: a.offerUrl,
      kind: kindInfo[a.kind].label,
      channel: a.channel,
      sent: [...new Set(sent)].join(", ").replace(/^./, (c) => c.toUpperCase()),
      status: statusInfo[shownStatus(a, store.settings)].label,
      events: [...a.events]
        .filter((e) => startOf(e.date) <= to)
        .sort((x, y) => sortKey(x.date).localeCompare(sortKey(y.date)))
        .map((e) => ({
          date: short(e.date),
          text: `${e.note || eventInfo[e.kind].label}${e.place ? ` (${e.place})` : ""}`,
        })),
    };
  });

  const activities: ReportActivity[] = store.activities
    .filter((a) => inPeriod(a.date, from, to))
    .sort((a, b) => sortKey(a.date).localeCompare(sortKey(b.date)))
    .map((a) => ({
      date: short(a.date),
      kind: activityInfo[a.kind].label,
      organisation: a.organisation,
      title: a.title,
      detail: a.detail,
      outcome: a.outcome,
    }));

  const byKind = (kind: ApplicationKind) =>
    applications.filter((a) => a.kind === kind).length;
  const answered = applications.filter((a) =>
    a.events.some((e) => answerKinds.includes(e.kind)),
  ).length;
  const met = applications.filter((a) =>
    a.events.some((e) => ["interview", "test"].includes(e.kind)),
  ).length;
  const statusCounts = new Map<ShownStatus, number>();
  for (const a of applications) {
    const status = shownStatus(a, store.settings);
    statusCounts.set(status, (statusCounts.get(status) ?? 0) + 1);
  }
  const silent = `sans réponse depuis plus de ${store.settings.noResponseDays} jours`;
  const statusText: Record<ShownStatus, [string, string]> = {
    preparing: ["en préparation", "en préparation"],
    sent: ["en attente de réponse", "en attente de réponse"],
    in_process: [
      "en cours (test ou entretien)",
      "en cours (test ou entretien)",
    ],
    on_hold: ["en suspens", "en suspens"],
    offer: ["offre reçue", "offres reçues"],
    rejected: ["refusée", "refusées"],
    no_response: [silent, silent],
    withdrawn: ["abandonnée", "abandonnées"],
    undelivered: [
      "non transmise (erreur technique)",
      "non transmises (erreur technique)",
    ],
  };

  const summary = [
    `${plural(applications.length, "candidature envoyée", "candidatures envoyées")} (réponse à une offre : ${byKind("offer")}, spontanée : ${byKind("spontaneous")}, agence d'intérim : ${byKind("agency")})`,
    `${plural(answered, "réponse reçue", "réponses reçues")} de l'employeur${met ? `, dont ${plural(met, "candidature avec test ou entretien", "candidatures avec test ou entretien")}` : ""}`,
    `Statut actuel : ${[...statusCounts.entries()]
      .sort(([a], [b]) => shownStatuses.indexOf(a) - shownStatuses.indexOf(b))
      .map(([status, n]) => `${n} ${statusText[status][n > 1 ? 1 : 0]}`)
      .join(", ")}`,
    plural(activities.length, "autre démarche", "autres démarches"),
  ];
  if (applications.length === 0)
    summary.splice(0, 3, "Aucune candidature envoyée pendant cette période");

  const since = store.settings.foremSince
    ? `inscrit au Forem depuis le ${short(store.settings.foremSince)}`
    : "";
  return {
    name: profile.name,
    subtitle: [store.settings.reportSubtitle, since].filter(Boolean).join(", "),
    from,
    to,
    madeOn: today(),
    summary,
    rows,
    activities,
  };
}

/** Things to look at before printing: they would make the report weaker. */
export function reportChecks(store: Store, from: string, to: string) {
  const checks: { text: string; href: string }[] = [];
  for (const a of store.activities)
    if (inPeriod(a.date, from, to) && needsOutcome(a))
      checks.push({
        text: `Suite à noter : ${a.title} (${short(a.date)})`,
        href: `/demarches#${a.id}`,
      });
  for (const a of store.applications)
    if (a.appliedOn && inPeriod(a.appliedOn, from, to) && !a.channel)
      checks.push({
        text: `Canal manquant : ${a.company}`,
        href: `/candidatures/${a.id}`,
      });
  const preparing = store.applications.filter((a) => a.status === "preparing");
  if (preparing.length)
    checks.push({
      text: `${plural(preparing.length, "candidature en préparation n'apparaît", "candidatures en préparation n'apparaissent")} pas (pas encore envoyée${preparing.length > 1 ? "s" : ""})`,
      href: "/candidatures",
    });
  return checks;
}
