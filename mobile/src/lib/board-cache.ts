import { comparePosition } from '@travel-board/shared';
import type {
  BoardChangeEvent,
  BoardDetail,
  BoardItem,
  BoardSection,
} from './board-types';

/**
 * Client-side replica of the board document.
 *
 * REST writes are optimistic (React Query cache patched here, one request in
 * flight) and socket `board:change` events are applied with the same reducers,
 * so a collaborator's edit and our own edit converge on identical ordering.
 * Ordering is always derived from `position` — never from arrival order
 * (EDITOR_V2_PLAN.md, defect B7).
 */

function sortItems(items: BoardItem[]): BoardItem[] {
  return [...items].sort(comparePosition);
}

function sortSections(sections: BoardSection[]): BoardSection[] {
  return [...sections].sort((a, b) => Number(Boolean(a.isUnscheduled)) - Number(Boolean(b.isUnscheduled)) || comparePosition(a, b));
}

/** Sort everything and recompute the derived item count used by the header. */
export function normalizeBoard(board: BoardDetail): BoardDetail {
  const sections = sortSections(
    board.sections.map((section) => ({
      ...section,
      items: sortItems(section.items),
    })),
  );
  return {
    ...board,
    sections,
    itemCount: sections.reduce((count, section) => count + section.items.length, 0),
  };
}

/** Remove an item from every section (used before re-inserting it). */
function withoutItem(
  sections: BoardSection[],
  itemId: string,
): BoardSection[] {
  return sections.map((section) =>
    section.items.some((item) => item.id === itemId)
      ? { ...section, items: section.items.filter((item) => item.id !== itemId) }
      : section,
  );
}

/** Renumber positions so ordered lists stay gapless after every edit. */
function renumber(items: BoardItem[]): BoardItem[] {
  return items.map((item, position) => ({ ...item, position }));
}

export function upsertItem(board: BoardDetail, item: BoardItem): BoardDetail {
  const sections = withoutItem(board.sections, item.id).map((section) => {
    if (section.id !== item.sectionId) return section;
    return { ...section, items: sortItems([...section.items, item]) };
  });
  return normalizeBoard({ ...board, sections });
}

/**
 * Insert a moved row at its new slot. The API renumbers the whole target
 * section inside one transaction but broadcasts only the moved row, so sorting
 * by the (now stale) neighbour positions would misplace it — splice instead.
 */
export function applyMovedItem(board: BoardDetail, item: BoardItem): BoardDetail {
  const sections = withoutItem(board.sections, item.id).map((section) => {
    if (section.id !== item.sectionId) return section;
    const items = [...section.items];
    const index = Math.max(0, Math.min(item.position, items.length));
    items.splice(index, 0, item);
    return { ...section, items: renumber(items) };
  });
  return normalizeBoard({ ...board, sections });
}

/** Set a node's canvas position (optimistic drag end, before the PATCH). */
export function setItemCanvas(
  board: BoardDetail,
  itemId: string,
  canvasX: number,
  canvasY: number,
): BoardDetail {
  return setItemGeometry(board, itemId, { canvasX, canvasY });
}

/**
 * Patch any canvas geometry field optimistically. Applied per node so a batch
 * commit from one gesture is a single pass over the sections.
 */
export function setItemGeometry(
  board: BoardDetail,
  itemId: string,
  patch: {
    canvasX?: number | null;
    canvasY?: number | null;
    canvasW?: number;
    canvasH?: number;
    rotation?: number;
    zIndex?: number;
  },
): BoardDetail {
  return {
    ...board,
    sections: board.sections.map((section) => ({
      ...section,
      items: section.items.map((item) =>
        item.id === itemId ? { ...item, ...patch } : item,
      ),
    })),
  };
}

/** Optimistic day-frame geometry (canvas frame drag). */
export function setSectionFrame(
  board: BoardDetail,
  sectionId: string,
  frame: { canvasX?: number; canvasY?: number; canvasW?: number; canvasH?: number },
): BoardDetail {
  return {
    ...board,
    sections: board.sections.map((section) =>
      section.id === sectionId ? { ...section, ...frame } : section,
    ),
  };
}

