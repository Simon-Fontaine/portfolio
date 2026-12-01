import type { Metadata } from "next";
import { ApplicationsList } from "@/components/applications-list";
import { getHub } from "@/lib/hub";
import { listApplications } from "@/server";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Candidatures" };

export default function ApplicationsPage() {
  return <ApplicationsList apps={listApplications(getHub())} />;
}
