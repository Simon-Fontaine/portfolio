import { Page } from "~/components/shell";
import { PageHeader } from "~/components/ui";
import { sortKey } from "~/lib/dates";
import { readStore } from "~/lib/store";
import { ActivitiesView } from "./activities-view";

export const metadata = { title: "Démarches" };

export default function ActivitiesPage() {
  const store = readStore();
  const activities = [...store.activities].sort(
    (a, b) =>
      sortKey(b.date).localeCompare(sortKey(a.date)) ||
      b.time.localeCompare(a.time),
  );
  const missingByLabel: Record<string, number> = {};
  for (const f of store.files)
    if (f.provenance === "missing")
      missingByLabel[f.label] = (missingByLabel[f.label] ?? 0) + 1;
  return (
    <Page>
      <PageHeader
        title="Démarches"
        description="Rendez-vous, séances, tests, contacts : tout ce qui compte pour le Forem en plus des candidatures."
      />
      <ActivitiesView
        activities={activities}
        files={store.files.filter((f) => f.activityId)}
        missingByLabel={missingByLabel}
        organisations={[
          ...new Set(
            store.activities.map((a) => a.organisation).filter(Boolean),
          ),
        ].sort()}
      />
    </Page>
  );
}
