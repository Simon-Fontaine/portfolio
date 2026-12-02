import type { Metadata } from "next";
import { ReportDocument } from "~/components/report";
import { buildReport, defaultPeriod } from "~/lib/forem";
import { reportFileName, stem } from "~/lib/names";
import { readProfile } from "~/lib/profile";
import { readStore } from "~/lib/store";

type Props = { searchParams: Promise<{ from?: string; to?: string }> };

async function period({ searchParams }: Props) {
  const query = await searchParams;
  const store = readStore();
  const fallback = defaultPeriod(store);
  return {
    store,
    from: query.from || fallback.from,
    to: query.to || fallback.to,
  };
}

/** The PDF's title is its file name, without ".pdf". */
export async function generateMetadata(props: Props): Promise<Metadata> {
  const { from, to } = await period(props);
  return {
    title: {
      absolute: stem(reportFileName(readProfile().name, from, to, "pdf")),
    },
  };
}

/** The report alone, printed landscape by Chrome (see app/api/forem). */
export default async function PrintReport(props: Props) {
  const { store, from, to } = await period(props);
  return (
    <ReportDocument report={buildReport(store, readProfile(), from, to)} />
  );
}
