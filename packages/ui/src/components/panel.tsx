import type { HTMLAttributes } from "react";
import { cn } from "../cn";

export interface PanelProps extends HTMLAttributes<HTMLDivElement> {
  compact?: boolean;
}

export function Panel({ compact, className, ...props }: PanelProps) {
  return (
    <div
      className={cn(
        "rounded-panel bg-surface",
        compact ? "p-4 sm:p-5" : "p-[clamp(1.25rem,3vw,1.75rem)]",
        className,
      )}
      {...props}
    />
  );
}
