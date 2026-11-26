"use client";

import { useMemo, useRef, useState, type ReactNode } from "react";
import Draggable, { type DraggableData } from "react-draggable";
import {
  GripVertical,
  Copy,
  FolderInput,
  Layers,
  Plus,
  Settings2,
  Trash2,
} from "lucide-react";
import type { DateRange } from "react-day-picker";
import TabsScrollSwitch, {
  type Tabs07Tab,
} from "@/components/shadcn-space/tabs/tabs-07";
import SortableGrid, {
  type SortableItem,
} from "@/components/shadcn-space/sortable/sortable-02";
import RangeCalendar from "@/components/shadcn-space/calendar/calendar-14";
import { AutoGrowTextarea } from "@/components/shadcn-space/textarea/textarea-05";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import {
  applyBoardChange,
  itemMetadata,
  type BoardDetail,
  type BoardItem,
  type BoardSection,
  type ChecklistEntry,
  type ItemMetadata,
} from "@/lib/board-types";
import {
  createItem,
  createSection,
  deleteItem,
  deleteSection,
  duplicateSection,
  moveItem,
  reorderBoardItems,
  updateBoard,
  updateItem,
  updateSection,
  batchMoveItems,
  copySectionToBoard,
  fetchMyBoards,
  saveItemToBoard,
  type MyBoard,
  type UpdateBoardPayload,
} from "@/lib/board-edit";
import { fetchBoard } from "@/lib/api";

const ITEM_TYPES: { id: BoardItem["type"]; label: string }[] = [
  { id: "PLACE", label: "Place" },
  { id: "RESTAURANT", label: "Restaurant" },
  { id: "HOTEL", label: "Hotel" },
  { id: "ACTIVITY", label: "Activity" },
  { id: "LINK", label: "Link" },
  { id: "NOTE", label: "Note" },
  { id: "IMAGE", label: "Image" },
  { id: "RESERVATION", label: "Booking" },
  { id: "EXPENSE", label: "Expense" },
  { id: "CHECKLIST", label: "Checklist" },
];

/** Money of an expense block — falls back to the raw amount + code. */
function formatMoney(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
}

/** Per-day and trip totals of the expense blocks (EDITOR_V2_PLAN.md Phase 4.1). */
function expenseTotal(items: BoardItem[]): {
  total: number;
  currency: string;
  count: number;
  mixed: boolean;
} | null {
  let total = 0;
  let count = 0;
  let currency: string | null = null;
  let mixed = false;
  for (const item of items) {
    const meta = itemMetadata(item, "EXPENSE");
    if (!meta || typeof meta.amount !== "number") continue;
    const code = (meta.currency || "USD").toUpperCase();
    if (currency === null) currency = code;
    else if (currency !== code) mixed = true;
    total += meta.amount;
    count += 1;
  }
  if (count === 0) return null;
  return { total, currency: currency ?? "USD", count, mixed };
}

interface BoardEditorProps {
  board: BoardDetail;
  onChange: (board: BoardDetail) => void;
  onExit: () => void;
}

/**
 * One section block wrapped in react-draggable. `nodeRef` is required in
 * React 19 (react-draggable can no longer use findDOMNode), and lets us read
 * the dragged node's rect in onStop to decide where to move it.
 */
function DraggableSection({
  sectionId,
  onDragStop,
  children,
}: {
  sectionId: string;
  onDragStop: (
    sectionId: string,
    node: HTMLElement,
    data: DraggableData,
  ) => void;
  children: ReactNode;
}) {
  const nodeRef = useRef<HTMLDivElement | null>(null);
  return (
    <Draggable
      axis="y"
      handle=".section-drag-handle"
      bounds="parent"
      nodeRef={nodeRef}
      onStop={(e, data) => {
        if (nodeRef.current) {
          onDragStop(sectionId, nodeRef.current, data);
        }
      }}
    >
      <div
        ref={nodeRef}
        data-section-block
        data-section-id={sectionId}
        className="rounded-xl border border-border bg-background p-4"
      >
        {children}
      </div>
    </Draggable>
  );
}

