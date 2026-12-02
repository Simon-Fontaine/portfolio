"use client";
/**
 * A value shown as text that becomes a field when clicked, and saves itself
 * when you leave it (Enter or a click elsewhere). Escape cancels.
 */
import { type ReactNode, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { DateField } from "./date-field";
import { Icon } from "./icons";
import { toastError } from "./overlays";

export function InlineField({
  label,
  value,
  onSave,
  placeholder = "Ajouter",
  multiline,
  type = "text",
  display,
  hint,
}: {
  label: string;
  value: string;
  onSave: (value: string) => Promise<unknown> | unknown;
  placeholder?: string;
  multiline?: boolean;
  type?: "text" | "url";
  display?: ReactNode;
  hint?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!editing) setDraft(value);
  }, [value, editing]);
  useEffect(() => {
    if (editing) ref.current?.focus();
  }, [editing]);

  const save = async () => {
    setEditing(false);
    if (draft.trim() === value.trim()) return;
    try {
      await onSave(draft.trim());
    } catch (error) {
      setDraft(value);
      toastError(error);
    }
  };

  const field = multiline ? (
    <textarea
      ref={ref}
      value={draft}
      rows={3}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          setDraft(value);
          setEditing(false);
        }
      }}
      className="min-h-20 w-full resize-none rounded-md border border-accent bg-surface px-2.5 py-1.5 leading-relaxed ring-2 ring-accent-soft field-sizing-content focus:outline-none"
    />
  ) : (
    <input
      ref={ref}
      type={type}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => {
        if (e.key === "Enter") ref.current?.blur();
        if (e.key === "Escape") {
          setDraft(value);
          setEditing(false);
        }
      }}
      className="h-8 w-full rounded-md border border-accent bg-surface px-2.5 ring-2 ring-accent-soft focus:outline-none"
    />
  );

  return (
    <div className="group">
      <div className="mb-0.5 text-sm text-ink-3">{label}</div>
      {editing ? (
        field
      ) : (
        <button
          type="button"
          onClick={() => setEditing(true)}
          title={hint ?? `Modifier : ${label.toLowerCase()}`}
          className={cn(
            "-mx-1.5 block w-[calc(100%+0.75rem)] rounded-md px-1.5 py-0.5 text-left transition-colors hover:bg-hover",
            multiline && "whitespace-pre-line",
            !value && "text-ink-3",
          )}
        >
          {value ? (display ?? value) : placeholder}
        </button>
      )}
    </div>
  );
}

export function InlineSelect<T extends string>({
  label,
  value,
  options,
  onSave,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onSave: (value: T) => Promise<unknown> | unknown;
}) {
  return (
    <div>
      <div className="mb-0.5 text-sm text-ink-3">{label}</div>
      {/* Looks like the other values until hovered, like InlineField. */}
      <span className="group/select relative -mx-1.5 block">
        <select
          value={value}
          onChange={(e) => {
            Promise.resolve(onSave(e.target.value as T)).catch(toastError);
          }}
          className="h-7 w-full cursor-pointer appearance-none rounded-md border border-transparent bg-transparent pr-7 pl-1.5 text-ink transition-colors hover:bg-hover focus:border-accent focus:bg-surface focus:ring-2 focus:ring-accent-soft focus:outline-none"
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <Icon
          name="chevronDown"
          size="sm"
          className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-ink-3 opacity-0 transition-opacity group-hover/select:opacity-100"
        />
      </span>
    </div>
  );
}

export function InlineDate({
  label,
  value,
  onSave,
  prefer = "past",
}: {
  label: string;
  value: string;
  onSave: (value: string) => Promise<unknown> | unknown;
  prefer?: "past" | "future" | "near";
}) {
  return (
    <div>
      <div className="mb-0.5 text-sm text-ink-3">{label}</div>
      <DateField
        value={value}
        prefer={prefer}
        onChange={(v) => {
          Promise.resolve(onSave(v)).catch(toastError);
        }}
      />
    </div>
  );
}
