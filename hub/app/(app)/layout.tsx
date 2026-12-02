import { Shell } from "~/components/shell";
import { attentionCount, isOpen } from "~/lib/insights";
import { readStore } from "~/lib/store";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const store = readStore();
  const companies = [...new Set(store.applications.map((a) => a.company))].sort(
    (a, b) => a.localeCompare(b, "fr"),
  );
  return (
    <Shell
      counts={{
        today: attentionCount(store),
        open: store.applications.filter((a) => isOpen(a, store.settings))
          .length,
      }}
      companies={companies}
    >
      {children}
    </Shell>
  );
}