/** Keeps item/section operations simple: mutate, persist, apply locally. */
export function BoardEditor({ board, onChange, onExit }: BoardEditorProps) {
  const [sections, setSections] = useState<BoardSection[]>(board.sections);
  const sectionsRef = useRef<HTMLDivElement | null>(null);

  // Item editor sheet state.
  const [editingItem, setEditingItem] = useState<{
    sectionId: string;
    item: BoardItem | null;
  } | null>(null);
  const [itemTitle, setItemTitle] = useState("");
  const [itemDescription, setItemDescription] = useState("");
  const [itemUrl, setItemUrl] = useState("");
  const [itemType, setItemType] = useState<BoardItem["type"]>("NOTE");
  const [itemDate, setItemDate] = useState("");
  const [itemStartTime, setItemStartTime] = useState("");
  const [itemSaving, setItemSaving] = useState(false);
  /** Day an existing stop is moved to (EDITOR_V2_PLAN.md Phase 4.2). */
  const [moveTargetSection, setMoveTargetSection] = useState("");
  /** Typed-block fields (reservation / expense / checklist). */
  const [reservationProvider, setReservationProvider] = useState("");
  const [reservationConfirmation, setReservationConfirmation] = useState("");
  const [reservationFrom, setReservationFrom] = useState("");
  const [reservationTo, setReservationTo] = useState("");
  const [expenseAmount, setExpenseAmount] = useState("");
  const [expenseCurrency, setExpenseCurrency] = useState("USD");
  const [expenseCategory, setExpenseCategory] = useState("");
  const [checklistEntries, setChecklistEntries] = useState<ChecklistEntry[]>([]);
  const [checklistDraft, setChecklistDraft] = useState("");

  // Multi-select state (EDITOR_V2_PLAN.md Phase 5 — web batch move/copy).
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [batchTarget, setBatchTarget] = useState("");
  const [batchBusy, setBatchBusy] = useState(false);
  /** Boards the user can copy a stop into (loaded on demand). */
  const [myBoards, setMyBoards] = useState<MyBoard[] | null>(null);
  const [savingToBoard, setSavingToBoard] = useState(false);
  const [saveToBoardError, setSaveToBoardError] = useState<string | null>(null);
  const [saveToBoardDone, setSaveToBoardDone] = useState<string | null>(null);
  /** Day whose "copy to another board" picker is open. */
  const [copyDaySectionId, setCopyDaySectionId] = useState<string | null>(null);

  /** My boards except the one being edited — the copy destinations. */
  const otherBoards = useMemo(
    () => (myBoards ?? []).filter((row) => row.id !== board.id),
    [myBoards, board.id],
  );

  // Details form state.
  const [title, setTitle] = useState(board.title);
  const [description, setDescription] = useState(board.description ?? "");
  const [destination, setDestination] = useState(board.destination ?? "");
  const [dateRange, setDateRange] = useState<DateRange | null>(
    board.startDate || board.endDate
      ? {
          from: board.startDate ? new Date(board.startDate) : undefined,
          to: board.endDate ? new Date(board.endDate) : undefined,
        }
      : null,
  );
  const [boardType, setBoardType] = useState(board.boardType);
  const [visibility, setVisibility] = useState(board.visibility);
  const [detailsSaving, setDetailsSaving] = useState(false);
  const [detailsError, setDetailsError] = useState<string | null>(null);

  const openAddItem = (sectionId: string) => {
    setEditingItem({ sectionId, item: null });
    setItemTitle("");
    setItemDescription("");
    setItemUrl("");
    setItemType("NOTE");
    setItemDate("");
    setItemStartTime("");
    setMoveTargetSection(sectionId);
    setReservationProvider("");
    setReservationConfirmation("");
    setReservationFrom("");
    setReservationTo("");
    setExpenseAmount("");
    setExpenseCurrency("USD");
    setExpenseCategory("");
    setChecklistEntries([]);
    setChecklistDraft("");
  };

  const openEditItem = (sectionId: string, item: BoardItem) => {
    setEditingItem({ sectionId, item });
    setItemTitle(item.title);
    setItemDescription(item.description ?? "");
    setItemUrl(item.url ?? "");
    setItemType(item.type);
    setItemDate(item.date ? item.date.slice(0, 10) : "");
    setItemStartTime(item.startTime ?? "");
    setMoveTargetSection(item.sectionId);
    const reservation = itemMetadata(item, "RESERVATION");
    setReservationProvider(reservation?.provider ?? "");
    setReservationConfirmation(reservation?.confirmation ?? "");
    setReservationFrom(reservation?.from ?? "");
    setReservationTo(reservation?.to ?? "");
    const expense = itemMetadata(item, "EXPENSE");
    setExpenseAmount(
      typeof expense?.amount === "number" ? String(expense.amount) : "",
    );
    setExpenseCurrency(expense?.currency ?? "USD");
    setExpenseCategory(expense?.category ?? "");
    const checklist = itemMetadata(item, "CHECKLIST");
    setChecklistEntries(checklist?.items ?? []);
    setChecklistDraft("");
  };

  /** Builds the typed-block payload for the selected item type. */
  const buildMetadata = (
    type: BoardItem["type"],
  ): ItemMetadata | undefined => {
    if (type === "RESERVATION") {
      return {
        kind: "RESERVATION",
        provider: reservationProvider.trim() || null,
        confirmation: reservationConfirmation.trim() || null,
        from: reservationFrom.trim() || null,
        to: reservationTo.trim() || null,
      };
    }
    if (type === "EXPENSE") {
      const amount = expenseAmount.trim() === "" ? null : Number(expenseAmount);
      return {
        kind: "EXPENSE",
        amount:
          typeof amount === "number" && Number.isFinite(amount) ? amount : null,
        currency: expenseCurrency.trim().toUpperCase() || "USD",
        category: expenseCategory.trim() || null,
      };
    }
    if (type === "CHECKLIST") {
      return { kind: "CHECKLIST", items: checklistEntries };
    }
    return undefined;
  };

  const saveItem = async () => {
    if (!editingItem || !itemTitle.trim()) return;
    setItemSaving(true);
    try {
      const payload = {
        title: itemTitle.trim(),
        description: itemDescription.trim() || undefined,
        url: itemUrl.trim() || undefined,
        date: itemDate || undefined,
        startTime: itemStartTime || undefined,
        metadata: buildMetadata(itemType),
      };
      if (editingItem.item) {
        const updated = await updateItem(editingItem.item.id, payload);
        onChange(
          applyBoardChange(board, {
            type: "item:updated",
            boardId: board.id,
            actorId: "",
            at: new Date().toISOString(),
            item: updated,
            itemId: updated.id,
          }),
        );
        // A stop can also be moved to another day in the same save.
        if (moveTargetSection && moveTargetSection !== updated.sectionId) {
          const moved = await moveItem(updated.id, moveTargetSection);
          onChange(
            applyBoardChange(board, {
              type: "item:moved",
              boardId: board.id,
              actorId: "",
              at: new Date().toISOString(),
              item: moved,
              itemId: moved.id,
              toSectionId: moveTargetSection,
            }),
          );
        }
      } else {
        const created = await createItem(board.id, {
          type: itemType,
          sectionId: editingItem.sectionId,
          ...payload,
        });
        onChange(
          applyBoardChange(board, {
            type: "item:created",
            boardId: board.id,
            actorId: "",
            at: new Date().toISOString(),
            item: created,
          }),
        );
      }
      setEditingItem(null);
    } catch {
      // surface via the sheet? Keep simple: close only on success above.
    } finally {
      setItemSaving(false);
    }
  };

  const removeItem = async () => {
    if (!editingItem?.item) return;
    try {
      await deleteItem(editingItem.item.id);
      onChange(
        applyBoardChange(board, {
          type: "item:removed",
          boardId: board.id,
          actorId: "",
          at: new Date().toISOString(),
          itemId: editingItem.item.id,
        }),
      );
      setEditingItem(null);
    } catch {
      // ignore
    }
  };

  const reorderItems = async (sectionId: string, next: SortableItem[]) => {
    const orderedItemIds = next.map((i) => i.id);
    setSections((prev) =>
      prev.map((s) =>
        s.id === sectionId
          ? {
              ...s,
              items: orderedItemIds
                .map((id) => s.items.find((i) => i.id === id))
                .filter((i): i is BoardItem => Boolean(i)),
            }
          : s,
      ),
    );
    onChange(
      applyBoardChange(board, {
        type: "items:reordered",
        boardId: board.id,
        actorId: "",
        at: new Date().toISOString(),
        sectionId,
        orderedItemIds,
      }),
    );
    await reorderBoardItems(board.id, sectionId, orderedItemIds).catch(
      () => undefined,
    );
  };

  const addSection = async () => {
    try {
      const section = await createSection(
        board.id,
        `Day ${sections.length + 1}`,
      );
      const next = [...sections, section];
      setSections(next);
      onChange(
        applyBoardChange(board, {
          type: "section:created",
          boardId: board.id,
          actorId: "",
          at: new Date().toISOString(),
          section,
        }),
      );
    } catch {
      // ignore
    }
  };

  const renameSection = async (sectionId: string, newTitle: string) => {
    if (!newTitle.trim()) return;
    try {
      const updated = await updateSection(sectionId, { title: newTitle.trim() });
      setSections((prev) =>
        prev.map((s) => (s.id === sectionId ? updated : s)),
      );
      onChange(
        applyBoardChange(board, {
          type: "section:updated",
          boardId: board.id,
          actorId: "",
          at: new Date().toISOString(),
          section: updated,
          sectionId,
        }),
      );
    } catch {
      // ignore
    }
  };

  const removeSection = async (sectionId: string) => {
    try {
      await deleteSection(sectionId);
      setSections((prev) => prev.filter((s) => s.id !== sectionId));
      onChange(
        applyBoardChange(board, {
          type: "section:removed",
          boardId: board.id,
          actorId: "",
          at: new Date().toISOString(),
          sectionId,
        }),
      );
    } catch {
      // ignore
    }
  };

  /** Copies a day with all of its stops (inserted right after the source). */
  const copySection = async (sectionId: string) => {
    try {
      await duplicateSection(board.id, sectionId);
      const fresh = await fetchBoard(board.id);
      onChange(fresh);
      setSections(fresh.sections);
    } catch {
      // ignore — the copy simply does not happen
    }
  };

  const toggleSelected = (itemId: string) => {
    setSelectedIds((prev) =>
      prev.includes(itemId)
        ? prev.filter((id) => id !== itemId)
        : [...prev, itemId],
    );
  };

  /** Moves or copies the selected stops to another day — one request. */
  const applyBatch = async (mode: "move" | "copy") => {
    if (!batchTarget || selectedIds.length === 0) return;
    setBatchBusy(true);
    try {
      const payload = selectedIds.map((itemId) => ({
        itemId,
        sectionId: batchTarget,
      }));
      await batchMoveItems(
        board.id,
        mode === "move" ? { moves: payload } : { copies: payload },
      );
      const fresh = await fetchBoard(board.id);
      onChange(fresh);
      setSections(fresh.sections);
      setSelectedIds([]);
      setBatchTarget("");
    } catch {
      // keep the selection so the user can retry
    } finally {
      setBatchBusy(false);
    }
  };

  /** Deletes the selected stops (one after another, the API has no bulk delete). */
  const deleteSelected = async () => {
    if (selectedIds.length === 0) return;
    setBatchBusy(true);
    try {
      for (const itemId of selectedIds) {
        await deleteItem(itemId);
      }
      const fresh = await fetchBoard(board.id);
      onChange(fresh);
      setSections(fresh.sections);
      setSelectedIds([]);
    } catch {
      // ignore — the remaining stops stay selected
    } finally {
      setBatchBusy(false);
    }
  };

  /** Loads the boards a stop can be copied into (features.md §4). */
  const loadMyBoards = async () => {
    if (myBoards) return;
    try {
      setMyBoards(await fetchMyBoards());
    } catch {
      setMyBoards([]);
    }
  };

  /** Copies a stop into one of my boards — the original keeps it. */
  const copyStopToBoard = async (targetBoardId: string) => {
    if (!editingItem?.item) return;
    setSavingToBoard(true);
    setSaveToBoardError(null);
    setSaveToBoardDone(null);
    try {
      await saveItemToBoard(editingItem.item.id, targetBoardId);
      const target = myBoards?.find((row) => row.id === targetBoardId);
      setSaveToBoardDone(
        target ? `Saved into “${target.title}”.` : "Saved into your board.",
      );
    } catch {
      setSaveToBoardError("Could not save this stop into that board.");
    } finally {
      setSavingToBoard(false);
    }
  };

  /** Copies a whole day into another board (the source board keeps it). */
  const copyDayToBoard = async (sectionId: string, targetBoardId: string) => {
    setBatchBusy(true);
    setSaveToBoardError(null);
    try {
      await copySectionToBoard(board.id, sectionId, targetBoardId);
      const target = myBoards?.find((row) => row.id === targetBoardId);
      setSaveToBoardDone(
        target ? `Day copied to “${target.title}”.` : "Day copied.",
      );
    } catch {
      setSaveToBoardError("Could not copy this day into that board.");
    } finally {
      setBatchBusy(false);
    }
  };

  // react-draggable: swap the dragged section with whichever block its center
  // lands on, then persist the new positions.
  const handleSectionDragStop = (
    sectionId: string,
    node: HTMLElement,
    data: DraggableData,
  ) => {
    if (data.y === 0 && data.deltaY === 0) return;
    const container = sectionsRef.current;
    if (!container) return;
    const blocks = Array.from(
      container.querySelectorAll<HTMLElement>("[data-section-block]"),
    );
    const draggedRect = node.getBoundingClientRect();
    const draggedCenter = draggedRect.top + draggedRect.height / 2;
    const target = blocks.find((el) => {
      if (el.dataset.sectionId === sectionId) return false;
      const rect = el.getBoundingClientRect();
      return draggedCenter > rect.top && draggedCenter < rect.bottom;
    });
    if (!target) return;

    const fromIndex = sections.findIndex((s) => s.id === sectionId);
    const toIndex = sections.findIndex((s) => s.id === target.dataset.sectionId);
    if (fromIndex < 0 || toIndex < 0 || fromIndex === toIndex) return;

    const next = [...sections];
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    setSections(next);
    onChange({ ...board, sections: next });
    // Persist: assign sequential positions.
    void Promise.all(
      next.map((s, i) =>
        updateSection(s.id, { position: i }).catch(() => undefined),
      ),
    );
  };

  const saveDetails = async () => {
    setDetailsSaving(true);
    setDetailsError(null);
    try {
      const payload: UpdateBoardPayload = {
        title: title.trim(),
        description: description.trim() || undefined,
        destination: destination.trim() || undefined,
        boardType,
        visibility,
        startDate: dateRange?.from?.toISOString(),
        endDate: dateRange?.to?.toISOString(),
      };
      await updateBoard(board.id, payload);
      const fresh = await fetchBoard(board.id);
      onChange(fresh);
      setSections(fresh.sections);
    } catch {
      setDetailsError("Couldn't save — check your connection and permissions.");
    } finally {
      setDetailsSaving(false);
    }
  };

  const tabs: Tabs07Tab[] = [
    {
      id: "sections",
      label: "Sections",
      icon: Layers,
      stats: [],
      features: [],
      status: `${sections.length}`,
    },
    {
      id: "details",
      label: "Details",
      icon: Settings2,
      stats: [],
      features: [],
      status: "form",
    },
  ];

  return (
    <div className="mt-8">
      <div className="mb-4 flex items-center justify-between">
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Edit mode — drag items to reorder, drag sections by their handle.
        </p>
        <div className="flex items-center gap-2">
          <Button
            variant={selectedIds.length > 0 ? "default" : "outline"}
            size="sm"
            className="cursor-pointer"
            onClick={() => {
              if (selectedIds.length > 0) {
                setSelectedIds([]);
                setBatchTarget("");
                return;
              }
              // Select mode: every card shows a checkbox.
              setSelectedIds(
                sections.flatMap((section) => section.items.map((item) => item.id)),
              );
            }}
          >
            {selectedIds.length > 0 ? "Clear selection" : "Select stops"}
          </Button>
          <Button variant="outline" size="sm" className="cursor-pointer" onClick={onExit}>
            Done
          </Button>
        </div>
      </div>

      {/* Bulk actions for the selected stops (EDITOR_V2_PLAN.md Phase 5). */}
      {selectedIds.length > 0 ? (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-muted/40 px-3 py-2">
          <span className="text-sm font-medium">
            {selectedIds.length} selected
          </span>
          <select
            value={batchTarget}
            onChange={(e) => setBatchTarget(e.target.value)}
            className="h-9 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            <option value="">Move to day…</option>
            {sections.map((section) => (
              <option key={section.id} value={section.id}>
                {section.title}
              </option>
            ))}
          </select>
          <Button
            variant="outline"
            size="sm"
            className="cursor-pointer"
            disabled={!batchTarget || batchBusy}
            onClick={() => void applyBatch("move")}
          >
            Move
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="cursor-pointer"
            disabled={!batchTarget || batchBusy}
            onClick={() => void applyBatch("copy")}
          >
            Copy
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="cursor-pointer text-destructive"
            disabled={batchBusy}
            onClick={() => void deleteSelected()}
          >
            Delete
          </Button>
        </div>
      ) : null}

      {/* Copy a day into another board (EDITOR_V2_PLAN.md Phase 4.2). */}
      {copyDaySectionId ? (
        <div className="mb-4 rounded-xl border border-border bg-muted/40 p-3">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Copy day to…
            </p>
            <button
              type="button"
              className="cursor-pointer text-xs text-muted-foreground hover:text-foreground"
              onClick={() => setCopyDaySectionId(null)}
            >
              Cancel
            </button>
          </div>
          {myBoards === null ? (
            <p className="text-sm text-muted-foreground">Loading boards…</p>
          ) : otherBoards.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              You have no other boards yet.
            </p>
          ) : (
            <ul className="flex flex-col gap-1">
              {otherBoards.map((row) => (
                <li key={row.id}>
                  <button
                    type="button"
                    disabled={batchBusy}
                    className="w-full cursor-pointer rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted disabled:opacity-60"
                    onClick={() => {
                      setCopyDaySectionId(null);
                      void copyDayToBoard(copyDaySectionId, row.id);
                    }}
                  >
                    {row.title}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}

      <TabsScrollSwitch
        tabs={tabs}
        renderContent={(tab) =>
          tab.id === "sections" ? (
            <div className="flex flex-col gap-6">
              {/* Sections (react-draggable vertical reorder) */}              <div ref={sectionsRef} className="flex flex-col gap-4">
                {sections.map((section) => (
                  <DraggableSection
                    key={section.id}
                    sectionId={section.id}
                    onDragStop={handleSectionDragStop}
                  >
                      <div className="mb-3 flex items-center gap-2">
                        <span className="section-drag-handle cursor-grab text-muted-foreground active:cursor-grabbing">
                          <GripVertical className="size-4" />
                        </span>
                        <input
                          key={section.id}
                          defaultValue={section.title}
                          onBlur={(e) => {
                            if (e.target.value !== section.title) {
                              void renameSection(section.id, e.target.value);
                            }
                          }}
                          className="min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-2 py-1 text-sm font-semibold outline-none transition-colors hover:border-border focus:border-ring"
                        />
                        {(() => {
                          const totals = expenseTotal(section.items);
                          if (!totals) return null;
                          return (
                            <span className="rounded-full border border-border px-2 py-0.5 text-xs font-medium text-muted-foreground">
                              {totals.mixed
                                ? `${totals.count} expenses`
                                : formatMoney(totals.total, totals.currency)}
                            </span>
                          );
                        })()}
                        <Button
                          variant="outline"
                          size="icon-sm"
                          className="cursor-pointer"
                          aria-label="Duplicate section"
                          onClick={() => void copySection(section.id)}
                        >
                          <Copy className="size-4" />
                        </Button>
                        <Button
                          variant="outline"
                          size="icon-sm"
                          className="cursor-pointer"
                          aria-label="Copy day to another board"
                          onClick={() => {
                            setSaveToBoardError(null);
                            setSaveToBoardDone(null);
                            setCopyDaySectionId(section.id);
                            void loadMyBoards();
                          }}
                        >
                          <FolderInput className="size-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          className="cursor-pointer text-muted-foreground hover:text-destructive"
                          aria-label="Delete section"
                          onClick={() => void removeSection(section.id)}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="cursor-pointer"
                          onClick={() => openAddItem(section.id)}
                        >
                          <Plus /> Add
                        </Button>
                      </div>

                      {section.items.length === 0 ? (
                        <p className="rounded-lg border border-dashed border-border py-6 text-center text-xs text-muted-foreground">
                          No items — add one.
                        </p>
                      ) : (
                        <SortableGrid
                          items={section.items.map((item) => ({
                            id: item.id,
                            title: item.title,
                            description: item.description ?? undefined,
                            type: item.type.toLowerCase(),
                            meta: item.date ?? undefined,
                          }))}
                          onReorder={(next) => void reorderItems(section.id, next)}
                          columnsClassName="grid-cols-2 sm:grid-cols-3"
                          renderItem={(item) => {
                            const real = section.items.find(
                              (i) => i.id === item.id,
                            );
                            const checked = real ? selectedIds.includes(real.id) : false;
                            return (
                              <div
                                key={item.id}
                                className={
                                  checked
                                    ? "relative w-full rounded-2xl border-2 border-primary bg-card p-4 text-left shadow-lg"
                                    : "relative w-full rounded-2xl border border-border bg-card p-4 text-left shadow-lg transition-transform hover:scale-[1.02]"
                                }
                              >
                                <button
                                  type="button"
                                  onClick={() =>
                                    real &&
                                    (selectedIds.length > 0
                                      ? toggleSelected(real.id)
                                      : openEditItem(section.id, real))
                                  }
                                  className="block w-full cursor-pointer text-left"
                                >
                                  <p className="truncate text-sm font-semibold">
                                    {item.title}
                                  </p>
                                  {item.description && (
                                    <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                                      {item.description}
                                    </p>
                                  )}
                                </button>
                                <label className="absolute right-2 top-2 flex cursor-pointer items-center">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() =>
                                      real && toggleSelected(real.id)
                                    }
                                    aria-label={`Select ${item.title}`}
                                    className="size-4 accent-primary"
                                  />
                                </label>
                              </div>
                            );
                          }}
                        />
                      )}
                  </DraggableSection>
                ))}
              </div>

              <Button
                variant="outline"
                className="cursor-pointer"
                onClick={() => void addSection()}
              >
                <Plus /> Add section
              </Button>
            </div>
          ) : (
            <div className="flex flex-col gap-5">
              <div className="space-y-2">
                <Label htmlFor="edit-title">Title</Label>
                <Input
                  id="edit-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={120}
                />
              </div>

              <AutoGrowTextarea
                label="Description"
                value={description}
                onChange={setDescription}
              />

              <div className="space-y-2">
                <Label>Destination</Label>
                <Input
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  maxLength={200}
                />
              </div>

              <div className="space-y-2">
                <Label>Trip dates</Label>
                <RangeCalendar
                  value={dateRange ?? undefined}
                  onValueChange={(range) => setDateRange(range ?? null)}
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Board type</Label>
                  <div className="flex gap-2">
                    {(["ITINERARY", "FREEFORM"] as const).map((option) => (
                      <button
                        key={option}
                        type="button"
                        onClick={() => setBoardType(option)}
                        className={cn(
                          "flex-1 cursor-pointer rounded-lg border px-3 py-2 text-sm font-medium transition-colors",
                          boardType === option
                            ? "border-emerald-500 bg-emerald-500/5 text-emerald-600 dark:text-emerald-400"
                            : "border-border text-muted-foreground hover:bg-muted/60",
                        )}
                      >
                        {option === "ITINERARY" ? "Itinerary" : "Freeform"}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="space-y-2">
                  <Label>Visibility</Label>
                  <div className="flex gap-2">
                    {(["PUBLIC", "PRIVATE"] as const).map((option) => (
                      <button
                        key={option}
                        type="button"
                        onClick={() => setVisibility(option)}
                        className={cn(
                          "flex-1 cursor-pointer rounded-lg border px-3 py-2 text-sm font-medium transition-colors",
                          visibility === option
                            ? "border-emerald-500 bg-emerald-500/5 text-emerald-600 dark:text-emerald-400"
                            : "border-border text-muted-foreground hover:bg-muted/60",
                        )}
                      >
                        {option === "PUBLIC" ? "Public" : "Private"}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {detailsError && (
                <p className="text-sm text-destructive">{detailsError}</p>
              )}

              <div className="flex justify-end">
                <Button
                  className="cursor-pointer"
                  disabled={detailsSaving}
                  onClick={() => void saveDetails()}
                >
                  {detailsSaving ? "Saving…" : "Save details"}
                </Button>
              </div>
            </div>
          )
        }
      />

      {/* Item editor sheet */}
      <Sheet
        open={Boolean(editingItem)}
        onOpenChange={(open) => !open && setEditingItem(null)}
      >
        <SheetContent side="right" className="p-6">
          <SheetHeader>
            <SheetTitle>
              {editingItem?.item ? "Edit item" : "Add item"}
            </SheetTitle>
            <SheetDescription>
              {editingItem?.item
                ? "Update this item — changes broadcast live."
                : "Add a place, activity, link or note to this section."}
            </SheetDescription>
          </SheetHeader>

          {!editingItem?.item && (
            <div className="flex flex-wrap gap-2">
              {ITEM_TYPES.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setItemType(option.id)}
                  className={cn(
                    "cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                    itemType === option.id
                      ? "border-emerald-500 bg-emerald-500/5 text-emerald-600 dark:text-emerald-400"
                      : "border-border text-muted-foreground hover:bg-muted/60",
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>
          )}

          <div className="flex flex-col gap-4">
            <div className="space-y-2">
              <Label htmlFor="item-title">Title</Label>
              <Input
                id="item-title"
                value={itemTitle}
                onChange={(e) => setItemTitle(e.target.value)}
                maxLength={200}
              />
            </div>
            <AutoGrowTextarea
              label="Description"
              value={itemDescription}
              onChange={setItemDescription}
            />
            <div className="space-y-2">
              <Label htmlFor="item-url">URL</Label>
              <Input
                id="item-url"
                value={itemUrl}
                onChange={(e) => setItemUrl(e.target.value)}
                placeholder="https://…"
                maxLength={2000}
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="item-date">Date</Label>
                <Input
                  id="item-date"
                  type="date"
                  value={itemDate}
                  onChange={(e) => setItemDate(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="item-time">Time</Label>
                <Input
                  id="item-time"
                  type="time"
                  value={itemStartTime}
                  onChange={(e) => setItemStartTime(e.target.value)}
                />
              </div>
            </div>

            {/* Move an existing stop to another day (EDITOR_V2_PLAN.md Phase 4.2). */}
            {editingItem?.item && sections.length > 1 ? (
              <div className="space-y-2">
                <Label htmlFor="item-day">Day</Label>
                <select
                  id="item-day"
                  value={moveTargetSection}
                  onChange={(e) => setMoveTargetSection(e.target.value)}
                  className="h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                  {sections.map((section) => (
                    <option key={section.id} value={section.id}>
                      {section.title}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            {/* Typed blocks (EDITOR_V2_PLAN.md Phase 4.1). */}
            {itemType === "RESERVATION" ? (
              <div className="flex flex-col gap-3 rounded-xl border border-border p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Booking details
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <Label htmlFor="reservation-provider">Provider</Label>
                    <Input
                      id="reservation-provider"
                      value={reservationProvider}
                      onChange={(e) => setReservationProvider(e.target.value)}
                      placeholder="TP1234"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="reservation-confirmation">Confirmation</Label>
                    <Input
                      id="reservation-confirmation"
                      value={reservationConfirmation}
                      onChange={(e) =>
                        setReservationConfirmation(e.target.value)
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="reservation-from">From</Label>
                    <Input
                      id="reservation-from"
                      value={reservationFrom}
                      onChange={(e) => setReservationFrom(e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="reservation-to">To</Label>
                    <Input
                      id="reservation-to"
                      value={reservationTo}
                      onChange={(e) => setReservationTo(e.target.value)}
                    />
                  </div>
                </div>
              </div>
            ) : null}

            {itemType === "EXPENSE" ? (
              <div className="flex flex-col gap-3 rounded-xl border border-border p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Expense
                </p>
                <div className="grid grid-cols-3 gap-3">
                  <div className="space-y-2">
                    <Label htmlFor="expense-amount">Amount</Label>
                    <Input
                      id="expense-amount"
                      type="number"
                      min="0"
                      step="0.01"
                      value={expenseAmount}
                      onChange={(e) => setExpenseAmount(e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="expense-currency">Currency</Label>
                    <Input
                      id="expense-currency"
                      value={expenseCurrency}
                      maxLength={3}
                      onChange={(e) => setExpenseCurrency(e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="expense-category">Category</Label>
                    <Input
                      id="expense-category"
                      value={expenseCategory}
                      onChange={(e) => setExpenseCategory(e.target.value)}
                    />
                  </div>
                </div>
              </div>
            ) : null}

            {itemType === "CHECKLIST" ? (
              <div className="flex flex-col gap-3 rounded-xl border border-border p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Checklist
                </p>
                <ul className="flex flex-col gap-1">
                  {checklistEntries.map((entry) => (
                    <li
                      key={entry.id}
                      className="flex items-center gap-2 text-sm"
                    >
                      <input
                        type="checkbox"
                        checked={entry.done}
                        onChange={(e) =>
                          setChecklistEntries((prev) =>
                            prev.map((row) =>
                              row.id === entry.id
                                ? { ...row, done: e.target.checked }
                                : row,
                            ),
                          )
                        }
                      />
                      <span
                        className={
                          entry.done ? "line-through text-muted-foreground" : ""
                        }
                      >
                        {entry.text}
                      </span>
                      <button
                        type="button"
                        className="ml-auto cursor-pointer text-xs text-muted-foreground hover:text-destructive"
                        onClick={() =>
                          setChecklistEntries((prev) =>
                            prev.filter((row) => row.id !== entry.id),
                          )
                        }
                      >
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
                <div className="flex gap-2">
                  <Input
                    value={checklistDraft}
                    placeholder="Add an entry…"
                    onChange={(e) => setChecklistDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key !== "Enter") return;
                      e.preventDefault();
                      const text = checklistDraft.trim();
                      if (!text) return;
                      setChecklistEntries((prev) => [
                        ...prev,
                        {
                          id: `c${Date.now()}`,
                          text,
                          done: false,
                        },
                      ]);
                      setChecklistDraft("");
                    }}
                  />
                  <Button
                    variant="outline"
                    className="cursor-pointer"
                    onClick={() => {
                      const text = checklistDraft.trim();
                      if (!text) return;
                      setChecklistEntries((prev) => [
                        ...prev,
                        { id: `c${Date.now()}`, text, done: false },
                      ]);
                      setChecklistDraft("");
                    }}
                  >
                    Add
                  </Button>
                </div>
              </div>
            ) : null}

            {/* Save this stop into one of my boards (features.md §4). */}
            {editingItem?.item ? (
              <div className="flex flex-col gap-2 rounded-xl border border-border p-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Save into one of my boards
                  </p>
                  {myBoards === null ? (
                    <Button
                      variant="outline"
                      size="sm"
                      className="cursor-pointer"
                      onClick={() => void loadMyBoards()}
                    >
                      Choose board
                    </Button>
                  ) : null}
                </div>
                {myBoards !== null ? (
                  myBoards.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      You have no boards yet.
                    </p>
                  ) : (
                    <ul className="flex flex-col gap-1">
                      {myBoards.map((row) => (
                        <li key={row.id}>
                          <button
                            type="button"
                            disabled={savingToBoard}
                            className="w-full cursor-pointer rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted disabled:opacity-60"
                            onClick={() => void copyStopToBoard(row.id)}
                          >
                            {row.title}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )
                ) : null}
                {saveToBoardError ? (
                  <p className="text-xs text-destructive">{saveToBoardError}</p>
                ) : null}
                {saveToBoardDone ? (
                  <p className="text-xs text-emerald-600 dark:text-emerald-400">
                    {saveToBoardDone}
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>

          <SheetFooter className="mt-auto">
            {editingItem?.item && (
              <Button
                variant="destructive"
                className="cursor-pointer"
                onClick={() => void removeItem()}
              >
                <Trash2 /> Delete
              </Button>
            )}
            <Button
              className="cursor-pointer"
              disabled={itemSaving || !itemTitle.trim()}
              onClick={() => void saveItem()}
            >
              {itemSaving ? "Saving…" : editingItem?.item ? "Save" : "Add"}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  );
}