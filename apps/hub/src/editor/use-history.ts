"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { isTyping } from "@/components/ui";

/**
 * Editor state with undo/redo. Consecutive edits with the same `group` within
 * a second are merged (typing a word is one step). Ctrl+Z / Ctrl+Shift+Z (or
 * Ctrl+Y) work outside text fields; inside a field the browser's own undo runs.
 */
export function useHistory<T>(initial: T) {
  const [state, setState] = useState({
    present: initial,
    past: [] as T[],
    future: [] as T[],
  });
  const lastGroup = useRef<{ key: string; at: number } | null>(null);

  const set = useCallback((next: T | ((prev: T) => T), group?: string) => {
    setState((s) => {
      const value =
        typeof next === "function" ? (next as (prev: T) => T)(s.present) : next;
      if (Object.is(value, s.present)) return s;
      const now = Date.now();
      const merge =
        group &&
        lastGroup.current?.key === group &&
        now - lastGroup.current.at < 1000;
      lastGroup.current = group ? { key: group, at: now } : null;
      return {
        present: value,
        past: merge ? s.past : [...s.past.slice(-99), s.present],
        future: [],
      };
    });
  }, []);

  const undo = useCallback(() => {
    lastGroup.current = null;
    setState((s) =>
      s.past.length
        ? {
            present: s.past[s.past.length - 1],
            past: s.past.slice(0, -1),
            future: [s.present, ...s.future],
          }
        : s,
    );
  }, []);

  const redo = useCallback(() => {
    lastGroup.current = null;
    setState((s) =>
      s.future.length
        ? {
            present: s.future[0],
            past: [...s.past, s.present],
            future: s.future.slice(1),
          }
        : s,
    );
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || isTyping(e.target)) return;
      const key = e.key.toLowerCase();
      if (key === "z" && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if (key === "y" || (key === "z" && e.shiftKey)) {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo]);

  return {
    value: state.present,
    set,
    undo,
    redo,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
  };
}
