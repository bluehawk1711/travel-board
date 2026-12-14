/** Mirrors backend `BoardsService.findOne` response + gateway event shapes. */
import type { BoardMemberPermissions, BoardPlaceMetadata, JournalMetadata, TripCoverCredit, VisitDetails } from "@travel-board/shared";

export interface BoardOwner {
  id: string;
  name: string;
  avatarUrl: string | null;
}

export type BoardItemType =
  | 'PLACE'
  | 'IMAGE'
  | 'NOTE'
  | 'LINK'
  | 'RESTAURANT'
  | 'HOTEL'
  | 'ACTIVITY'
  | 'RESERVATION'
  | 'EXPENSE'
  | 'CHECKLIST';

/** Structured payload of a typed block (mirrors backend `ItemMetadata`). */
export interface ReservationMetadata {
  kind: 'RESERVATION';
  provider: string | null;
  confirmation: string | null;
  from: string | null;
  to: string | null;
}

export interface ExpenseMetadata {
  kind: 'EXPENSE';
  amount: number | null;
  currency: string;
  category: string | null;
}

export interface ChecklistEntry {
  id: string;
  text: string;
  done: boolean;
}

export interface ChecklistMetadata {
  kind: 'CHECKLIST';
  items: ChecklistEntry[];
}

export type ItemMetadata =
  | ReservationMetadata
  | ExpenseMetadata
  | ChecklistMetadata
  | JournalMetadata
  | BoardPlaceMetadata;

/** Item types that carry structured metadata instead of a place/link. */
export const BLOCK_TYPES: BoardItemType[] = [
  'RESERVATION',
  'EXPENSE',
  'CHECKLIST',
];

/** Narrow an item's opaque JSON payload to the block its type declares. */
export function itemMetadata<T extends ItemMetadata['kind']>(
  item: { metadata: unknown },
  kind: T,
): Extract<ItemMetadata, { kind: T }> | null {
  const meta = item.metadata;
  if (!meta || typeof meta !== 'object') return null;
  const candidate = meta as ItemMetadata;
  return candidate.kind === kind
    ? (candidate as Extract<ItemMetadata, { kind: T }>)
    : null;
}

export interface BoardItem {
  id: string;
  boardId: string;
  sectionId: string;
  type: BoardItemType;
  placeId: string | null;
  placeCategory?: string | null;
  title: string;
  description: string | null;
  imageUrl: string | null;
  url: string | null;
  position: number;
  date: string | null;
  /** Wall-clock time of a stop ("HH:MM"). */
  startTime: string | null;
  visit?: VisitDetails | null;
  /** Typed-block payload (reservation / expense / checklist). */
  metadata: ItemMetadata | null;
  lat: number | null;
  lng: number | null;
  /** Canvas geometry (world units). */
  canvasX: number | null;
  canvasY: number | null;
  canvasW: number | null;
  canvasH: number | null;
  rotation: number | null;
  zIndex: number | null;
  createdAt: string;
}

export interface BoardSection {
  id: string;
  boardId: string;
  title: string;
  position: number;
  isUnscheduled?: boolean;
  notes?: string | null;
  accommodation?: string | null;
  /** Day tint (hex). */
  color: string | null;
  /** Canvas frame geometry (world units). */
  canvasX: number | null;
  canvasY: number | null;
  canvasW: number | null;
  canvasH: number | null;
  createdAt: string;
  items: BoardItem[];
}

export interface BoardDetail {
  id: string;
  currency?: string;
  reminderDays?: number | null;
  coverCredit?: TripCoverCredit | null;
  ownerId: string;
  title: string;
  description: string | null;
  coverImageUrl: string | null;
  destination: string | null;
  boardType: 'ITINERARY' | 'FREEFORM';
  experienceType?: 'TRIP' | 'HANGOUT' | 'DATE' | 'HIKING' | 'NIGHT_OUT' | 'CUSTOM';
  activityPreferences?: string[];
  category: {
    id: string;
    name: string;
    slug: string;
    icon: string | null;
    color: string | null;
  } | null;
  visibility: 'PUBLIC' | 'PRIVATE';
  startDate: string | null;
  endDate: string | null;
  startTime?: string | null;
  endTime?: string | null;
  /** Set when the owner archived the trip (hidden from discovery/public). */
  archivedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  owner: BoardOwner;
  sections: BoardSection[];
  role: 'OWNER' | 'EDITOR' | 'VIEWER' | null;
  permissions?: BoardMemberPermissions | null;
  memberCount: number;
  itemCount: number;
  likeCount: number;
  saveCount: number;
  liked: boolean;
  saved: boolean;
}

export type BoardChangeType =
  | 'board:updated'
  | 'board:removed'
  | 'section:created'
  | 'section:updated'
  | 'section:removed'
  | 'sections:reordered'
  | 'item:created'
  | 'item:updated'
  | 'item:moved'
  | 'item:removed'
  | 'items:removed'
  | 'items:reordered'
  | 'items:moved'
  | 'itinerary:changed'
  | 'budget:changed'
  | 'checklist:changed'
  | 'announcement:changed'
  | 'note:changed'
  | 'canvas:nodes';

