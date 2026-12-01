import { getBackupHealth, getSettings, listSnapshots } from "@portfolio/core";
import { SettingsView } from "@/components/settings-view";
import { getHub } from "@/lib/db";

export const dynamic = "force-dynamic";

export default function SettingsPage() {
  const ctx = getHub();
  const s = getSettings(ctx);
  const backupHealth = getBackupHealth(ctx);
  const snapshots = listSnapshots(ctx);

  return (
    <SettingsView
      settings={{
        ownerName: s.ownerName,
        ownerIntro: s.ownerIntro,
        ownerSince: s.ownerSince,
        staleAfterDays: s.staleAfterDays,
        defaultLanguage: s.defaultLanguage,
        backupMirrorDir: s.backupMirrorDir,
      }}
      backupHealth={backupHealth}
      snapshots={snapshots}
    />
  );
}
