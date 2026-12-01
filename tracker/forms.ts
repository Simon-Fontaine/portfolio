/**
 * Turn submitted forms into records. Errors are returned per field, in
 * French, so the form can be shown again with what was typed.
 */
import { compareDates, type FuzzyDate, parseDateInput } from "./dates";
import {
  type Activity,
  type ActivityKind,
  type Application,
  type ApplicationKind,
  activityKinds,
  applicationKinds,
  type EventKind,
  eventKinds,
  type Owner,
  type Status,
  statuses,
  type TimelineEvent,
} from "./model";

export type Fields = Record<string, string>;
export type Errors = Record<string, string>;
export type Parsed<T> = { ok: true; value: T } | { ok: false; errors: Errors };

export const formFields = (body: string): Fields =>
  Object.fromEntries(new URLSearchParams(body));

const DATE_ERROR =
  "Date non reconnue : jj/mm/aaaa, mm/aaaa ou aaaa (ajoutez ? si incertaine).";

function reader(fields: Fields, errors: Errors) {
  const text = (name: string) => (fields[name] ?? "").trim();
  return {
    text,
    required(name: string, message = "Obligatoire.") {
      const value = text(name);
      if (!value) errors[name] = message;
      return value;
    },
    date(name: string, required = false): FuzzyDate | undefined {
      const parsed = parseDateInput(text(name));
      if (parsed === null) errors[name] = DATE_ERROR;
      else if (parsed === "" && required)
        errors[name] =
          "Obligatoire. Si vous ne la connaissez pas exactement, mettez le mois (08/2026) ou ajoutez ?.";
      return parsed || undefined;
    },
    choice<T extends string>(
      name: string,
      labels: Record<T, string>,
      fallback?: T,
    ): T {
      const value = text(name);
      if (Object.hasOwn(labels, value)) return value as T;
      if (fallback) return fallback;
      errors[name] = "Choisissez une option.";
      return Object.keys(labels)[0] as T;
    },
  };
}

const done = <T>(value: T, errors: Errors): Parsed<T> =>
  Object.keys(errors).length ? { ok: false, errors } : { ok: true, value };

/** Application fields from the form (without id and events). */
export function parseApplication(
  fields: Fields,
): Parsed<Omit<Application, "id" | "events"> & { acknowledged?: FuzzyDate }> {
  const errors: Errors = {};
  const r = reader(fields, errors);
  const value = {
    date: r.date("date", true) ?? "",
    company: r.required("company"),
    position: r.text("position"),
    location: r.text("location"),
    kind: r.choice<ApplicationKind>("kind", applicationKinds),
    channel: r.text("channel"),
    reference: r.text("reference"),
    contact: r.text("contact"),
    status: r.choice<Status>("status", statuses, "sent"),
    cv: r.text("cv"),
    letter: r.text("letter"),
    remind: r.date("remind"),
    notes: r.text("notes"),
    verify: r.text("verify"),
    acknowledged: r.date("acknowledged"),
  };
  if (
    value.acknowledged &&
    value.date &&
    compareDates(value.acknowledged, value.date) < 0
  )
    errors.acknowledged =
      "L'accusé de réception ne peut pas précéder la candidature.";
  return done(value, errors);
}

export function parseEvent(fields: Fields): Parsed<TimelineEvent> {
  const errors: Errors = {};
  const r = reader(fields, errors);
  const value = {
    date: r.date("date", true) ?? "",
    kind: r.choice<EventKind>("kind", eventKinds),
    note: r.text("note"),
  };
  return done(value, errors);
}

export function parseActivity(fields: Fields): Parsed<Omit<Activity, "id">> {
  const errors: Errors = {};
  const r = reader(fields, errors);
  const value = {
    date: r.date("date", true) ?? "",
    kind: r.choice<ActivityKind>("kind", activityKinds),
    organisation: r.required("organisation"),
    title: r.required("title"),
    detail: r.text("detail"),
    outcome: r.text("outcome"),
    verify: r.text("verify"),
  };
  return done(value, errors);
}

export function parseOwner(fields: Fields): Parsed<Owner> {
  const errors: Errors = {};
  const r = reader(fields, errors);
  return done(
    {
      name: r.required("name"),
      intro: r.text("intro"),
      since: r.date("since"),
    },
    errors,
  );
}
