/** Mirrors backend `BoardsService.findOne` response + gateway event shapes. */
import type { BoardMemberPermissions, BoardPlaceMetadata, JournalMetadata, TripCoverCredit, VisitDetails } from '@travel-board/shared';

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

/** Typed-block payloads (mirrors `backend/src/boards/item-metadata.ts`). */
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

export function isBlockType(type: BoardItemType): boolean {
  return BLOCK_TYPES.includes(type);
}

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
  /** Coordinates copied from the Places result — used by the map view. */
  lat: number | null;
  lng: number | null;
  date: string | null;
  /** Trip-local 'HH:MM' start time shown on the timeline. */
  startTime: string | null;
  visit?: VisitDetails | null;
  /** Structured payload for RESERVATION / EXPENSE / CHECKLIST blocks. */
  metadata: ItemMetadata | null;
  /** Canvas (FREEFORM) world position — null until the stop is placed. */
  canvasX: number | null;
  canvasY: number | null;
  /** Node footprint on the canvas — null = the default card size. */
  canvasW: number | null;
  canvasH: number | null;
  /** Clockwise rotation in degrees. */
  rotation: number;
  /** Paint order on the canvas — higher is on top. */
  zIndex: number;
  createdAt: string;
}

/** Body for `POST /boards/:id/items` (backend `CreateItemDto`). */
export interface ItemWritePayload {
  type: BoardItemType;
  title: string;
  description?: string;
  imageUrl?: string | null;
  url?: string;
  placeId?: string;
  placeCategory?: string;
  date?: string;
  startTime?: string | null;
  visit?: VisitDetails | null;
  position?: number;
  lat?: number;
  lng?: number;
  canvasX?: number;
  canvasY?: number;
  canvasW?: number;
  canvasH?: number;
  rotation?: number;
  zIndex?: number;
  metadata?: ItemMetadata;
}

/** One node in a `PATCH /boards/:id/canvas/nodes` batch. */
export interface CanvasNodePatch {
  id: string;
  x?: number | null;
  y?: number | null;
  expectedX?: number | null;
  expectedY?: number | null;
  w?: number;
  h?: number;
  rotation?: number;
  zIndex?: number;
}

/** Day-frame geometry (`PATCH /boards/:id/sections/:sectionId/frame`). */
export interface BoardSectionFrame {
  canvasX?: number;
  canvasY?: number;
  canvasW?: number;
  canvasH?: number;
}

/** Body for `PATCH /boards/items/:itemId` — the type is immutable. */
export type ItemPatchPayload = Omit<Partial<ItemWritePayload>, 'type'>;

export interface BoardSection {
  id: string;
  boardId: string;
  title: string;
  position: number;
  isUnscheduled?: boolean;
  notes?: string | null;
  accommodation?: string | null;
  /** Optional `#RRGGBB` day tint. */
  color: string | null;
  /** Day frame on the canvas — null until the frame is placed. */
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
  /** Set when the owner archived the trip. */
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
  | 'item:created'
  | 'item:updated'
  | 'item:moved'
  | 'items:moved'
  | 'itinerary:changed'
  | 'budget:changed'
  | 'checklist:changed'
  | 'announcement:changed'
  | 'note:changed'
  | 'item:removed'
  | 'items:removed'
  | 'items:reordered'
  | 'sections:reordered'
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
  /** Every row a `canvas:nodes` batch touched. */
  items?: Pick<BoardItem, 'id' | 'canvasX' | 'canvasY' | 'canvasW' | 'canvasH' | 'rotation' | 'zIndex'>[];
  /** Destination section for `item:moved`. */
  toSectionId?: string;
  itemId?: string;
  /** Every stop a bulk `items:moved` operation touched. */
  itemIds?: string[];
  orderedItemIds?: string[];
  orderedSectionIds?: string[];
}

export interface BoardPresenceEvent {
  boardId: string;
  activeUserIds: string[];
}

/**
 * A collaborator's pointer on the canvas (EDITOR_V2_PLAN.md Phase 3.4).
 * Ephemeral — never persisted, dropped by the client after a short timeout.
 */
export interface BoardCursor {
  userId: string;
  /** Display name of the collaborator (when known). */
  name?: string | null;
  x: number;
  y: number;
  nodeId?: string | null;
  at: number;
}

/**
 * Last-write-wins patching of the board detail for a `board:change` event
 * (the same event shape the REST write endpoints broadcast).
 */
export function applyBoardChange(
  board: BoardDetail,
  event: BoardChangeEvent,
): BoardDetail {
  switch (event.type) {
    case 'section:created': {
      if (!event.section) return board;
      return { ...board, sections: [...board.sections, event.section] };
    }
    case 'section:updated': {
      if (!event.section) return board;
      const updated = event.section;
      return {
        ...board,
        sections: board.sections.map((s) =>
          s.id === updated.id ? updated : s,
        ),
      };
    }
    case 'section:removed': {
      return {
        ...board,
        sections: board.sections.filter((s) => s.id !== event.sectionId),
      };
    }
    case 'item:created': {
      if (!event.item) return board;
      const item = event.item;
      // Sorted, never appended: a stop created at position 0 must not render
      // last just because it arrived over the socket (EDITOR_V2_PLAN.md B7).
      return {
        ...board,
        sections: board.sections.map((s) =>
          s.id === item.sectionId
            ? {
                ...s,
                items: [...s.items, item].sort((a, b) => a.position - b.position),
              }
            : s,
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
          items: s.items
            .map((i) => (i.id === item.id ? item : i))
            .sort((a, b) => a.position - b.position),
        })),
      };
    }
    case 'canvas:nodes': {
      if (!event.items?.length) return board;
      const byId = new Map(event.items.map((item) => [item.id, item]));
      return {
        ...board,
        sections: board.sections.map((s) => ({
          ...s,
          items: s.items.map((i) => {
            const geometry = byId.get(i.id);
            return geometry ? { ...i, ...geometry } : i;
          }),
        })),
      };
    }
    case 'item:moved': {
      if (!event.item) return board;
      const item = event.item;
      const target = item.sectionId;
      const rest = board.sections.map((s) => ({
        ...s,
        items: s.items.filter((i) => i.id !== item.id),
      }));
      return {
        ...board,
        sections: rest.map((s) =>
          s.id !== target
            ? s
            : {
                ...s,
                items: [...s.items, item].sort(
                  (a, b) => a.position - b.position,
                ),
              },
        ),
      };
    }
    case 'item:removed': {
      return {
        ...board,
        sections: board.sections.map((s) => ({
          ...s,
          items: s.items.filter((i) => i.id !== event.itemId),
        })),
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
                items: [...s.items].sort(
                  (a, b) =>
                    (order.get(a.id) ?? a.position) -
                    (order.get(b.id) ?? b.position),
                ),
              },
        ),
      };
    }
    case 'sections:reordered': {
      if (!event.orderedSectionIds) return board;
      const order = new Map(
        event.orderedSectionIds.map((id, index) => [id, index]),
      );
      return {
        ...board,
        sections: [...board.sections].sort(
          (a, b) =>
            (order.get(a.id) ?? a.position) -
            (order.get(b.id) ?? b.position),
        ),
      };
    }
    default:
      return board;
  }
}
