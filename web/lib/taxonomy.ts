import { API_URL, authFetch } from "./api";

/** Mirrors backend `BoardTaxonomyService` rows (`board_categories`). */
export interface BoardCategory {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  icon: string | null;
  color: string | null;
  displayOrder: number;
  active: boolean;
}

export interface BoardCategoryInput {
  name: string;
  slug: string;
  description?: string | null;
  icon?: string | null;
  color?: string | null;
  displayOrder?: number;
  active?: boolean;
}

/** Active terms — public, so board pickers can load it before sign-in. */
export async function fetchBoardCategories(): Promise<BoardCategory[]> {
  const response = await fetch(`${API_URL}/board-categories`, {
    cache: "no-store",
  });
  if (!response.ok) {
    throw new Error("Could not load trip themes");
  }
  return response.json() as Promise<BoardCategory[]>;
}

export function fetchAdminBoardCategories(): Promise<BoardCategory[]> {
  return authFetch<BoardCategory[]>("/admin/board-categories");
}

export function createBoardCategory(
  input: BoardCategoryInput,
): Promise<BoardCategory> {
  return authFetch<BoardCategory>("/admin/board-categories", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function updateBoardCategory(
  id: string,
  input: Partial<BoardCategoryInput>,
): Promise<BoardCategory> {
  return authFetch<BoardCategory>(`/admin/board-categories/${id}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function deleteBoardCategory(id: string): Promise<{ deleted: boolean }> {
  return authFetch<{ deleted: boolean }>(`/admin/board-categories/${id}`, {
    method: "DELETE",
  });
}
