"use client";
import { useRouter } from "next/navigation";
import { DateField } from "~/components/date-field";
import { cn } from "~/components/ui";
import { addDays, short } from "~/lib/dates";

export function PeriodPicker({
  from,
  to,
  foremSince,
  today,
}: {
  from: string;
  to: string;
  foremSince: string;
  today: string;
}) {
  const router = useRouter();
  const go = (f: string, t: string) =>
    router.replace(`/forem?from=${f}&to=${t}`, { scroll: false });
  const month = today.slice(0, 8);
  const lastMonthEnd = addDays(`${month}01`, -1);
  const presets = [
    ...(foremSince
      ? [
          {
            label: `Depuis l'inscription (${short(foremSince)})`,
            from: foremSince,
            to: today,
          },
        ]
      : []),
    { label: "Ce mois-ci", from: `${month}01`, to: today },
    {
      label: "Le mois dernier",
      from: `${lastMonthEnd.slice(0, 8)}01`,
      to: lastMonthEnd,
    },
    { label: "Les 3 derniers mois", from: addDays(today, -91), to: today },
  ];
  return (
    <div>
      <div className="mb-2 text-sm font-semibold text-ink-2">Période</div>
      <div className="flex flex-col gap-1">
        {presets.map((p) => {
          const active = p.from === from && p.to === to;
          return (
            <button
              key={p.label}
              type="button"
              onClick={() => go(p.from, p.to)}
              className={cn(
                "rounded-md px-2.5 py-1.5 text-left transition-colors",
                active
                  ? "bg-surface font-medium shadow-sm"
                  : "text-ink-2 hover:bg-hover hover:text-ink",
              )}
            >
              {p.label}
            </button>
          );
        })}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <DateField
          value={from}
          prefer="past"
          onChange={(v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && go(v, to)}
        />
        <DateField
          value={to}
          prefer="past"
          onChange={(v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && go(from, v)}
        />
      </div>
    </div>
  );
}
