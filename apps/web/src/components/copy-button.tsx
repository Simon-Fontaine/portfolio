"use client";

import { buttonVariants, cn } from "@portfolio/ui";
import { useEffect, useState } from "react";

/**
 * Copies a value to the clipboard. The label changes in place ("Copy address"
 * → "Copied") without resizing the button, and is announced to screen readers.
 */
export function CopyButton({
  value,
  label,
  copiedLabel,
}: {
  value: string;
  label: string;
  copiedLabel: string;
}) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  return (
    <button
      type="button"
      className={buttonVariants({
        variant: "secondary",
        className: "inline-grid",
      })}
      data-copied={copied}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
        } catch {
          // Clipboard unavailable: the address stays visible and selectable.
        }
      }}
    >
      <span
        data-label="idle"
        className={cn(
          "[grid-area:1/1] transition-[opacity,translate] duration-[120ms,240ms] ease-[ease,var(--ease)]",
          copied && "-translate-y-2 opacity-0",
        )}
      >
        {label}
      </span>
      <span
        data-label="done"
        aria-hidden="true"
        className={cn(
          "[grid-area:1/1] transition-[opacity,translate] duration-[120ms,240ms] ease-[ease,var(--ease)]",
          copied ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0",
        )}
      >
        {copiedLabel}
      </span>
      <span className="sr-only" aria-live="polite">
        {copied ? copiedLabel : ""}
      </span>
    </button>
  );
}
