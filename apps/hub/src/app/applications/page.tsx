import { listApplications } from "@portfolio/core";
import { ApplicationsTable } from "@/components/applications-table";
import { getHub } from "@/lib/db";

export const dynamic = "force-dynamic";

export default function ApplicationsPage() {
  const apps = listApplications(getHub(), { includeArchived: true }).map(
    (a) => ({
      id: a.id,
      companyName: a.companyName,
      position: a.position,
      date: a.date,
      datePrecision: a.datePrecision,
      dateUncertain: a.dateUncertain,
      kind: a.kind,
      status: a.status,
      channel: a.channel,
      location: a.location,
      archivedAt: a.archivedAt,
      eventsCount: a.events.length,
    }),
  );

  return <ApplicationsTable initialApps={apps} />;
}
