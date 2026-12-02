import { type ClassNameValue, extendTailwindMerge } from "tailwind-merge";

/**
 * tailwind-merge knows Tailwind's default theme, not the names the two apps
 * add to it (src/app/globals.css, hub/app/globals.css). Without them it would
 * take `text-meta` for a colour and drop it next to `text-muted-foreground`.
 */
const merge = extendTailwindMerge({
  extend: {
    theme: {
      text: ["body", "meta", "title"],
      "font-weight": ["label"],
      tracking: ["snug"],
      radius: ["control", "tile", "panel"],
      spacing: ["rail", "topbar", "gutter"],
      shadow: ["paper"],
      animate: ["pop", "toast"],
    },
  },
});

/** Join class names, skipping falsy values; a later class wins over an earlier one it conflicts with. */
export function cn(...classes: ClassNameValue[]) {
  return merge(classes);
}
