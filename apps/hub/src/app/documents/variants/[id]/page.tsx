import { loadCvVariants, loadProfile } from "@portfolio/content/master";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CvEditor } from "@/editor/cv-editor";
import { privateDetails } from "@/server";
import { contentStatus } from "@/server/content-repo";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Variante de CV" };

export default async function VariantPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const master = loadProfile();
  const variants = loadCvVariants(master);
  if (!variants.some((v) => v.id === id)) notFound();
  return (
    <CvEditor
      key={id}
      mode="variant"
      master={master}
      variants={variants}
      variantId={id}
      details={privateDetails()}
      publicCvStale={!contentStatus().publicCvUpToDate}
    />
  );
}
