import type { Metadata } from "next";
import { SettingsView } from "@/components/settings-view";
import { getHub } from "@/lib/hub";
import { getSettings, listBackups } from "@/server";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Paramètres" };

export default function SettingsPage() {
  const ctx = getHub();
  return (
    <SettingsView
      settings={getSettings(ctx)}
      backups={listBackups(ctx).slice(0, 12)}
      dataDir={ctx.dataDir}
    />
  );
}
