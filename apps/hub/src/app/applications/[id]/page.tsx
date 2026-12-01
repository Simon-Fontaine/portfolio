import { notFound } from "next/navigation";
import { ApplicationWorkspace } from "@/components/application-workspace";
import { getHub } from "@/lib/db";
import { getStudioCatalog } from "@/lib/studio-data";
import { getApplicationDetail } from "@/server";

export const dynamic = "force-dynamic";

export default async function ApplicationDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const appId = Number.parseInt(id, 10);
  if (!Number.isFinite(appId)) notFound();

  const detail = getApplicationDetail(getHub(), appId);
  if (!detail || detail.deletedAt) notFound();

  const catalog = getStudioCatalog();
  return <ApplicationWorkspace detail={detail} catalog={catalog} />;
}
