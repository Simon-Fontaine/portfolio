import { cn } from "../../lib/cn.ts";

const variants = {
  primary: "bg-accent text-accent-ink hover:bg-accent-hover",
  secondary: "bg-fill text-ink hover:bg-hover",
  ghost: "text-ink-2 hover:bg-fill hover:text-ink",
};

/** Classes of a button, or of a link that looks like one. */
export function buttonClass(
  variant: keyof typeof variants,
  className?: string,
) {
  return cn(
    "inline-flex h-11 shrink-0 press cursor-pointer items-center justify-center gap-2 rounded-full px-5 text-meta font-semibold whitespace-nowrap",
    variants[variant],
    className,
  );
}

/** A round button that holds only an icon: give it an `aria-label`. */
export const iconButtonClass = (
  variant: keyof typeof variants,
  className?: string,
) => buttonClass(variant, cn("w-11 px-0", className));
