"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { canEditBoard } from "@travel-board/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowDown, ArrowUp, ChevronDown, Copy, GripVertical, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { Plus } from "@/components/ui/brand-icons";
import { BoardItemForm, ITEM_LABELS } from "@/components/board-item-form";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  copyBoardSectionToBoard,
  createBoardSection,
  deleteBoardItem,
  deleteBoardSection,
  duplicateBoardSection,
  moveBoardItem,
  reorderBoardItems,
  reorderBoardSections,
  updateBoardSection,
} from "@/lib/boards";
import {
  applyBoardChange,
  type BoardChangeEvent,
  type BoardDetail,
  type BoardItem,
  type BoardSection,
} from "@/lib/board-types";
import { queryKeys, useMyBoards } from "@/lib/queries";
import { cn } from "@/lib/utils";

type EditorPanel =
  | { kind: "section"; section?: BoardSection }
  | { kind: "item"; section: BoardSection; item?: BoardItem }
  | { kind: "delete-section"; section: BoardSection }
  | { kind: "delete-item"; item: BoardItem };

function ItemRow({
  item,
  disabled,
  onEdit,
  onRemove,
  onMove,
  onEarlier,
  onLater,
  destinations,
  renderDetails,
}: {
  item: BoardItem;
  disabled: boolean;
  onEdit: () => void;
  onRemove: () => void;
  onMove: (sectionId: string) => void;
  onEarlier?: () => void;
  onLater?: () => void;
  destinations: BoardSection[];
  renderDetails?: (item: BoardItem) => ReactNode;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: item.id, disabled });
  return (
    <li
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
      }}
      className={cn(
        "flex items-start gap-2 border-b border-border py-2 last:border-b-0 sm:gap-3",
        isDragging && "relative z-10 rounded-md bg-card shadow-md",
      )}
    >
      <Button
        type="button"
        variant="ghost"
        size="icon"
        disabled={disabled}
        ref={setActivatorNodeRef}
        className="size-11 touch-none cursor-grab text-muted-foreground active:cursor-grabbing"
        {...attributes}
        {...listeners}
        aria-label={`Reorder ${item.title}`}
      >
        <GripVertical aria-hidden />
      </Button>
      <div className="min-w-0 flex-1 space-y-1 self-center py-1">
        <p className="wrap-break-word text-sm font-semibold">{item.title}</p>
        <p className="text-xs text-muted-foreground">
          {[ITEM_LABELS[item.type], item.date?.slice(0, 10), item.startTime]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {item.description && (
          <p className="line-clamp-2 wrap-break-word text-sm text-muted-foreground">
            {item.description}
          </p>
        )}
        {renderDetails?.(item)}
        {item.placeCategory && item.placeId && (
          <Link
            href={`/places/${encodeURIComponent(item.placeId)}`}
            className="text-xs underline underline-offset-2"
          >
            Place details
          </Link>
        )}
        {item.type === "LINK" && item.url && (
          <a
            href={item.url}
            target="_blank"
            rel="noreferrer"
            className="block text-xs underline underline-offset-2"
          >
            Open link
          </a>
        )}
      </div>
      {item.imageUrl && (
        <Image
          src={item.imageUrl}
          alt=""
          width={56}
          height={56}
          unoptimized
          className="size-12 shrink-0 self-center rounded-lg object-cover"
        />
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            disabled={disabled}
            className="size-11"
            aria-label={`Actions for ${item.title}`}
          >
            <MoreHorizontal aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={onEdit}>
            <Pencil aria-hidden /> Edit
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!onEarlier} onSelect={onEarlier}>
            <ArrowUp aria-hidden /> Move earlier
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!onLater} onSelect={onLater}>
            <ArrowDown aria-hidden /> Move later
          </DropdownMenuItem>
          {destinations.length > 0 && (
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>Move to section</DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="max-h-64 overflow-auto">
                {destinations.map((section) => (
                  <DropdownMenuItem
                    key={section.id}
                    onSelect={() => onMove(section.id)}
                  >
                    {section.title}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={onRemove}>
            <Trash2 aria-hidden /> Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

function SectionTitleForm({
  initialTitle,
  suggestedTitle,
  pending,
  onSubmit,
}: {
  initialTitle?: string;
  suggestedTitle?: string;
  pending: boolean;
  onSubmit: (title: string) => void;
}) {
  const [title, setTitle] = useState(initialTitle ?? suggestedTitle ?? "");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (title.trim() && !pending) onSubmit(title.trim());
  };
  return (
    <form onSubmit={submit} className="space-y-4 px-5 pb-6">
      <div className="space-y-2">
        <Label htmlFor="board-section-title">Section name</Label>
        <Input
          id="board-section-title"
          autoFocus
          value={title}
          maxLength={120}
          required
          onChange={(event) => setTitle(event.target.value)}
        />
      </div>
      <Button
        type="submit"
        disabled={pending || !title.trim()}
        className="w-full"
      >
        {pending ? "Saving…" : initialTitle ? "Save name" : "Add section"}
      </Button>
    </form>
  );
}

export function BoardItinerary({
  board,
  renderDetails,
}: {
  board: BoardDetail;
  renderDetails?: (item: BoardItem) => ReactNode;
}) {
  const queryClient = useQueryClient();
  const [panel, setPanel] = useState<EditorPanel | null>(null);
  const [itemSaving, setItemSaving] = useState(false);
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [optimistic, setOptimistic] = useState<{
    sectionId: string;
    items: BoardItem[];
  } | null>(null);
  const boardKey = queryKeys.board(board.id);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  const mutate = useMutation({
    mutationFn: (action: () => Promise<void>) => action(),
    onSuccess: () => setPanel(null),
  });
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: boardKey, exact: true });
    await queryClient.invalidateQueries({ queryKey: queryKeys.myBoards });
  };
  const orderedSections = [...board.sections].sort(
    (a, b) => a.position - b.position,
  );
  // Day copying targets any other board the user can edit.
  const { data: myBoards } = useMyBoards();
  const otherBoards = (myBoards ?? []).filter(
    (candidate) =>
      candidate.id !== board.id &&
      canEditBoard(candidate),
  );
  const actionError = mutate.isError
    ? mutate.error instanceof Error
      ? mutate.error.message
      : "Could not update this board."
    : null;
  const removing =
    panel?.kind === "delete-item" || panel?.kind === "delete-section";
  const label = board.boardType === "ITINERARY" ? "Itinerary" : "Sections";

  function open(next: EditorPanel | null) {
    mutate.reset();
    setPanel(next);
  }

  function patch(event: Omit<BoardChangeEvent, "boardId" | "actorId" | "at">) {
    queryClient.setQueryData<BoardDetail>(boardKey, (current) =>
      current
        ? applyBoardChange(current, {
            ...event,
            boardId: board.id,
            actorId: "",
            at: new Date().toISOString(),
          })
        : current,
    );
  }

  function reorderSection(from: number, to: number) {
    if (to < 0 || to >= orderedSections.length || mutate.isPending) return;
    mutate.mutate(async () => {
      await reorderBoardSections(
        board.id,
        arrayMove(orderedSections, from, to).map((section) => section.id),
      );
      await refresh();
    });
  }

  function reorderItems(
    section: BoardSection,
    items: BoardItem[],
    from: number,
    to: number,
  ) {
    if (
      from < 0 ||
      to < 0 ||
      to >= items.length ||
      from === to ||
      mutate.isPending
    )
      return;
    const ordered = arrayMove(items, from, to);
    setOptimistic({ sectionId: section.id, items: ordered });
    mutate.mutate(async () => {
      try {
        await reorderBoardItems(
          board.id,
          section.id,
          ordered.map((item) => item.id),
        );
        patch({
          type: "items:reordered",
          sectionId: section.id,
          orderedItemIds: ordered.map((item) => item.id),
        });
      } finally {
        setOptimistic(null);
      }
    });
  }

  function dropItem(
    event: DragEndEvent,
    section: BoardSection,
    items: BoardItem[],
  ) {
    if (!event.over) return;
    reorderItems(
      section,
      items,
      items.findIndex((item) => item.id === event.active.id),
      items.findIndex((item) => item.id === event.over?.id),
    );
  }

  return (
    <section aria-label={label} className="mt-10 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold tracking-tight">{label}</h2>
        <Button
          variant="outline"
          className="shadow-none"
          disabled={mutate.isPending}
          onClick={() => open({ kind: "section" })}
        >
          <Plus aria-hidden /> Add section
        </Button>
      </div>
      {actionError && !panel && (
        <p role="alert" className="text-sm text-destructive">
          {actionError}
        </p>
      )}
      {orderedSections.length === 0 && (
        <p className="rounded-2xl border border-dashed border-border p-6 text-sm text-muted-foreground">
          Add a section to start organizing your trip.
        </p>
      )}
      {orderedSections.map((section, index) => {
        const isCollapsed = collapsed.includes(section.id);
        const items =
          optimistic?.sectionId === section.id
            ? optimistic.items
            : [...section.items].sort((a, b) => a.position - b.position);
        return (
          <Card key={section.id} className="gap-0 rounded-2xl p-0 shadow-none">
            <div className="flex items-center gap-1 px-2 py-2 sm:gap-2 sm:px-4">
              <Button
                variant="ghost"
                onClick={() =>
                  setCollapsed((previous) =>
                    isCollapsed
                      ? previous.filter((id) => id !== section.id)
                      : [...previous, section.id],
                  )
                }
                aria-expanded={!isCollapsed}
                aria-controls={`section-${section.id}`}
                className="min-w-0 flex-1 justify-start rounded-xl px-2 text-left"
              >
                <ChevronDown
                  aria-hidden
                  className={cn(
                    "transition-transform motion-reduce:transition-none",
                    isCollapsed && "-rotate-90",
                  )}
                />
                <span className="truncate text-base">{section.title}</span>
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={mutate.isPending}
                onClick={() => open({ kind: "item", section })}
              >
                <Plus aria-hidden /> Add item
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    disabled={mutate.isPending}
                    className="size-11"
                    aria-label={`Actions for ${section.title}`}
                  >
                    <MoreHorizontal aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem
                    onSelect={() => open({ kind: "section", section })}
                  >
                    <Pencil aria-hidden /> Rename
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={index === 0}
                    onSelect={() => reorderSection(index, index - 1)}
                  >
                    <ArrowUp aria-hidden /> Move earlier
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={index === orderedSections.length - 1}
                    onSelect={() => reorderSection(index, index + 1)}
                  >
                    <ArrowDown aria-hidden /> Move later
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={() =>
                      mutate.mutate(async () => {
                        await duplicateBoardSection(board.id, section.id);
                        await refresh();
                      })
                    }
                  >
                    <Copy aria-hidden /> Duplicate section
                  </DropdownMenuItem>
                  {/* Copy the day (with its stops) into another editable board. */}
                  <DropdownMenuSub>
                    <DropdownMenuSubTrigger>
                      <Copy aria-hidden /> Copy day to board
                    </DropdownMenuSubTrigger>
                    <DropdownMenuSubContent>
                      {otherBoards.length > 0 ? (
                        otherBoards.map((target) => (
                          <DropdownMenuItem
                            key={target.id}
                            onSelect={() =>
                              mutate.mutate(async () => {
                                await copyBoardSectionToBoard(
                                  board.id,
                                  section.id,
                                  target.id,
                                );
                              })
                            }
                          >
                            {target.title}
                          </DropdownMenuItem>
                        ))
                      ) : (
                        <DropdownMenuItem disabled>
                          No other editable boards
                        </DropdownMenuItem>
                      )}
                    </DropdownMenuSubContent>
                  </DropdownMenuSub>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    variant="destructive"
                    onSelect={() => open({ kind: "delete-section", section })}
                  >
                    <Trash2 aria-hidden /> Delete section
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            <div
              id={`section-${section.id}`}
              hidden={isCollapsed}
              className="border-t border-border px-2 sm:px-4"
            >
              {items.length ? (
                <DndContext
                  id={`itinerary-${section.id}`}
                  sensors={sensors}
                  collisionDetection={closestCenter}
                  onDragEnd={(event) => dropItem(event, section, items)}
                >
                  <SortableContext
                    items={items.map((item) => item.id)}
                    strategy={verticalListSortingStrategy}
                  >
                    <ul>
                      {items.map((item, itemIndex) => (
                        <ItemRow
                          item={item}
                          key={item.id}
                          disabled={mutate.isPending}
                          renderDetails={renderDetails}
                          destinations={orderedSections.filter(
                            (candidate) => candidate.id !== section.id,
                          )}
                          onEdit={() => open({ kind: "item", section, item })}
                          onRemove={() => open({ kind: "delete-item", item })}
                          onEarlier={
                            itemIndex > 0
                              ? () =>
                                  reorderItems(
                                    section,
                                    items,
                                    itemIndex,
                                    itemIndex - 1,
                                  )
                              : undefined
                          }
                          onLater={
                            itemIndex < items.length - 1
                              ? () =>
                                  reorderItems(
                                    section,
                                    items,
                                    itemIndex,
                                    itemIndex + 1,
                                  )
                              : undefined
                          }
                          onMove={(sectionId) =>
                            mutate.mutate(async () => {
                              await moveBoardItem(item.id, sectionId);
                              await refresh();
                            })
                          }
                        />
                      ))}
                    </ul>
                  </SortableContext>
                </DndContext>
              ) : (
                <p className="px-3 py-4 text-sm text-muted-foreground">
                  This section is empty.
                </p>
              )}
            </div>
          </Card>
        );
      })}

      <Sheet
        open={panel !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen && !mutate.isPending && !itemSaving) open(null);
        }}
      >
        <SheetContent className={panel?.kind === "item" ? "w-full gap-0 overflow-y-auto sm:max-w-3xl" : "w-[min(100%,28rem)] gap-0 overflow-y-auto sm:max-w-md"}>
          {panel?.kind === "section" && (
            <>
              <SheetHeader>
                <SheetTitle>
                  {panel.section ? "Rename section" : "Add a section"}
                </SheetTitle>
                <SheetDescription>
                  Group places, notes, images and links.
                </SheetDescription>
              </SheetHeader>
              <SectionTitleForm
                key={panel.section?.id ?? "new"}
                pending={mutate.isPending}
                initialTitle={panel.section?.title}
                suggestedTitle={board.boardType === "ITINERARY" ? `Day ${orderedSections.length + 1}` : undefined}
                onSubmit={(title) =>
                  mutate.mutate(async () => {
                    if (panel.section) {
                      const section = await updateBoardSection(
                        panel.section.id,
                        title,
                      );
                      patch({
                        type: "section:updated",
                        section: { ...section, items: panel.section.items },
                      });
                    } else {
                      const position =
                        (orderedSections.at(-1)?.position ?? -1) + 1;
                      const section = await createBoardSection(board.id, {
                        title,
                        position,
                      });
                      patch({
                        type: "section:created",
                        section: { ...section, items: [] },
                      });
                    }
                  })
                }
              />
            </>
          )}
          {panel?.kind === "item" && (
            <>
              <SheetHeader>
                <SheetTitle>
                  {panel.item ? "Edit item" : "Add an item"}
                </SheetTitle>
                <SheetDescription>{panel.section.title}</SheetDescription>
              </SheetHeader>
              <BoardItemForm
                key={panel.item?.id ?? panel.section.id}
                boardId={board.id}
                sectionId={panel.section.id}
                item={panel.item}
                onSavingChange={setItemSaving}
                position={
                  Math.max(
                    -1,
                    ...panel.section.items.map((item) => item.position),
                  ) + 1
                }
                onSaved={(item) => {
                  patch({
                    type: panel.item ? "item:updated" : "item:created",
                    item,
                  });
                  void queryClient.invalidateQueries({
                    queryKey: queryKeys.myBoards,
                  });
                  open(null);
                }}
              />
            </>
          )}
          {removing && (
            <>
              <SheetHeader>
                <SheetTitle>
                  {panel.kind === "delete-item"
                    ? `Delete ${panel.item.title}?`
                    : `Delete ${panel.section.title}?`}
                </SheetTitle>
                <SheetDescription>
                  {panel.kind === "delete-item"
                    ? "This item will be removed from the board."
                    : "The section and every item inside it will be removed."}
                </SheetDescription>
              </SheetHeader>
              <div className="flex gap-3 px-5 pb-6">
                <Button
                  variant="outline"
                  disabled={mutate.isPending}
                  onClick={() => open(null)}
                >
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  disabled={mutate.isPending}
                  onClick={() =>
                    mutate.mutate(async () => {
                      if (panel.kind === "delete-item") {
                        await deleteBoardItem(panel.item.id);
                        patch({ type: "item:removed", itemId: panel.item.id });
                      } else {
                        await deleteBoardSection(panel.section.id);
                        patch({
                          type: "section:removed",
                          sectionId: panel.section.id,
                        });
                      }
                      void queryClient.invalidateQueries({
                        queryKey: queryKeys.myBoards,
                      });
                    })
                  }
                >
                  {mutate.isPending ? "Deleting…" : "Delete"}
                </Button>
              </div>
            </>
          )}
          {actionError && panel && (
            <p role="alert" className="px-5 pb-4 text-sm text-destructive">
              {actionError}
            </p>
          )}
        </SheetContent>
      </Sheet>
    </section>
  );
}
