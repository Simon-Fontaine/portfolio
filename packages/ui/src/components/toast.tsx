"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useState,
} from "react";
import { cn } from "../cn";

export interface ToastItem {
  id: number;
  message: string;
  tone?: "default" | "success" | "warning" | "danger";
  action?: { label: string; onClick: () => void | Promise<void> };
}

interface ToastContextValue {
  push: (toast: Omit<ToastItem, "id">) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

let counter = 1;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: number) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const push = useCallback(
    (toast: Omit<ToastItem, "id">) => {
      const id = counter++;
      setItems((prev) => [...prev, { ...toast, id }]);
      const duration = toast.action ? 7000 : 3500;
      setTimeout(() => dismiss(id), duration);
    },
    [dismiss],
  );

  return (
    <ToastContext.Provider value={{ push }}>
      {children}
      <output
        aria-live="polite"
        className="pointer-events-none fixed right-4 bottom-4 z-50 flex max-w-sm flex-col gap-2 print:hidden"
      >
        {items.map((item) => (
          <div
            key={item.id}
            className={cn(
              "pointer-events-auto flex items-center justify-between gap-3 rounded-tile border-2 border-border bg-background px-4 py-3 text-sm font-medium text-foreground shadow-lg",
              item.tone === "danger" && "border-danger bg-danger-soft",
              item.tone === "warning" && "border-warning bg-warning",
              item.tone === "success" && "border-success bg-success-soft",
            )}
          >
            <span>{item.message}</span>
            {item.action && (
              <button
                type="button"
                onClick={() => {
                  const fn = item.action?.onClick;
                  dismiss(item.id);
                  void fn?.();
                }}
                className="shrink-0 rounded-control bg-accent px-3 py-1 text-xs font-bold text-accent-foreground hover:bg-accent-hover"
              >
                {item.action.label}
              </button>
            )}
          </div>
        ))}
      </output>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used within a ToastProvider");
  return ctx;
}
