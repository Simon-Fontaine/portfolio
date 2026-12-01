"use client";

import { cn } from "@portfolio/ui";
import { type ReactNode, useState } from "react";

export function move<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length || from === to) return list;
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/**
 * A vertical list reordered by drag and drop, by the ↑ ↓ buttons, or with
 * Alt+↑ / Alt+↓ when a row has focus.
 */
export function SortableList<T>({
  items,
  getKey,
  onMove,
  renderItem,
  label,
  disabled,
  className,
}: {
  items: T[];
  getKey: (item: T) => string;
  onMove: (from: number, to: number) => void;
  renderItem: (item: T, index: number) => ReactNode;
  label: string;
  disabled?: boolean;
  className?: string;
}) {
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  return (
    <ul aria-label={label} className={cn("flex flex-col gap-1", className)}>
      {items.map((item, index) => (
        <li
          key={getKey(item)}
          draggable={!disabled}
          onDragStart={(e) => {
            setDragging(index);
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData("text/plain", String(index));
          }}
          onDragOver={(e) => {
            if (dragging === null) return;
            e.preventDefault();
            setOver(index);
          }}
          onDragEnd={() => {
            setDragging(null);
            setOver(null);
          }}
          onDrop={(e) => {
            e.preventDefault();
            if (dragging !== null) onMove(dragging, index);
            setDragging(null);
            setOver(null);
          }}
          onKeyDown={(e) => {
            if (disabled || !e.altKey) return;
            if (e.key === "ArrowUp" || e.key === "ArrowDown") {
              e.preventDefault();
              e.stopPropagation();
              onMove(index, index + (e.key === "ArrowUp" ? -1 : 1));
            }
          }}
          className={cn(
            "group/sort relative rounded-lg",
            dragging === index && "opacity-40",
            over === index &&
              dragging !== null &&
              dragging !== index &&
              "ring-2 ring-accent",
          )}
        >
          <div className="flex items-start gap-1">
            {!disabled && (
              <div className="flex shrink-0 flex-col pt-1 opacity-30 group-focus-within/sort:opacity-100 group-hover/sort:opacity-100">
                <button
                  type="button"
                  aria-label="Monter"
                  disabled={index === 0}
                  onClick={() => onMove(index, index - 1)}
                  className="h-4 w-5 text-[0.65rem] leading-none text-muted-foreground hover:text-foreground disabled:opacity-20"
                >
                  ▲
                </button>
                <span
                  aria-hidden="true"
                  className="cursor-grab text-center text-xs leading-none text-muted-foreground"
                >
                  ⋮⋮
                </span>
                <button
                  type="button"
                  aria-label="Descendre"
                  disabled={index === items.length - 1}
                  onClick={() => onMove(index, index + 1)}
                  className="h-4 w-5 text-[0.65rem] leading-none text-muted-foreground hover:text-foreground disabled:opacity-20"
                >
                  ▼
                </button>
              </div>
            )}
            <div className="min-w-0 flex-1">{renderItem(item, index)}</div>
          </div>
        </li>
      ))}
    </ul>
  );
}
