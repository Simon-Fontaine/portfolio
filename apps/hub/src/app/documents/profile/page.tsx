import { loadCvVariants, loadProfile } from "@portfolio/content/master";
import type { Metadata } from "next";
import { ProfileEditor } from "@/editor/profile-editor";
import { contentStatus } from "@/server/content-repo";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Profil" };

export default function ProfilePage() {
  const status = contentStatus();
  return (
    <ProfileEditor
      profile={loadProfile()}
      variants={loadCvVariants()}
      publicCvUpToDate={status.publicCvUpToDate}
      uncommitted={status.uncommitted}
    />
  );
}