export function removeItem(board: BoardDetail, itemId: string): BoardDetail {
  return normalizeBoard({
    ...board,
    sections: board.sections.map((section) => ({
      ...section,
      items: section.items.filter((item) => item.id !== itemId),
    })),
  });
}

/** Reorder the items of one section from a drag result (all ids required). */
export function reorderSectionItems(
  board: BoardDetail,
  sectionId: string,
  orderedItemIds: string[],
): BoardDetail {
  const order = new Map(orderedItemIds.map((id, index) => [id, index]));
  return normalizeBoard({
    ...board,
    sections: board.sections.map((section) => {
      if (section.id !== sectionId) return section;
      const moved = [...section.items].sort(
        (a, b) => (order.get(a.id) ?? a.position) - (order.get(b.id) ?? b.position),
      );
      return { ...section, items: renumber(moved) };
    }),
  });
}

/**
 * Move an item into another section at `position` (cross-day drag). The source
 * section is renumbered too, mirroring `BoardsService.moveItem`.
 */
export function moveItemToSection(
  board: BoardDetail,
  itemId: string,
  toSectionId: string,
  position: number,
): BoardDetail {
  const item = board.sections.flatMap((s) => s.items).find((i) => i.id === itemId);
  if (!item) return board;
  const fromSectionId = item.sectionId;
  const moved: BoardItem = { ...item, sectionId: toSectionId };

  const sections = board.sections.map((section) => {
    if (section.id === fromSectionId && section.id !== toSectionId) {
      return {
        ...section,
        items: renumber(section.items.filter((i) => i.id !== itemId)),
      };
    }
    if (section.id === toSectionId) {
      const rest = section.items.filter((i) => i.id !== itemId);
      const index = Math.max(0, Math.min(position, rest.length));
      rest.splice(index, 0, moved);
      return { ...section, items: renumber(rest) };
    }
    return section;
  });

  return normalizeBoard({ ...board, sections });
}

export function addSection(board: BoardDetail, section: BoardSection): BoardDetail {
  return normalizeBoard({ ...board, sections: [...board.sections, section] });
}

export function updateSection(
  board: BoardDetail,
  section: BoardSection,
): BoardDetail {
  return normalizeBoard({
    ...board,
    sections: board.sections.map((s) => (s.id === section.id ? section : s)),
  });
}

export function removeSection(board: BoardDetail, sectionId: string): BoardDetail {
  return normalizeBoard({
    ...board,
    sections: board.sections.filter((s) => s.id !== sectionId),
  });
}

export function reorderSections(
  board: BoardDetail,
  orderedSectionIds: string[],
): BoardDetail {
  const order = new Map(orderedSectionIds.map((id, index) => [id, index]));
  return normalizeBoard({
    ...board,
    sections: board.sections.map((section) => ({
      ...section,
      position: order.get(section.id) ?? section.position,
    })),
  });
}

/**
 * Apply a `board:change` socket event. `item:moved` carries the full moved row
 * (with its new section and position), so the same upsert path handles it.
 */
export function applyBoardChange(
  board: BoardDetail,
  event: BoardChangeEvent,
): BoardDetail {
  switch (event.type) {
    case 'section:created':
      return event.section ? addSection(board, event.section) : board;
    case 'section:updated':
      return event.section ? updateSection(board, event.section) : board;
    case 'section:removed':
      return event.sectionId ? removeSection(board, event.sectionId) : board;
    case 'item:created':
    case 'item:updated':
      return event.item ? upsertItem(board, event.item) : board;
    case 'item:moved':
      return event.item ? applyMovedItem(board, event.item) : board;
    case 'item:removed':
      return event.itemId ? removeItem(board, event.itemId) : board;
    case 'items:reordered':
      return event.sectionId && event.orderedItemIds
        ? reorderSectionItems(board, event.sectionId, event.orderedItemIds)
        : board;
    case 'sections:reordered':
      return event.orderedSectionIds
        ? reorderSections(board, event.orderedSectionIds)
        : board;
    default:
      return board;
  }
}
