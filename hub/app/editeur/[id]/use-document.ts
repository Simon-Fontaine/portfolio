"use client";
/**
 * The document being edited: undo and redo for the whole session, and
 * autosave (700 ms after the last change, and when leaving the page).
 */
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import type { Doc } from "~/lib/types";

export type SaveStatus = "saved" | "pending" | "saving" | "error";

interface History {
  past: Doc[];
  present: Doc;
  future: Doc[];
}

export function useDocument(initial: Doc, readOnly: boolean) {
  const [, render] = useReducer((n: number) => n + 1, 0);
  const history = useRef<History>({ past: [], present: initial, future: [] });
  const last = useRef<{ key?: string; at: number }>({ at: 0 });
  const saved = useRef(JSON.stringify(initial));
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [status, setStatus] = useState<SaveStatus>("saved");
  const [error, setError] = useState("");

  const persist = useCallback(async (keepalive = false) => {
    clearTimeout(timer.current);
    const doc = history.current.present;
    const json = JSON.stringify(doc);
    if (json === saved.current) {
      setStatus("saved");
      return true;
    }
    setStatus("saving");
    try {
      const response = await fetch(`/api/documents/${doc.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: json,
        keepalive,
      });
      if (!response.ok)
        throw new Error(
          ((await response.json()) as { error?: string }).error ??
            "Échec de l'enregistrement",
        );
      saved.current = json;
      setError("");
      setStatus(
        JSON.stringify(history.current.present) === json ? "saved" : "pending",
      );
      return true;
    } catch (e) {
      setError((e as Error).message);
      setStatus("error");
      return false;
    }
  }, []);

  const schedule = useCallback(() => {
    setStatus("pending");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      persist();
    }, 700);
  }, [persist]);

  /** Change the document. Changes with the same `coalesce` key within 1.5 s form one undo step. */
  const update = useCallback(
    (change: (doc: Doc) => Doc, coalesce?: string) => {
      if (readOnly) return;
      const h = history.current;
      const next = change(h.present);
      if (next === h.present) return;
      const now = Date.now();
      const merge =
        coalesce !== undefined &&
        last.current.key === coalesce &&
        now - last.current.at < 1500;
      last.current = { key: coalesce, at: now };
      history.current = merge
        ? { ...h, present: next, future: [] }
        : {
            past: [...h.past.slice(-200), h.present],
            present: next,
            future: [],
          };
      render();
      schedule();
    },
    [readOnly, schedule],
  );

  const step = useCallback(
    (direction: "undo" | "redo") => {
      const h = history.current;
      const source = direction === "undo" ? h.past : h.future;
      if (!source.length) return;
      // Leave the field being edited, so every field shows the restored text.
      (document.activeElement as HTMLElement | null)?.blur?.();
      history.current =
        direction === "undo"
          ? {
              past: h.past.slice(0, -1),
              present: h.past[h.past.length - 1],
              future: [h.present, ...h.future],
            }
          : {
              past: [...h.past, h.present],
              present: h.future[0],
              future: h.future.slice(1),
            };
      last.current = { at: 0 };
      render();
      schedule();
    },
    [schedule],
  );

  useEffect(() => {
    const flush = () => {
      if (JSON.stringify(history.current.present) !== saved.current)
        persist(true);
    };
    window.addEventListener("beforeunload", flush);
    return () => {
      window.removeEventListener("beforeunload", flush);
      flush();
    };
  }, [persist]);

  return {
    doc: history.current.present,
    update,
    undo: () => step("undo"),
    redo: () => step("redo"),
    canUndo: history.current.past.length > 0,
    canRedo: history.current.future.length > 0,
    status,
    error,
    save: persist,
  };
}
