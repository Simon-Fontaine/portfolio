"use client";

import { Dialog, Kbd } from "@portfolio/ui";
import { useHubUI } from "./hub-context";

export function ShortcutsModal() {
  const { dict, shortcutsOpen, closeShortcuts } = useHubUI();

  return (
    <Dialog
      open={shortcutsOpen}
      onClose={closeShortcuts}
      title={dict.shortcuts.title}
      description={dict.shortcuts.desc}
    >
      <div className="divide-y divide-border">
        {dict.shortcuts.items.map((item) => (
          <div
            key={item.label}
            className="flex items-center justify-between gap-4 py-2.5 text-sm"
          >
            <span className="text-foreground">{item.label}</span>
            <span className="flex items-center gap-1.5">
              {item.keys.map((k) => (
                <Kbd key={k}>{k}</Kbd>
              ))}
            </span>
          </div>
        ))}
      </div>
    </Dialog>
  );
}
