import { cn } from "../../lib/cn.ts";
import type { Glyph } from "./glyphs.ts";

/** Decorative: whatever holds it carries the accessible name. */
export function Icon({
  glyph,
  className,
}: {
  glyph: Glyph;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
      className={cn("size-5 shrink-0", className)}
    >
      {glyph.map(({ d, evenOdd, stroke }) =>
        stroke ? (
          <path
            key={d}
            d={d}
            fill="none"
            stroke="currentColor"
            strokeWidth={3}
            strokeLinecap="round"
          />
        ) : (
          <path key={d} d={d} fillRule={evenOdd ? "evenodd" : undefined} />
        ),
      )}
    </svg>
  );
}
