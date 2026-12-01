import type { HTMLAttributes } from "react";
import { cn } from "../cn";

export function Kbd({ className, ...props }: HTMLAttributes<HTMLElement>) {
  return (
    <kbd
      className={cn(
        "inline-flex min-w-5 items-center justify-center rounded-md border border-border bg-background px-1.5 py-0.5 font-sans text-[0.7rem] font-semibold leading-none text-muted-foreground shadow-[0_1px_0_var(--border)]",
        className,
      )}
      {...props}
    />
  );
}