/** Server → client `board:change` payload (see backend BoardsGateway). */
export interface BoardChangeEvent {
  type: BoardChangeType;
  boardId: string;
  actorId: string;
  at: string;
  section?: BoardSection;
  sectionId?: string;
  item?: BoardItem;
  items?: Pick<BoardItem, "id" | "canvasX" | "canvasY" | "canvasW" | "canvasH" | "rotation" | "zIndex">[];
  itemId?: string;
  /** Destination section of `item:moved`. */
  toSectionId?: string;
  orderedItemIds?: string[];
  orderedSectionIds?: string[];
  /** Every stop a bulk `items:moved` operation touched. */
  itemIds?: string[];
}

export interface BoardPresenceEvent {
  boardId: string;
  activeUserIds: string[];
}

/**
 * Last-write-wins patching of the board detail for a `board:change` event
 * (the same event shape the REST write endpoints broadcast).
 */
export function applyBoardChange(
  board: BoardDetail,
  event: BoardChangeEvent,
): BoardDetail {
  if (event.boardId !== board.id) return board;
  switch (event.type) {
    case 'section:created': {
      if (!event.section || board.sections.some((section) => section.id === event.section?.id)) return board;
      return { ...board, sections: [...board.sections, event.section] };
    }
    case 'section:updated': {
      if (!event.section) return board;
      const updated = event.section;
      return {
        ...board,
        sections: board.sections.map((s) =>
          s.id === updated.id ? { ...s, ...updated, items: s.items } : s,
        ),
      };
    }
    case 'section:removed': {
      const section = board.sections.find((candidate) => candidate.id === event.sectionId);
      return {
        ...board,
        itemCount: Math.max(0, board.itemCount - (section?.items.length ?? 0)),
        sections: board.sections.filter((s) => s.id !== event.sectionId),
      };
    }
    case 'sections:reordered': {
      if (!event.orderedSectionIds) return board;
      const order = new Map(event.orderedSectionIds.map((id, index) => [id, index]));
      return {
        ...board,
        sections: board.sections
          .map((section) => ({ ...section, position: order.get(section.id) ?? section.position }))
          .sort((a, b) => a.position - b.position),
      };
    }
    case 'item:created': {
      if (!event.item) return board;
      const item = event.item;
      const section = board.sections.find((candidate) => candidate.id === item.sectionId);
      if (!section || section.items.some((candidate) => candidate.id === item.id)) return board;
      return {
        ...board,
        itemCount: board.itemCount + 1,
        sections: board.sections.map((s) =>
          s.id === item.sectionId ? { ...s, items: [...s.items, item] } : s,
        ),
      };
    }
    case 'item:updated': {
      if (!event.item) return board;
      const item = event.item;
      return {
        ...board,
        sections: board.sections.map((s) => ({
          ...s,
          items: s.items.map((i) => (i.id === item.id ? item : i)),
        })),
      };
    }
    case 'item:removed': {
      const exists = board.sections.some((section) => section.items.some((item) => item.id === event.itemId));
      return {
        ...board,
        itemCount: Math.max(0, board.itemCount - Number(exists)),
        sections: board.sections.map((s) => ({
          ...s,
          items: s.items.filter((i) => i.id !== event.itemId),
        })),
      };
    }
    case 'item:moved': {
      if (!event.item) return board;
      const item = event.item;
      return {
        ...board,
        sections: board.sections.map((s) => {
          if (s.id === item.sectionId) {
            return {
              ...s,
              items: [...s.items.filter((i) => i.id !== item.id), item].sort(
                (a, b) => a.position - b.position,
              ),
            };
          }
          return {
            ...s,
            items: s.items.filter((i) => i.id !== item.id),
          };
        }),
      };
    }
    case 'items:reordered': {
      if (!event.sectionId || !event.orderedItemIds) return board;
      const order = new Map(
        event.orderedItemIds.map((id, index) => [id, index]),
      );
      return {
        ...board,
        sections: board.sections.map((s) =>
          s.id !== event.sectionId
            ? s
            : {
                ...s,
                items: s.items
                  .map((item) => ({ ...item, position: order.get(item.id) ?? item.position }))
                  .sort((a, b) => a.position - b.position),
              },
        ),
      };
    }
    case 'canvas:nodes': {
      if (!event.items?.length) return board;
      const geometry = new Map(event.items.map((item) => [item.id, item]));
      return {
        ...board,
        sections: board.sections.map((section) => ({
          ...section,
          items: section.items.map((item) => {
            const moved = geometry.get(item.id);
            if (!moved) return item;
            return {
              ...item,
              canvasX: moved.canvasX,
              canvasY: moved.canvasY,
              canvasW: moved.canvasW,
              canvasH: moved.canvasH,
              rotation: moved.rotation,
              zIndex: moved.zIndex,
            };
          }),
        })),
      };
    }
    default:
      return board;
  }
}
