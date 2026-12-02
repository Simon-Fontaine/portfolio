import Link from "next/link";
import { Icon } from "~/components/icons";
import { ReportDocument } from "~/components/report";
import { Page } from "~/components/shell";
import { PageHeader } from "~/components/ui";
import { parts, today } from "~/lib/dates";
import { buildReport, defaultPeriod, reportChecks } from "~/lib/forem";
import { readProfile } from "~/lib/profile";
import { readStore } from "~/lib/store";
import { PeriodPicker } from "./period-picker";

export const metadata = { title: "Relevé Forem" };

type Props = { searchParams: Promise<{ from?: string; to?: string }> };

const isDay = (v?: string) =>
  Boolean(v && /^\d{4}-\d{2}-\d{2}$/.test(v) && parts(v));

export default async function ForemPage({ searchParams }: Props) {
  const query = await searchParams;
  const store = readStore();
  const period = defaultPeriod(store);
  const from = isDay(query.from) ? (query.from as string) : period.from;
  const to = isDay(query.to) ? (query.to as string) : period.to;
  const report = buildReport(store, readProfile(), from, to);
  const checks = reportChecks(store, from, to);
  const qs = `from=${from}&to=${to}`;

  return (
    <Page wide>
      <PageHeader
        title="Relevé Forem"
        description="La preuve de votre recherche active : candidatures, réponses et autres démarches, sur la période choisie."
        actions={
          <>
            <a
              href={`/api/forem?format=xlsx&${qs}`}
              className="inline-flex h-8 items-center gap-2 rounded-md border border-line bg-surface px-3 font-medium shadow-sm transition-colors hover:border-line-strong hover:bg-hover"
            >
              <Icon name="sheet" size={16} />
              Excel
            </a>
            <a
              href={`/api/forem?format=pdf&${qs}`}
              className="inline-flex h-8 items-center gap-2 rounded-md bg-accent px-3 font-medium text-accent-ink shadow-sm transition-colors hover:bg-accent-hover"
            >
              <Icon name="download" size={16} />
              PDF
            </a>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-8 xl:grid-cols-[17rem_minmax(0,1fr)]">
        <aside className="flex flex-col gap-6">
          <PeriodPicker
            from={from}
            to={to}
            foremSince={store.settings.foremSince}
            today={today()}
          />
          <div>
            <div className="mb-2 text-sm font-semibold text-ink-2">
              Avant d'imprimer
            </div>
            {checks.length === 0 ? (
              <p className="flex items-center gap-2 text-sm text-ink-2">
                <Icon name="checkCircle" size={15} className="text-green" />
                Tout est complet.
              </p>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {checks.map((c) => (
                  <li key={c.text}>
                    <Link
                      href={c.href}
                      className="flex items-start gap-2 rounded-md px-2 py-1.5 text-sm text-ink-2 transition-colors hover:bg-hover hover:text-ink"
                    >
                      <Icon
                        name="warning"
                        size={14}
                        className="mt-0.5 shrink-0 text-amber"
                      />
                      {c.text}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>

        <div className="min-w-0 overflow-x-auto rounded-lg bg-desk p-6">
          <div className="mx-auto w-[277mm] max-w-full bg-paper p-[12mm] shadow-paper">
            <ReportDocument report={report} />
          </div>
        </div>
      </div>
    </Page>
  );
}
