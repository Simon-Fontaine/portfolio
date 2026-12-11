import type { ReactNode } from "react";

import { cn } from "../../lib/cn.ts";
import { ArrowRightUp } from "./glyphs.ts";
import { Icon } from "./icon.tsx";

/** An underlined text link; the underline takes the accent on hover. */
export const textLink =
  "underline decoration-accent/40 decoration-2 underline-offset-4 transition-colors hover:decoration-accent";

/** Another site, opened in a new tab. `newTab` says so to screen readers. */
export function ExternalLink({
  href,
  newTab,
  className,
  children,
}: {
  href: string;
  newTab: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(textLink, className)}
    >
      {children}
      <Icon
        glyph={ArrowRightUp}
        className="ml-1 inline size-[0.9em] align-[-0.05em] text-accent"
      />
      <span className="sr-only"> {newTab}</span>
    </a>
  );
}
