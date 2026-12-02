import { Page } from "~/components/shell";
import { PageHeader } from "~/components/ui";
import { listBackups } from "~/lib/backup";
import { dataDir } from "~/lib/paths";
import { readStore } from "~/lib/store";
import { SettingsView } from "./settings-view";

export const metadata = { title: "Réglages" };

export default function SettingsPage() {
  const store = readStore();
  return (
    <Page>
      <PageHeader
        title="Réglages"
        description="Peu de choses à régler : vos coordonnées privées, le relevé et vos sauvegardes."
      />
      <SettingsView
        settings={store.settings}
        dataDir={dataDir}
        backups={listBackups().slice(0, 6)}
        counts={{
          applications: store.applications.length,
          activities: store.activities.length,
          documents: store.documents.length,
          files: store.files.filter((f) => f.sha).length,
        }}
      />
    </Page>
  );
}
