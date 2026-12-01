import { ActivitiesView } from "@/components/activities-view";
import { getHub } from "@/lib/db";
import { listActivities } from "@/server";

export const dynamic = "force-dynamic";

export default function ActivitiesPage() {
  const activities = listActivities(getHub(), false);
  return <ActivitiesView activities={activities} />;
}
