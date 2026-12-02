import { ReportDocument } from "~/components/report";
import { buildReport, defaultPeriod } from "~/lib/forem";
import { readProfile } from "~/lib/profile";
import { readStore } from "~/lib/store";

export const metadata = {
  title: { absolute: "Relevé de mes démarches de recherche d'emploi" },
};

type Props = { searchParams: Promise<{ from?: string; to?: string }> };

/** The report alone, printed landscape by Chrome (see app/api/forem). */
export default async function PrintReport({ searchParams }: Props) {
  const query = await searchParams;
  const store = readStore();
  const period = defaultPeriod(store);
  const report = buildReport(
    store,
    readProfile(),
    query.from || period.from,
    query.to || period.to,
  );
  return <ReportDocument report={report} />;
}
