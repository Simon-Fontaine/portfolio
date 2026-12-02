"use client";
/**
 * A date you can type the way you think it: "12/11", "hier", "novembre",
 * "vers le 3/10". What was understood is shown underneath while typing; the
 * calendar button opens the browser's date picker.
 */
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { describe, parseDate, parseTime, short } from "~/lib/dates";
import { Icon } from "./icons";

export function DateField({
  value,
  onChange,
  prefer = "near",
  placeholder = "jj/mm/aaaa",
  className,
  autoFocus,
  id,
  name,
  required,
}: {
  value: string;
  onChange: (value: string) => void;
  prefer?: "past" | "future" | "near";
  placeholder?: string;
  className?: string;
  autoFocus?: boolean;
  id?: string;
  name?: string;
  required?: boolean;
}) {
  const [text, setText] = useState(short(value));
  const [focused, setFocused] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!focused) setText(short(value));
  }, [value, focused]);

  const parsed = parseDate(text, { prefer });
  const commit = () => {
    if (parsed.ok && parsed.value !== value) onChange(parsed.value);
    if (parsed.ok) setText(short(parsed.value));
  };
  const showHint = focused && text.trim() !== "" && text !== short(value);
  const invalid = !parsed.ok && !focused && text.trim() !== "";

  return (
    <div className={cn("relative", className)}>
      <input
        id={id}
        name={name}
        required={required}
        autoFocus={autoFocus}
        value={text}
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => setText(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          commit();
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            commit();
            (e.target as HTMLInputElement).blur();
          }
        }}
        className={cn(
          "h-8 w-full rounded-md border bg-surface pr-8 pl-2.5 text-ink shadow-sm transition-colors duration-150 hover:border-line-strong focus:outline-none focus:ring-2",
          invalid
            ? "border-red focus:ring-red-soft"
            : "border-line focus:border-accent focus:ring-accent-soft",
        )}
      />
      <button
        type="button"
        tabIndex={-1}
        aria-label="Choisir dans le calendrier"
        title="Calendrier"
        onClick={() => picker.current?.showPicker()}
        className="absolute top-1 right-1 flex size-6 items-center justify-center rounded text-ink-3 transition-colors hover:bg-hover hover:text-ink"
      >
        <Icon name="calendar" size="sm" />
      </button>
      <input
        ref={picker}
        type="date"
        tabIndex={-1}
        aria-hidden="true"
        className="pointer-events-none absolute right-0 bottom-0 h-0 w-0 opacity-0"
        value={/^\d{4}-\d{2}-\d{2}$/.test(value) ? value : ""}
        onChange={(e) => {
          if (e.target.value) {
            onChange(e.target.value);
            setText(short(e.target.value));
          }
        }}
      />
      {(showHint || invalid) && (
        <div
          className={cn(
            "absolute top-full left-0 z-10 mt-1 rounded-md px-2 py-0.5 text-sm whitespace-nowrap shadow-sm",
            parsed.ok ? "bg-ink text-bg" : "bg-red text-accent-ink",
          )}
        >
          {parsed.ok
            ? parsed.value
              ? describe(parsed.value)
              : "Aucune date"
            : `${parsed.error} — essayez 12/11, « hier » ou « novembre »`}
        </div>
      )}
    </div>
  );
}

export function TimeField({
  value,
  onChange,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  className?: string;
}) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const parsed = parseTime(text);
  return (
    <input
      value={text}
      placeholder="hh:mm"
      autoComplete="off"
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        if (parsed !== null) {
          setText(parsed);
          if (parsed !== value) onChange(parsed);
        }
      }}
      className={cn(
        "h-8 min-w-0 rounded-md border bg-surface px-2.5 text-ink shadow-sm transition-colors duration-150 hover:border-line-strong focus:outline-none focus:ring-2",
        parsed === null
          ? "border-red focus:ring-red-soft"
          : "border-line focus:border-accent focus:ring-accent-soft",
        className,
      )}
    />
  );
}
