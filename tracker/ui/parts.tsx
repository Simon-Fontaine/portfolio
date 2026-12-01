/** Page shell and the small pieces every page uses. Rendered on the server: no client framework. */
import { Calendar, Newspaper, Paper, Tasks } from "@getpapillon/papicons";
import type { ReactNode } from "react";
import { type FuzzyDate, formatDate } from "../dates";
import type { Errors, Fields } from "../forms";
import { isOpen, type Status, statuses } from "../model";

export {
  Add as AddIcon,
  AlertTriangle as AlertIcon,
  ArrowDownBox as DownloadIcon,
  Bell as BellIcon,
  Calendar as CalendarIcon,
  Clock as ClockIcon,
  Pen as EditIcon,
  Trash as DeleteIcon,
} from "@getpapillon/papicons";

const nav = [
  { href: "/", label: "Candidatures", icon: Paper },
  { href: "/activities", label: "Autres démarches", icon: Calendar },
  { href: "/report", label: "Relevé Forem", icon: Newspaper },
] as const;

export function Layout({
  title,
  section,
  notice,
  children,
}: {
  title: string;
  section: "/" | "/activities" | "/report";
  notice?: string;
  children: ReactNode;
}) {
  return (
    <html lang="fr">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{`${title} · Recherche d'emploi`}</title>
        <link rel="stylesheet" href="/style.css" />
        <link rel="icon" href="data:," />
        <script src="/app.js" defer />
      </head>
      <body>
        <header className="topbar">
          <div className="topbar-inner">
            <a className="brand" href="/">
              <Tasks
                style={{
                  verticalAlign: "-0.2em",
                  marginRight: "0.4rem",
                  color: "var(--accent)",
                }}
              />
              Recherche d'emploi
            </a>
            <nav className="nav" aria-label="Sections">
              {nav.map(({ href, label, icon: Icon }) => (
                <a
                  key={href}
                  href={href}
                  aria-current={href === section ? "page" : undefined}
                >
                  <Icon aria-hidden="true" />
                  {label}
                </a>
              ))}
            </nav>
          </div>
        </header>
        <main className="page">
          {notice && (
            <p className="notice" role="status">
              {notice}
            </p>
          )}
          {children}
        </main>
      </body>
    </html>
  );
}

export function DateText({
  date,
  fallback = "–",
}: {
  date?: FuzzyDate;
  fallback?: string;
}) {
  if (!date) return <span className="meta">{fallback}</span>;
  return <time dateTime={date.replace("?", "")}>{formatDate(date)}</time>;
}

export function StatusPill({ status }: { status: Status }) {
  return (
    <span
      className="pill"
      data-open={isOpen(status) && status !== "offer" ? "" : undefined}
      data-good={status === "offer" || status === "accepted" ? "" : undefined}
    >
      {statuses[status]}
    </span>
  );
}

interface FieldProps {
  name: string;
  label: string;
  fields: Fields;
  errors?: Errors;
  hint?: string;
  required?: boolean;
  wide?: boolean;
  list?: string;
  placeholder?: string;
  multiline?: boolean;
}

export function Field({
  name,
  label,
  fields,
  errors = {},
  hint,
  required,
  wide,
  list,
  placeholder,
  multiline,
}: FieldProps) {
  const error = errors[name];
  const described = error || hint ? `${name}-help` : undefined;
  const common = {
    id: name,
    name,
    defaultValue: fields[name] ?? "",
    "aria-invalid": error ? true : undefined,
    "aria-describedby": described,
    required,
    placeholder,
  };
  return (
    <label className={`field${wide ? " wide" : ""}`} htmlFor={name}>
      <span>
        {label}
        {required && <span aria-hidden="true"> *</span>}
      </span>
      {multiline ? (
        <textarea {...common} />
      ) : (
        <input type="text" list={list} autoComplete="off" {...common} />
      )}
      {(error || hint) && (
        <small id={described} className={error ? "error" : undefined}>
          {error ?? hint}
        </small>
      )}
    </label>
  );
}

export const DATE_HINT =
  "jj/mm/aaaa · mm/aaaa si le jour est inconnu · ajoutez ? si incertaine";

export function DateField(
  props: Omit<FieldProps, "hint" | "placeholder"> & { hint?: string },
) {
  return (
    <Field placeholder="jj/mm/aaaa" {...props} hint={props.hint ?? DATE_HINT} />
  );
}

export function Choices<T extends string>({
  name,
  legend,
  options,
  fields,
  errors = {},
}: {
  name: string;
  legend: string;
  options: Record<T, string>;
  fields: Fields;
  errors?: Errors;
}) {
  return (
    <fieldset>
      <legend>{legend}</legend>
      <div className="choices">
        {(Object.entries(options) as [T, string][]).map(([value, label]) => (
          <label key={value}>
            <input
              type="radio"
              name={name}
              value={value}
              defaultChecked={fields[name] === value}
            />
            {label}
          </label>
        ))}
      </div>
      {errors[name] && <small className="error">{errors[name]}</small>}
    </fieldset>
  );
}

export function Select<T extends string>({
  name,
  label,
  options,
  fields,
}: {
  name: string;
  label: string;
  options: Record<T, string>;
  fields: Fields;
}) {
  return (
    <label className="field" htmlFor={name}>
      <span>{label}</span>
      <select id={name} name={name} defaultValue={fields[name]}>
        {(Object.entries(options) as [T, string][]).map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

export function DataList({ id, values }: { id: string; values: string[] }) {
  return (
    <datalist id={id}>
      {[...new Set(values.filter(Boolean))]
        .sort((a, b) => a.localeCompare(b, "fr"))
        .map((v) => (
          <option key={v} value={v} />
        ))}
    </datalist>
  );
}

/** A form with a single button that changes something (delete…), confirmed in the browser first. */
export function ActionButton({
  action,
  label,
  confirm,
  icon,
  className = "btn btn-ghost btn-small",
}: {
  action: string;
  label: string;
  confirm?: string;
  icon?: ReactNode;
  className?: string;
}) {
  return (
    <form
      method="post"
      action={action}
      data-confirm={confirm}
      style={{ display: "inline" }}
    >
      <button type="submit" className={className}>
        {icon}
        {label}
      </button>
    </form>
  );
}

export function ErrorSummary({ errors }: { errors?: Errors }) {
  if (!errors || !Object.keys(errors).length) return null;
  return (
    <p className="notice notice-error" role="alert">
      Le formulaire contient{" "}
      {Object.keys(errors).length === 1
        ? "une erreur"
        : `${Object.keys(errors).length} erreurs`}{" "}
      : voir les champs signalés.
    </p>
  );
}
