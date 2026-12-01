"use client";

import { Badge, cn } from "@portfolio/ui";
import Link from "next/link";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import type { Result } from "@/actions/result";
import {
  PROVENANCE_LABEL,
  PROVENANCE_TONE,
  STATUS_LABEL,
  STATUS_TONE,
} from "@/lib/labels";
import type { ApplicationStatus, Provenance } from "@/server/enums";

export function PageHeader({
  title,
  description,
  back,
  actions,
}: {
  title: ReactNode;
  description?: ReactNode;
  back?: { href: string; label: string };
  actions?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {back && (
          <Link
            href={back.href}
            className="mb-1 inline-block text-sm text-muted-foreground hover:text-foreground"
          >
            ← {back.label}
          </Link>
        )}
        <h1 className="font-display text-2xl font-bold tracking-display">
          {title}
        </h1>
        {description && (
          <div className="mt-1 text-sm text-muted-foreground">
            {description}
          </div>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      )}
    </header>
  );
}

export function Section({
  title,
  hint,
  actions,
  children,
  className,
  id,
}: {
  title: string;
  hint?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <section
      id={id}
      aria-label={title}
      className={cn(
        "rounded-tile border border-border bg-background p-4",
        className,
      )}
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semi">{title}</h2>
          {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
        </div>
        {actions && <div className="flex items-center gap-1.5">{actions}</div>}
      </div>
      {children}
    </section>
  );
}

export function StatusBadge({ status }: { status: ApplicationStatus }) {
  return (
    <Badge tone={STATUS_TONE[status]} dot>
      {STATUS_LABEL[status]}
    </Badge>
  );
}

export function ProvenanceBadge({
  provenance,
  title,
}: {
  provenance: Provenance;
  title?: string | null;
}) {
  return (
    <Badge tone={PROVENANCE_TONE[provenance]} title={title ?? undefined}>
      {PROVENANCE_LABEL[provenance]}
    </Badge>
  );
}

/** A labelled control; `hint` is the writing guideline for the field. */
export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: string;
  hint?: string;
  children: (id: string) => ReactNode;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={className}>
      <label
        htmlFor={id}
        className="mb-1 block text-xs font-semi text-muted-foreground"
      >
        {label}
      </label>
      {children(id)}
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** Compact inputs for dense forms. */
export const control =
  "w-full min-h-9 rounded-lg border border-border bg-background px-2.5 py-1.5 text-sm text-foreground placeholder:text-muted-foreground/70 hover:border-border-hover focus-visible:border-accent focus-visible:outline-none disabled:opacity-60";

export type SaveState = "idle" | "saving" | "saved" | "error";

/**
 * Save `value` shortly after the last change. Returns the state, plus `flush`
 * to save immediately (e.g. before leaving the page).
 */
export function useAutosave<T>(
  value: T,
  save: (value: T) => Promise<Result<unknown>>,
  {
    delay = 700,
    onError,
  }: { delay?: number; onError?: (e: string) => void } = {},
) {
  const [state, setState] = useState<SaveState>("idle");
  // Compare by content: callers may pass a new object on every render, and a
  // remount (or React's dev double effects) must not save unchanged data.
  const key = JSON.stringify(value);
  const saved = useRef(key);
  const latest = useRef(key);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveRef = useRef(save);
  saveRef.current = save;
  const errorRef = useRef(onError);
  errorRef.current = onError;

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const current = latest.current;
    if (current === saved.current) return;
    saved.current = current;
    setState("saving");
    const result = await saveRef.current(JSON.parse(current) as T);
    if (!result.ok) {
      saved.current = ""; // retry on the next change
      setState("error");
      errorRef.current?.(result.error);
    } else setState("saved");
  }, []);

  useEffect(() => {
    latest.current = key;
    if (key === saved.current) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), delay);
  }, [key, delay, flush]);

  useEffect(() => {
    const beforeUnload = (e: BeforeUnloadEvent) => {
      if (latest.current !== saved.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      void flush();
    };
  }, [flush]);

  return { state, flush };
}

export function SaveIndicator({ state }: { state: SaveState }) {
  const text = {
    idle: "",
    saving: "Enregistrement…",
    saved: "Enregistré",
    error: "Non enregistré",
  }[state];
  return (
    <output
      aria-live="polite"
      className={cn(
        "text-xs",
        state === "error" ? "text-danger" : "text-muted-foreground",
      )}
    >
      {text}
    </output>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-sm text-muted-foreground">
      {children}
    </p>
  );
}

/** True when the keyboard focus is in a text field (shortcuts stay quiet). */
export function isTyping(target: EventTarget | null) {
  const el = target as HTMLElement | null;
  return Boolean(
    el &&
      (el.isContentEditable ||
        ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName)),
  );
}
