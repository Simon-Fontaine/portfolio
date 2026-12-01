import {
  buildForemReport,
  defaultForemPeriod,
  getSettings,
  todayBrussels,
} from "@portfolio/core";
import { ForemView } from "@/components/forem-view";
import { getHub } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function ForemPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const ctx = getHub();
  const params = await searchParams;
  const fallback = defaultForemPeriod(ctx);
  const period = {
    from: params.from?.trim() || fallback.from,
    to: params.to?.trim() || fallback.to,
  };
  const report = buildForemReport(ctx, period);
  const s = getSettings(ctx);

  return (
    <ForemView
      report={report}
      ownerSince={s.ownerSince}
      today={todayBrussels()}
    />
  );
}
