import { listActivities } from "@portfolio/core";
import { ActivitiesView } from "@/components/activities-view";
import { getHub } from "@/lib/db";

export const dynamic = "force-dynamic";

export default function ActivitiesPage() {
  const activities = listActivities(getHub(), false);
  return <ActivitiesView activities={activities} />;
}
