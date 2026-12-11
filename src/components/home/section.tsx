import type { ReactNode } from "react";

import { cn } from "../../lib/cn.ts";

export const container = "mx-auto w-full max-w-6xl px-5 sm:px-8";

/**
 * A chapter of the page. From `lg`, its title sits in a column of its own,
 * unless `wide` gives the content the whole width.
 */
export function Section({
  id,
  title,
  wide = false,
  children,
}: {
  id: string;
  title: string;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      tabIndex={-1}
      // The projects start closer to the introduction than chapters to each
      // other.
      className={cn("border-t border-line py-12 sm:py-20", wide && "sm:pt-12")}
    >
      <div
        className={cn(
          container,
          !wide && "lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-12",
        )}
      >
        <h2
          id={`${id}-title`}
          className="mb-8 text-3xl font-bold sm:text-4xl lg:text-3xl"
        >
          {title}
        </h2>
        <div>{children}</div>
      </div>
    </section>
  );
}
