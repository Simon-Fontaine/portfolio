import { loadCvVariants } from "@portfolio/content/master";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ApplicationView } from "@/components/application-view";
import { getHub } from "@/lib/hub";
import { getApplication, listDocuments } from "@/server";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const app = getApplication(getHub(), Number((await params).id));
  return { title: app?.company ?? "Candidature" };
}

export default async function ApplicationPage({ params }: Props) {
  const ctx = getHub();
  const app = getApplication(ctx, Number((await params).id));
  if (!app) notFound();
  const letters = listDocuments(ctx)
    .filter((d) => d.kind === "letter")
    .map((d) => ({ id: d.id, title: d.title, company: d.company }));
  const variants = loadCvVariants().map((v) => ({ id: v.id, name: v.name }));
  return <ApplicationView app={app} variants={variants} letters={letters} />;
}
