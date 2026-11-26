import { authFetch } from "./api";
import type {
  BoardItem,
  BoardItemType,
  BoardSection,
  ItemMetadata,
} from "./board-types";

/** Mirrors backend `BoardsService.findMine` rows (board + role/counts). */
export interface MyBoard {
  id: string;
  ownerId: string;
  title: string;
  description: string | null;
  coverImageUrl: string | null;
  destination: string | null;
  boardType: "ITINERARY" | "FREEFORM";
  visibility: "PUBLIC" | "PRIVATE";
  startDate: string | null;
  endDate: string | null;
  createdAt: string;
  updatedAt: string;
  role: "OWNER" | "EDITOR" | "VIEWER" | null;
  memberCount: number;
  itemCount: number;
  likeCount: number;
}

export interface CreateBoardPayload {
  title: string;
  description?: string;
  destination?: string;
  boardType?: "ITINERARY" | "FREEFORM";
  visibility?: "PUBLIC" | "PRIVATE";
  startDate?: string;
  endDate?: string;
  coverImageUrl?: string;
}

export interface UpdateBoardPayload {
  title?: string;
  description?: string;
  destination?: string;
  boardType?: "ITINERARY" | "FREEFORM";
  visibility?: "PUBLIC" | "PRIVATE";
  startDate?: string | null;
  endDate?: string | null;
  coverImageUrl?: string;
}

export function fetchMyBoards(): Promise<MyBoard[]> {
  return authFetch("/boards/mine");
}

export function createBoard(
  payload: CreateBoardPayload,
): Promise<{ id: string; title: string }> {
  return authFetch("/boards", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateBoard(
  id: string,
  payload: UpdateBoardPayload,
): Promise<{ id: string }> {
  return authFetch(`/boards/${id}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function createSection(boardId: string, title: string): Promise<BoardSection> {
  return authFetch(`/boards/${boardId}/sections`, {
    method: "POST",
    body: JSON.stringify({ title }),
  });
}

export function updateSection(
  sectionId: string,
  payload: { title?: string; position?: number; color?: string },
): Promise<BoardSection> {
  return authFetch(`/boards/sections/${sectionId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

/** Duplicates a day with all of its stops (inserted right after the source). */
export function duplicateSection(
  boardId: string,
  sectionId: string,
): Promise<BoardSection & { itemCount: number }> {
  return authFetch(`/boards/${boardId}/sections/${sectionId}/duplicate`, {
    method: "POST",
  });
}

/** Copies a day with all of its stops into another board (source keeps it). */
export function copySectionToBoard(
  boardId: string,
  sectionId: string,
  targetBoardId: string,
  title?: string,
): Promise<BoardSection & { itemCount: number }> {
  return authFetch(`/boards/${boardId}/sections/${sectionId}/copy-to-board`, {
    method: "POST",
    body: JSON.stringify({ boardId: targetBoardId, title }),
  });
}

/** Body shared by the item create/update calls. */
export interface ItemWriteBody {
  type?: BoardItemType;
  sectionId?: string;
  title?: string;
  description?: string;
  url?: string;
  placeId?: string;
  date?: string;
  startTime?: string;
  metadata?: ItemMetadata;
  lat?: number;
  lng?: number;
}

export function createItem(
  boardId: string,
  payload: ItemWriteBody,
): Promise<BoardItem> {
  return authFetch(`/boards/${boardId}/items`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateItem(
  itemId: string,
  payload: Omit<ItemWriteBody, "type">,
): Promise<BoardItem> {
  return authFetch(`/boards/items/${itemId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

/** Moves a stop to another day (or another slot inside its own day). */
export function moveItem(
  itemId: string,
  sectionId: string,
  position?: number,
): Promise<BoardItem> {
  return authFetch(`/boards/items/${itemId}/move`, {
    method: "PATCH",
    body: JSON.stringify({ sectionId, position }),
  });
}

/** Bulk move/copy of stops — one request, one transaction, one broadcast. */
export function batchMoveItems(
  boardId: string,
  payload: {
    moves?: { itemId: string; sectionId: string; position?: number }[];
    copies?: { itemId: string; sectionId: string; position?: number }[];
  },
): Promise<{ moved: string[]; copied: string[] }> {
  return authFetch(`/boards/${boardId}/items/batch`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

/** Saves a stop from any board into one of my boards (the original keeps it). */
export function saveItemToBoard(
  itemId: string,
  boardId: string,
  sectionId?: string,
): Promise<BoardItem> {
  return authFetch(`/boards/items/${itemId}/save-to-board`, {
    method: "POST",
    body: JSON.stringify({ boardId, sectionId }),
  });
}

export function deleteSection(sectionId: string): Promise<{ success: boolean }> {
  return authFetch(`/boards/sections/${sectionId}`, { method: "DELETE" });
}

export function deleteItem(itemId: string): Promise<{ success: boolean }> {
  return authFetch(`/boards/items/${itemId}`, { method: "DELETE" });
}

export function reorderBoardItems(
  boardId: string,
  sectionId: string,
  orderedItemIds: string[],
): Promise<{ success: boolean }> {
  return authFetch(`/boards/${boardId}/items/reorder`, {
    method: "PATCH",
    body: JSON.stringify({ sectionId, orderedItemIds }),
  });
}