import type { Metadata } from "next";
import { ActivitiesView } from "@/components/activities-view";
import { getHub } from "@/lib/hub";
import { listActivities, listActivityFiles } from "@/server";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Démarches" };

export default function ActivitiesPage() {
  const ctx = getHub();
  return (
    <ActivitiesView
      activities={listActivities(ctx)}
      files={listActivityFiles(ctx)}
    />
  );
}
