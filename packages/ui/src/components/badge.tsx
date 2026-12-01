import type { HTMLAttributes } from "react";
import { cn } from "../cn";

export type BadgeTone =
  | "neutral"
  | "accent"
  | "success"
  | "warning"
  | "danger"
  | "outline";

const toneClasses: Record<BadgeTone, string> = {
  neutral: "bg-surface-hover text-muted-foreground",
  accent: "bg-accent-soft text-foreground",
  success: "bg-success-soft text-foreground",
  warning: "bg-warning text-warning-foreground",
  danger: "bg-danger-soft text-danger",
  outline: "border-2 border-border bg-background text-muted-foreground",
};

const dotClasses: Record<BadgeTone, string> = {
  neutral: "bg-muted-foreground",
  accent: "bg-accent",
  success: "bg-success",
  warning: "bg-warning-foreground",
  danger: "bg-danger",
  outline: "bg-muted-foreground",
};

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  dot?: boolean;
  pill?: boolean;
}

export function Badge({
  tone = "neutral",
  dot = false,
  pill = false,
  className,
  children,
  ...props
}: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-[0.8125rem] font-[650] whitespace-nowrap",
        pill ? "rounded-control px-2.5 py-0.5" : "rounded-md px-2 py-0.5",
        toneClasses[tone],
        className,
      )}
      {...props}
    >
      {dot && (
        <span
          className={cn(
            "size-[0.45rem] shrink-0 rounded-full",
            dotClasses[tone],
          )}
          aria-hidden="true"
        />
      )}
      {children}
    </span>
  );
}
