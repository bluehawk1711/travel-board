import { authFetch } from "./api";
import type { BoardDetail, BoardItem, BoardSection } from "./board-types";

/**
 * Board-level API client for the web app.
 *
 * Both clients use the same board mutation endpoints and role checks.
 */

/** Mirrors backend `BoardsService.findMine` rows (board + role/counts). */
export interface MyBoard {
  id: string;
  ownerId: string;
  title: string;
  description: string | null;
  coverImageUrl: string | null;
  destination: string | null;
  boardType: "ITINERARY" | "FREEFORM";
  category: {
    id: string;
    name: string;
    slug: string;
    icon: string | null;
    color: string | null;
  } | null;
  visibility: "PUBLIC" | "PRIVATE";
  startDate: string | null;
  endDate: string | null;
  archivedAt: string | null;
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
  categoryId?: string | null;
  visibility?: "PUBLIC" | "PRIVATE";
  startDate?: string;
  endDate?: string;
  coverImageUrl?: string;
  /** Only sent when editing: archive (true) or restore (false). */
  archived?: boolean;
}

export interface UpdateBoardPayload {
  title?: string;
  description?: string;
  destination?: string;
  boardType?: "ITINERARY" | "FREEFORM";
  categoryId?: string | null;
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

/** Updates metadata without modifying sections or item geometry. */
export function updateBoard(
  id: string,
  payload: UpdateBoardPayload,
): Promise<BoardDetail> {
  return authFetch(`/boards/${id}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

type ItemFields = Partial<Pick<BoardItem,
  "description" | "imageUrl" | "url" | "placeId" | "placeCategory" |
  "lat" | "lng" | "date" | "startTime" | "position" | "canvasX" | "canvasY"
>> & { title: string };

function write<T>(path: string, method: "POST" | "PATCH" | "DELETE", data?: object) {
  return authFetch<T>(path, { method, body: data ? JSON.stringify(data) : undefined });
}

export function createBoardSection(boardId: string, data: { title: string; position: number }) {
  return write<Omit<BoardSection, "items">>(`/boards/${boardId}/sections`, "POST", data);
}

export function updateBoardSection(sectionId: string, title: string) {
  return write<Omit<BoardSection, "items">>(`/boards/sections/${sectionId}`, "PATCH", { title });
}

export function deleteBoardSection(sectionId: string) {
  return write(`/boards/sections/${sectionId}`, "DELETE");
}

export function duplicateBoardSection(boardId: string, sectionId: string) {
  return write(`/boards/${boardId}/sections/${sectionId}/duplicate`, "POST");
}

/** Copies a whole day (with its stops) into another board the user can edit. */
export function copyBoardSectionToBoard(
  boardId: string,
  sectionId: string,
  targetBoardId: string,
  title?: string,
) {
  return write<Omit<BoardSection, "items"> & { itemCount: number }>(
    `/boards/${boardId}/sections/${sectionId}/copy-to-board`,
    "POST",
    { boardId: targetBoardId, ...(title ? { title } : {}) },
  );
}

export function reorderBoardSections(boardId: string, orderedSectionIds: string[]) {
  return write(`/boards/${boardId}/sections/reorder`, "PATCH", { orderedSectionIds });
}

export function createBoardItem(boardId: string, data: ItemFields & { type: BoardItem["type"]; sectionId: string }) {
  return write<BoardItem>(`/boards/${boardId}/items`, "POST", data);
}

export function updateBoardItem(itemId: string, data: ItemFields) {
  return write<BoardItem>(`/boards/items/${itemId}`, "PATCH", data);
}

export function deleteBoardItem(itemId: string) {
  return write(`/boards/items/${itemId}`, "DELETE");
}

export function moveBoardItem(itemId: string, sectionId: string) {
  return write<BoardItem>(`/boards/items/${itemId}/move`, "PATCH", { sectionId });
}

export function reorderBoardItems(boardId: string, sectionId: string, orderedItemIds: string[]) {
  return write(`/boards/${boardId}/items/reorder`, "PATCH", { sectionId, orderedItemIds });
}

export function moveCanvasCard(boardId: string, id: string, x: number, y: number) {
  return write<{ items: BoardItem[] }>(`/boards/${boardId}/canvas/nodes`, "PATCH", { nodes: [{ id, x, y }] });
}

export function saveBoardItem(itemId: string, boardId: string, sectionId: string) {
  return write<BoardItem>(`/boards/items/${itemId}/save-to-board`, "POST", { boardId, sectionId });
}
