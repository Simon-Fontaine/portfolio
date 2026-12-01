import { buttonVariants } from "@portfolio/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { ForemReportTemplate } from "@/documents/templates";
import { getHub } from "@/lib/hub";
import {
  buildForemReport,
  defaultPeriod,
  formatDate,
  getSettings,
  parseDateInput,
} from "@/server";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Relevé Forem" };

const day = (v: string | string[] | undefined) => {
  const parsed = typeof v === "string" ? parseDateInput(v) : null;
  return parsed && parsed.length === 10 ? parsed : null;
};

export default async function ForemPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const ctx = getHub();
  const params = await searchParams;
  const fallback = defaultPeriod(ctx);
  const period = {
    from: day(params.from) ?? fallback.from,
    to: day(params.to) ?? fallback.to,
  };
  const report = buildForemReport(ctx, period);
  const registered = getSettings(ctx).foremRegisteredOn;
  const query = `from=${period.from}&to=${period.to}`;
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Relevé Forem"
        description="En français. Les brouillons, les candidatures supprimées et les notes privées n'y figurent jamais."
        actions={
          <>
            <a
              href={`/api/forem?format=pdf&${query}`}
              className={buttonVariants({ variant: "primary", size: "sm" })}
            >
              Télécharger le PDF
            </a>
            <a
              href={`/api/forem?format=xlsx&${query}`}
              className={buttonVariants({ size: "sm" })}
            >
              Télécharger l'Excel
            </a>
          </>
        }
      />
      <form
        className="mb-4 flex flex-wrap items-end gap-3 text-sm"
        method="get"
      >
        <label className="grid gap-1">
          <span className="text-xs font-semi text-muted-foreground">Du</span>
          <input
            name="from"
            defaultValue={formatDate(period.from)}
            className="min-h-9 w-32 rounded-lg border border-border bg-background px-2.5"
          />
        </label>
        <label className="grid gap-1">
          <span className="text-xs font-semi text-muted-foreground">Au</span>
          <input
            name="to"
            defaultValue={formatDate(period.to)}
            className="min-h-9 w-32 rounded-lg border border-border bg-background px-2.5"
          />
        </label>
        <button type="submit" className={buttonVariants({ size: "sm" })}>
          Appliquer
        </button>
        <Link
          href="/forem"
          className="text-sm text-muted-foreground hover:text-foreground"
        >
          Depuis l'inscription
        </Link>
        {!registered && (
          <p className="w-full rounded-lg bg-warning px-3 py-2 text-warning-foreground">
            Date d'inscription au Forem non renseignée : la période commence à
            la première candidature.{" "}
            <Link href="/settings" className="underline">
              La renseigner
            </Link>
          </p>
        )}
      </form>
      <div className="overflow-x-auto rounded-tile border border-border bg-surface p-4">
        <div className="mx-auto w-[297mm] bg-white p-[32pt] shadow-md print-document">
          <ForemReportTemplate report={report} />
        </div>
      </div>
    </div>
  );
}
