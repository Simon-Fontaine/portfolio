import {
  getBackupHealth,
  getDashboardTriage,
  listApplications,
} from "@portfolio/core";
import { DashboardView } from "@/components/dashboard-view";
import { getHub } from "@/lib/db";

export const dynamic = "force-dynamic";

export default function DashboardPage() {
  const ctx = getHub();
  const { kpis, triage } = getDashboardTriage(ctx);
  const recentApps = listApplications(ctx, { includeArchived: false })
    .slice(0, 12)
    .map((a) => ({
      id: a.id,
      companyName: a.companyName,
      position: a.position,
      date: a.date,
      datePrecision: a.datePrecision,
      dateUncertain: a.dateUncertain,
      status: a.status,
      channel: a.channel,
      eventsCount: a.events.length,
    }));
  const backupHealth = getBackupHealth(ctx);

  return (
    <DashboardView
      kpis={kpis}
      triage={triage}
      recentApps={recentApps}
      backupStale={backupHealth.isStale}
    />
  );
}
