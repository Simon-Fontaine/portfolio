import type { ReactNode } from "react";

/**
 * Vertical timeline. The line fills and each marker lights up as the visitor
 * scrolls past it (CSS scroll-driven animations, see globals.css, which uses
 * the `timeline*` classes). Small screens: the line on the left, the date
 * above each entry. From md, the date sits in its own column and stays pinned
 * while its entry is being read; `--line` is where the line runs.
 */
export function Timeline({ children }: { children: ReactNode }) {
  return (
    <div className="timeline relative [--line:0.375rem] before:absolute before:top-2 before:bottom-0 before:left-(--line) before:w-0.5 before:rounded-full before:bg-border md:[--line:10rem]">
      <span
        className="timeline-fill absolute top-2 bottom-0 left-(--line) hidden w-0.5 origin-top rounded-full bg-accent"
        aria-hidden="true"
      />
      <ol className="grid gap-12">{children}</ol>
    </div>
  );
}

/**
 * `years` is always shown ("2026", "2020 – 2025"), so every entry reads the
 * same way down the line. `months` adds detail for short periods ("Février – mai").
 */
export function TimelineItem({
  years,
  months,
  children,
}: {
  years: string;
  months?: string;
  children: ReactNode;
}) {
  return (
    <li className="relative pl-8 md:grid md:grid-cols-[8.5rem_minmax(0,1fr)] md:gap-x-14 md:pl-0">
      <span
        className="timeline-dot absolute top-1.25 left-[calc(var(--line)-0.375rem)] size-3.5 rounded-full bg-accent ring-4 ring-background"
        aria-hidden="true"
      />
      {/* The year(s) in the display typeface, the months (if any) smaller. */}
      <p className="mb-1.5 flex flex-wrap items-baseline gap-x-2.5 font-display text-lg/6 font-bold tracking-snug md:sticky md:top-[calc(var(--spacing-topbar)+1.5rem)] md:mb-0 md:flex-col md:items-end md:self-start md:pt-0.5 xl:top-8">
        {years}
        {months && (
          <span className="font-sans text-meta font-normal tracking-normal text-muted-foreground">
            {months}
          </span>
        )}
      </p>
      <article className="max-w-2xl">{children}</article>
    </li>
  );
}
