"use client";
/**
 * Things that float: toasts (bottom centre, with "Annuler"), dialogs (native
 * <dialog>) and popovers (native popover, placed with CSS anchors).
 */
import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Icon, type IconName } from "./icons";
import { cn } from "./ui";

// ── Toasts ───────────────────────────────────────────────────────────────────

interface ToastItem {
  id: number;
  message: ReactNode;
  tone: "default" | "error";
  action?: { label: string; run: () => void };
}

let toasts: ToastItem[] = [];
const listeners = new Set<() => void>();
const emit = () => {
  for (const listener of listeners) listener();
};
let counter = 0;

export function toast(
  message: ReactNode,
  options: {
    tone?: "default" | "error";
    action?: { label: string; run: () => void };
    duration?: number;
  } = {},
) {
  const id = ++counter;
  toasts = [
    ...toasts.slice(-2),
    { id, message, tone: options.tone ?? "default", action: options.action },
  ];
  emit();
  const duration =
    options.duration ??
    (options.action ? 10_000 : options.tone === "error" ? 8000 : 3500);
  setTimeout(() => dismiss(id), duration);
}

function dismiss(id: number) {
  toasts = toasts.filter((t) => t.id !== id);
  emit();
}

export function toastError(error: unknown) {
  toast(error instanceof Error ? error.message : String(error), {
    tone: "error",
  });
}

export function Toaster() {
  const items = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => toasts,
    () => toasts,
  );
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-5 z-50 flex flex-col items-center gap-2 px-4"
    >
      {items.map((item) => (
        <div
          key={item.id}
          className={cn(
            "pointer-events-auto flex min-h-10 max-w-lg animate-toast items-center gap-3 rounded-lg py-2 pr-2 pl-4 text-base shadow-lg",
            item.tone === "error" ? "bg-red text-accent-ink" : "bg-ink text-bg",
          )}
        >
          {item.tone === "error" && <Icon name="warning" size={16} />}
          <span className="py-0.5">{item.message}</span>
          {item.action && (
            <button
              type="button"
              className="rounded-md px-2.5 py-1 font-semibold text-accent-line transition-colors hover:bg-white/10"
              onClick={() => {
                item.action?.run();
                dismiss(item.id);
              }}
            >
              {item.action.label}
            </button>
          )}
          <button
            type="button"
            aria-label="Fermer"
            className="rounded-md p-1 opacity-60 transition-opacity hover:opacity-100"
            onClick={() => dismiss(item.id)}
          >
            <Icon name="x" size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}

// ── Dialog ───────────────────────────────────────────────────────────────────

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  width = "md",
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  width?: "sm" | "md" | "lg" | "xl";
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onMouseDown={(e) => {
        if (e.target === ref.current) onClose();
      }}
      className={cn(
        "m-auto max-h-[calc(100dvh-4rem)] w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-line bg-surface p-0 text-ink shadow-lg",
        width === "sm" && "max-w-sm",
        width === "md" && "max-w-lg",
        width === "lg" && "max-w-2xl",
        width === "xl" && "max-w-4xl",
      )}
    >
      {open && (
        <div className="flex max-h-[calc(100dvh-4rem)] flex-col">
          <header className="flex items-start justify-between gap-4 px-6 pt-5">
            <div>
              <h2 className="text-lg font-semibold">{title}</h2>
              {description && (
                <p className="mt-1 text-base text-ink-2">{description}</p>
              )}
            </div>
            <button
              type="button"
              aria-label="Fermer"
              onClick={onClose}
              className="-mt-1 -mr-2 rounded-md p-1.5 text-ink-3 transition-colors hover:bg-hover hover:text-ink"
            >
              <Icon name="x" size={18} />
            </button>
          </header>
          <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-6 pt-4 pb-5">
            {children}
          </div>
          {footer && (
            <footer className="flex items-center justify-end gap-2 border-t border-line bg-sunken/60 px-6 py-3">
              {footer}
            </footer>
          )}
        </div>
      )}
    </dialog>
  );
}

// ── Popover and menu ─────────────────────────────────────────────────────────

export function Popover({
  button,
  children,
  align = "start",
  className,
}: {
  /** Render the trigger; spread `props` on the <button>. */
  button: (props: {
    popoverTarget: string;
    "aria-expanded": boolean;
  }) => ReactNode;
  children: (close: () => void) => ReactNode;
  align?: "start" | "end";
  className?: string;
}) {
  const raw = useId();
  const id = `pop${raw.replace(/[^a-zA-Z0-9]/g, "")}`;
  const ref = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onToggle = (event: Event) =>
      setOpen((event as ToggleEvent).newState === "open");
    el.addEventListener("toggle", onToggle);
    return () => el.removeEventListener("toggle", onToggle);
  }, []);
  const anchor = `--${id}`;
  const style = {
    positionAnchor: anchor,
    top: "anchor(bottom)",
    marginTop: 6,
    ...(align === "end"
      ? { right: "anchor(right)" }
      : { left: "anchor(left)" }),
    positionTryFallbacks: "flip-block, flip-inline",
  } as CSSProperties;
  return (
    <span
      className="inline-flex"
      style={{ anchorName: anchor } as CSSProperties}
    >
      {button({ popoverTarget: id, "aria-expanded": open })}
      <div
        ref={ref}
        id={id}
        popover="auto"
        style={style}
        className={cn(
          "min-w-48 rounded-lg border border-line bg-surface p-1 text-ink shadow-md",
          open && "animate-pop",
          className,
        )}
      >
        {open && children(() => ref.current?.hidePopover())}
      </div>
    </span>
  );
}

export function MenuItem({
  icon,
  children,
  onSelect,
  danger,
  disabled,
  hint,
}: {
  icon?: IconName;
  children: ReactNode;
  onSelect: () => void;
  danger?: boolean;
  disabled?: boolean;
  hint?: ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onSelect}
      className={cn(
        "flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-base transition-colors disabled:opacity-40",
        danger ? "text-red hover:bg-red-soft" : "hover:bg-hover",
      )}
    >
      {icon && (
        <Icon
          name={icon}
          size={15}
          className={danger ? "text-red" : "text-ink-3"}
        />
      )}
      <span className="min-w-0 flex-1">
        {children}
        {hint && <span className="block text-sm text-ink-3">{hint}</span>}
      </span>
    </button>
  );
}

export function MenuSeparator() {
  return <div className="mx-1 my-1 h-px bg-line" />;
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return (
    <div className="px-2.5 pt-1.5 pb-1 text-xs font-medium tracking-wide text-ink-3 uppercase">
      {children}
    </div>
  );
}
