import { authFetch } from "./api";

/**
 * Board-level API client for the web app.
 *
 * The web app is a read-only surface for boards: it browses, likes, saves,
 * copies, chats and manages members. Editing a board (days, stops, canvas
 * layout) happens in the mobile app, so the item/section write endpoints are
 * not exposed here on purpose.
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

/** Updates board-level fields (the web uses it for the cover image). */
export function updateBoard(
  id: string,
  payload: UpdateBoardPayload,
): Promise<{ id: string }> {
  return authFetch(`/boards/${id}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}
