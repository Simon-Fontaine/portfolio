import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * Class-name merger aware of all custom theme tokens defined in `theme.css`,
 * so consumer `className` overrides (e.g. `px-3` overriding `px-btn-x`, or
 * `text-2xl` overriding `text-subhead`) resolve deterministically.
 */
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      spacing: [
        "rail",
        "topbar",
        "gutter",
        "panel",
        "section",
        "section-head",
        "btn-x",
      ],
      radius: ["control", "tile", "panel"],
      text: ["body", "subhead", "meta", "label", "badge"],
      leading: ["heading", "control", "body"],
      "font-weight": ["nav", "semi"],
      tracking: ["display", "subhead"],
      container: ["page", "reading", "skills"],
      color: [
        "background",
        "foreground",
        "muted-foreground",
        "surface",
        "surface-hover",
        "border",
        "border-hover",
        "accent",
        "accent-hover",
        "accent-foreground",
        "accent-soft",
        "accent-underline",
        "topbar-bg",
        "backdrop",
        "success",
        "success-soft",
        "warning",
        "warning-foreground",
        "danger",
        "danger-soft",
        "doc-ink",
        "doc-muted",
        "doc-rule",
      ],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
