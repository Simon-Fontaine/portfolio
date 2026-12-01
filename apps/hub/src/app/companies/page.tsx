import { CompaniesView } from "@/components/companies-view";
import { getHub } from "@/lib/db";
import { listCompaniesWithStats } from "@/server";

export const dynamic = "force-dynamic";

export default function CompaniesPage() {
  const companies = listCompaniesWithStats(getHub(), false);
  return <CompaniesView companies={companies} />;
}
