import { Page } from "~/components/shell";
import { publicCvState } from "~/lib/docs";
import { readProfile } from "~/lib/profile";
import { readStore } from "~/lib/store";
import { ProfileEditor } from "./profile-editor";

export const metadata = { title: "Profil" };

export default function ProfilePage() {
  const store = readStore();
  const profile = readProfile();
  return (
    <Page wide>
      <ProfileEditor
        initial={profile}
        publicCvUpToDate={publicCvState(store, profile).upToDate}
      />
    </Page>
  );
}
