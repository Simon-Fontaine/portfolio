"use client";
/** A vertical list reordered by dragging a handle (dnd-kit). */
import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  type Modifier,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  type CSSProperties,
  type HTMLAttributes,
  type ReactNode,
  useId,
} from "react";

const verticalOnly: Modifier = ({ transform }) => ({ ...transform, x: 0 });

export type HandleProps = HTMLAttributes<HTMLElement>;

function Item({
  id,
  disabled,
  children,
}: {
  id: string;
  disabled?: boolean;
  children: (handle: HandleProps, dragging: boolean) => ReactNode;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id, disabled });
  const style: CSSProperties = {
    transform: CSS.Translate.toString(transform),
    transition,
    position: "relative",
    zIndex: isDragging ? 10 : undefined,
  };
  return (
    <div ref={setNodeRef} style={style}>
      {children({ ...attributes, ...listeners } as HandleProps, isDragging)}
    </div>
  );
}

export function SortableList<T>({
  items,
  getId,
  onMove,
  disabled,
  children,
}: {
  items: T[];
  getId: (item: T) => string;
  onMove: (from: number, to: number) => void;
  disabled?: boolean;
  children: (item: T, handle: HandleProps, dragging: boolean) => ReactNode;
}) {
  // A stable id keeps the server and browser markup identical.
  const contextId = useId();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
  );
  const ids = items.map(getId);
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = ids.indexOf(String(active.id));
    const to = ids.indexOf(String(over.id));
    if (from >= 0 && to >= 0) onMove(from, to);
  };
  return (
    <DndContext
      id={contextId}
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={[verticalOnly]}
      onDragEnd={onDragEnd}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        {items.map((item) => (
          <Item key={getId(item)} id={getId(item)} disabled={disabled}>
            {(handle, dragging) => children(item, handle, dragging)}
          </Item>
        ))}
      </SortableContext>
    </DndContext>
  );
}
