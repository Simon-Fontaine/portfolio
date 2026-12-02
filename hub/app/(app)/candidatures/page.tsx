import { Page } from "~/components/shell";
import { PageHeader } from "~/components/ui";
import { sortKey } from "~/lib/dates";
import { lastEvent, shownStatus } from "~/lib/insights";
import { readStore } from "~/lib/store";
import { openStatuses } from "~/lib/types";
import { eventInfo } from "~/lib/vocab";
import { type ApplicationRow, ApplicationsList } from "./applications-list";

export const metadata = { title: "Candidatures" };

export default function ApplicationsPage() {
  const store = readStore();
  const rows: ApplicationRow[] = store.applications
    .map((a) => {
      const event = lastEvent(a);
      const status = shownStatus(a, store.settings);
      return {
        id: a.id,
        company: a.company,
        position: a.position,
        location: a.location,
        kind: a.kind,
        channel: a.channel,
        status,
        open: openStatuses.includes(status),
        appliedOn: a.appliedOn,
        last: event
          ? {
              label: eventInfo[event.kind].label,
              date: event.date,
              note: event.note,
            }
          : null,
        next: a.next,
        search: [
          a.company,
          a.position,
          a.location,
          a.contact,
          a.channel,
          a.reference,
        ]
          .join(" ")
          .toLowerCase(),
      };
    })
    .sort((a, b) => {
      if ((a.status === "preparing") !== (b.status === "preparing"))
        return a.status === "preparing" ? -1 : 1;
      return sortKey(b.appliedOn).localeCompare(sortKey(a.appliedOn));
    });
  const open = rows.filter((r) => r.open).length;

  return (
    <Page>
      <PageHeader
        title="Candidatures"
        description={
          rows.length
            ? `${rows.length} au total · ${open} en cours`
            : "Chaque offre suivie, de la préparation à la réponse."
        }
      />
      <ApplicationsList rows={rows} />
    </Page>
  );
}
