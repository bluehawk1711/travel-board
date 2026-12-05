"use client";

import { useMemo } from "react";
import {
  DndContext, KeyboardSensor, PointerSensor, closestCenter, pointerWithin, useDroppable, useSensor, useSensors,
  type CollisionDetection, type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowDown, ArrowUp, CalendarDays, GripVertical, ListOrdered, MoreHorizontal } from "lucide-react";
import { Plus } from "@/components/ui/brand-icons";
import { comparePosition, isDestination, orderedTripDays, tripDateAt, visitingOrder, type VisitPlacement } from "@travel-board/shared";
import type { BoardDetail, BoardItem } from "@/lib/board-types";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { WorkspaceEmpty, WorkspacePhoto, formatWorkspaceDate, panelClass } from "./workspace-ui";

function Row({ item, number, day, editable, busy, first, last, open, up, down }: {
  item: BoardItem; number?: number; day: string; editable: boolean; busy: boolean;
  first: boolean; last: boolean; open: () => void; up: () => void; down: () => void;
}) {
  const { setNodeRef, isDragging, transform, transition, attributes, listeners } = useSortable({ id: item.id, disabled: !editable || busy });
  return (
    <div ref={setNodeRef} data-visit-row={item.id}
      className={cn("flex min-h-[68px] items-center gap-2 border-b px-3 py-2 last:border-b-0 sm:gap-3 sm:px-4", isDragging && "relative z-10 rounded-lg bg-background shadow-md")}
      style={{ transform: CSS.Transform.toString(transform), transition }}>
      {editable && <Button type="button" size="icon-sm" variant="ghost" className="touch-none cursor-grab text-muted-foreground"
        aria-label={"Drag " + item.title} {...attributes} {...listeners}><GripVertical /></Button>}
      <span className="w-5 shrink-0 text-center text-xs font-semibold tabular-nums text-muted-foreground">{number ?? "–"}</span>
      <span className="relative size-10 shrink-0 overflow-hidden rounded-lg sm:size-11"><WorkspacePhoto src={item.imageUrl} sizes="44px" /></span>
      <Button type="button" variant="ghost" onClick={open} className="block h-auto min-w-0 flex-1 rounded-sm p-0 text-left outline-offset-4 focus-visible:outline-2">
        <span className="block truncate text-sm font-semibold hover:underline">{item.title}</span>
        <span className="block truncate text-xs text-muted-foreground">{[item.visit?.city, day, item.startTime?.slice(0, 5), item.visit?.durationMinutes ? item.visit.durationMinutes + " min" : null].filter(Boolean).join(" · ")}</span>
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" size="icon-sm" variant="ghost" aria-label={"Actions for " + item.title}><MoreHorizontal /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={open}>{editable ? "Edit visit" : "View visit"}</DropdownMenuItem>
          {editable && <><DropdownMenuSeparator />
            <DropdownMenuItem disabled={first || busy} onSelect={up}><ArrowUp /> Move earlier</DropdownMenuItem>
            <DropdownMenuItem disabled={last || busy} onSelect={down}><ArrowDown /> Move later</DropdownMenuItem>
          </>}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

function DayGroup({ id, title, date, items, numbers, editable, busy, onOpen, onAdd, onMove }: {
  id: string | null; title: string; date?: string | null; items: BoardItem[]; numbers: Map<string, number>;
  editable: boolean; busy: boolean; onOpen: (id: string) => void; onAdd: (day: string | null) => void;
  onMove: (item: BoardItem, placement: VisitPlacement) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: "section:" + (id ?? "unscheduled"), disabled: !editable || busy });
  return (
    <div id={"visit-day-" + (id ?? "unscheduled")} ref={setNodeRef} className={cn("scroll-mt-44 border-t", isOver && "bg-[#eef4e9] dark:bg-[#263528]")}>
      <div className="flex min-h-11 flex-wrap items-center gap-x-2 bg-muted/45 px-4 py-1 text-xs font-semibold">
        <CalendarDays className="size-3.5 text-muted-foreground" /><h3>{title}</h3>
        {date && <span className="font-normal text-muted-foreground">{date}</span>}
        {editable && <Button type="button" size="icon-sm" variant="ghost" className="ml-auto" aria-label={"Add destination to " + title} onClick={() => onAdd(id)}><Plus /></Button>}
      </div>
      {items.length === 0 && <p className="px-4 py-3 text-xs text-muted-foreground">
        {id ? "Add a destination or move a stop into this day." : "Destinations without a day appear here."}
      </p>}
      <SortableContext items={items.map(({ id }) => id)} strategy={verticalListSortingStrategy}>
        {items.map((item, index) => (
          <Row key={item.id} item={item} day={title} number={numbers.get(item.id)} editable={editable} busy={busy}
            first={index === 0} last={index === items.length - 1} open={() => onOpen(item.id)}
            up={() => onMove(item, { sectionId: id, beforeId: items[index - 1]?.id })}
            down={() => onMove(item, { sectionId: id, beforeId: items[index + 2]?.id })} />
        ))}
      </SortableContext>
    </div>
  );
}

const visitCollision: CollisionDetection = (args) => {
  const targets = pointerWithin(args);
  const rows = targets.filter(({ id }) => !String(id).startsWith("section:"));
  return rows.length ? rows : targets.length ? targets : closestCenter(args);
};

export function VisitingList({ board, editable, busy, onOpen, onAdd, onMove, onDay }: {
  board: BoardDetail; editable: boolean; busy: boolean; onOpen: (id: string) => void; onAdd: (day: string | null) => void;
  onMove: (item: BoardItem, placement: VisitPlacement) => void; onDay: () => void;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const numbers = useMemo(() => new Map(visitingOrder(board.sections).map(({ item, number }) => [item.id, number])), [board.sections]);
  const days = orderedTripDays(board.sections);
  const unscheduled = board.sections.find((section) => section.isUnscheduled);
  const groups = days.map((day, index) => ({
    id: day.id as string | null, title: day.title, date: formatWorkspaceDate(tripDateAt(board.startDate, index)),
    items: day.items.filter(isDestination).sort(comparePosition),
  }));
  if (editable || unscheduled) groups.push({
    id: null, title: "Unscheduled places", date: null,
    items: unscheduled?.items.filter(isDestination).sort(comparePosition) ?? [],
  });
  function finish({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const from = groups.find(({ items }) => items.some(({ id }) => id === active.id));
    const to = groups.find(({ id, items }) => "section:" + (id ?? "unscheduled") === over.id || items.some((item) => item.id === over.id));
    const item = from?.items.find(({ id }) => id === active.id);
    if (!item || !to) return;
    const oldIndex = from?.items.indexOf(item) ?? -1;
    const newIndex = to.items.findIndex(({ id }) => id === over.id);
    const beforeId = newIndex < 0 ? undefined : to.items[newIndex + Number(from === to && oldIndex < newIndex)]?.id;
    onMove(item, { sectionId: to.id, beforeId });
  }
  return (
    <section className={cn(panelClass, "overflow-hidden")} aria-label="Visiting order">
      <header className="flex flex-wrap items-center justify-between gap-2 px-4 py-3.5">
        <div><h2 className="font-semibold tracking-tight">Visiting order</h2><p className="text-xs text-muted-foreground">{numbers.size} scheduled</p></div>
        {editable && <Button type="button" variant="outline" size="sm" onClick={onDay}><Plus /> Add day</Button>}
      </header>
      {groups.length ? <DndContext id={`visits-${board.id}`} sensors={sensors} collisionDetection={visitCollision} onDragEnd={finish}>
        {groups.map((group) => <DayGroup key={group.id ?? "unscheduled"} {...group} numbers={numbers} editable={editable} busy={busy} onOpen={onOpen} onAdd={onAdd} onMove={onMove} />)}
      </DndContext> : <WorkspaceEmpty icon={<ListOrdered />} title="The visiting order is open" />}
      {unscheduled?.notes && <details className="border-t px-4 py-3 text-sm">
        <summary className="cursor-pointer font-semibold">Notes from removed days</summary>
        <p className="mt-2 whitespace-pre-wrap text-muted-foreground">{unscheduled.notes}</p>
      </details>}
    </section>
  );
}
