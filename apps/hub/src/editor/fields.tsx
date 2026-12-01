"use client";

import type { Localized, Text } from "@portfolio/content";
import { cn } from "@portfolio/ui";
import { useId } from "react";
import { control } from "@/components/ui";

/** Two inputs, FR and EN. */
export function LocalizedInput({
  label,
  value,
  onChange,
  placeholder,
  multiline,
  disabled,
  group,
}: {
  label: string;
  value: Localized | undefined;
  onChange: (value: Localized, group?: string) => void;
  placeholder?: Partial<Localized>;
  multiline?: boolean;
  disabled?: boolean;
  group?: string;
}) {
  const id = useId();
  const current = value ?? { fr: "", en: "" };
  const Input = multiline ? "textarea" : "input";
  return (
    <fieldset className="grid min-w-0 gap-1" disabled={disabled}>
      <legend className="mb-1 text-xs font-semi text-muted-foreground">
        {label}
      </legend>
      {(["fr", "en"] as const).map((lang) => (
        <div key={lang} className="flex items-start gap-2">
          <label
            htmlFor={`${id}-${lang}`}
            className="w-6 pt-2 text-[0.7rem] font-semi text-muted-foreground uppercase"
          >
            {lang}
          </label>
          <Input
            id={`${id}-${lang}`}
            value={current[lang]}
            placeholder={placeholder?.[lang]}
            rows={multiline ? 3 : undefined}
            onChange={(e) =>
              onChange(
                { ...current, [lang]: e.target.value },
                group ?? `${id}-${lang}`,
              )
            }
            className={cn(control, multiline && "leading-relaxed")}
          />
        </div>
      ))}
    </fieldset>
  );
}

export const asLocalized = (text: Text | undefined): Localized =>
  text === undefined
    ? { fr: "", en: "" }
    : typeof text === "string"
      ? { fr: text, en: text }
      : text;

/** Same text in both languages is stored once. */
export const toText = (value: Localized): Text =>
  value.fr.trim() === value.en.trim()
    ? value.fr.trim()
    : { fr: value.fr.trim(), en: value.en.trim() };

/** Edit a `Text` (one string, or FR/EN). */
export function TextInput({
  label,
  value,
  onChange,
  multiline,
  group,
}: {
  label: string;
  value: Text | undefined;
  onChange: (value: Text) => void;
  multiline?: boolean;
  group?: string;
}) {
  return (
    <LocalizedInput
      label={label}
      value={asLocalized(value)}
      onChange={(v) => onChange({ fr: v.fr, en: v.en })}
      multiline={multiline}
      group={group}
    />
  );
}
