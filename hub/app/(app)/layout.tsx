import { Shell } from "~/components/shell";
import { attentionCount } from "~/lib/insights";
import { readStore } from "~/lib/store";
import { openStatuses } from "~/lib/types";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const store = readStore();
  const companies = [...new Set(store.applications.map((a) => a.company))].sort(
    (a, b) => a.localeCompare(b, "fr"),
  );
  return (
    <Shell
      counts={{
        today: attentionCount(store),
        open: store.applications.filter((a) => openStatuses.includes(a.status))
          .length,
      }}
      companies={companies}
    >
      {children}
    </Shell>
  );
}
