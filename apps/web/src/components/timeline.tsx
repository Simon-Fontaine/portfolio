import type { ReactNode } from "react";
import { readingColumn } from "@/lib/styles";

/**
 * Vertical timeline. The line fills and each marker lights up as the visitor
 * scrolls past it (CSS scroll-driven animations, see globals.css).
 * On wide screens the date sits in its own column and stays pinned while its
 * entry is being read.
 */
export function Timeline({ children }: { children: ReactNode }) {
  return (
    <div className="timeline-track relative [--line:0.375rem] before:absolute before:top-2 before:bottom-0 before:left-[var(--line)] before:w-0.5 before:rounded-[1px] before:bg-border before:content-[''] md:[--date:8.5rem] md:[--line:calc(var(--date)+1.5rem)]">
      <span
        className="timeline-fill absolute top-2 bottom-0 left-[var(--line)] hidden w-0.5 origin-top rounded-[1px] bg-accent"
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
    <li className="relative pl-8 md:grid md:grid-cols-[var(--date)_minmax(0,1fr)] md:gap-x-14 md:pl-0">
      <span
        className="timeline-dot absolute top-[0.3rem] left-[calc(var(--line)-0.375rem)] size-3.5 rounded-full bg-accent shadow-[0_0_0_4px_var(--background)]"
        aria-hidden="true"
      />
      <p className="mb-1.5 flex flex-wrap items-baseline gap-x-2.5 font-display text-lg leading-6 font-bold tracking-subhead md:sticky md:top-[calc(var(--topbar)+1.5rem)] md:mb-0 md:flex-col md:items-end md:self-start md:pt-0.5 xl:top-8">
        {years}
        {months && (
          <span className="font-sans text-meta leading-6 font-normal tracking-normal text-muted-foreground">
            {months}
          </span>
        )}
      </p>
      <article className={readingColumn}>{children}</article>
    </li>
  );
}
