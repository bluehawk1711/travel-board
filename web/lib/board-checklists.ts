import { authFetch } from './api';

export interface BoardChecklistTask {
  id: string;
  groupId: string;
  title: string;
  description: string | null;
  assignedTo: string | null;
  dueAt: string | null;
  priority: 'LOW' | 'NORMAL' | 'HIGH';
  completed: boolean;
  completedAt: string | null;
  completedBy: string | null;
  position: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface BoardChecklistGroup {
  id: string;
  boardId: string;
  title: string;
  visibility: 'SHARED' | 'PRIVATE';
  position: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  tasks: BoardChecklistTask[];
}

export type ChecklistTaskPatch = Partial<Pick<
  BoardChecklistTask,
  'title' | 'description' | 'assignedTo' | 'dueAt' | 'priority' | 'completed'
>>;

const base = (boardId: string) => `/boards/${boardId}/checklists`;

export const fetchBoardChecklists = (boardId: string) =>
  authFetch<BoardChecklistGroup[]>(base(boardId));

export const createChecklistGroup = (
  boardId: string,
  title: string,
  visibility: 'SHARED' | 'PRIVATE',
) => authFetch<BoardChecklistGroup>(`${base(boardId)}/groups`, {
  method: 'POST', body: JSON.stringify({ title, visibility }),
});

export const updateChecklistGroup = (
  boardId: string,
  groupId: string,
  title: string,
) => authFetch<BoardChecklistGroup>(`${base(boardId)}/groups/${groupId}`, {
  method: 'PATCH', body: JSON.stringify({ title }),
});

export const deleteChecklistGroup = (boardId: string, groupId: string) =>
  authFetch<{ deleted: boolean }>(`${base(boardId)}/groups/${groupId}`, { method: 'DELETE' });

export const applyChecklistTemplate = (
  boardId: string,
  groupKeys?: string[],
) => authFetch<BoardChecklistGroup[]>(`${base(boardId)}/template`, {
  method: 'POST',
  body: JSON.stringify(groupKeys ? { groupKeys } : {}),
});

export const reorderChecklistGroups = (boardId: string, orderedGroupIds: string[]) =>
  authFetch<BoardChecklistGroup[]>(`${base(boardId)}/groups/reorder`, {
    method: 'PATCH', body: JSON.stringify({ orderedGroupIds }),
  });

export const createChecklistTask = (
  boardId: string,
  groupId: string,
  task: { title: string },
) => authFetch<BoardChecklistTask>(`${base(boardId)}/groups/${groupId}/tasks`, {
  method: 'POST', body: JSON.stringify(task),
});

export const updateChecklistTask = (
  boardId: string,
  taskId: string,
  patch: ChecklistTaskPatch,
) => authFetch<BoardChecklistTask>(`${base(boardId)}/tasks/${taskId}`, {
  method: 'PATCH', body: JSON.stringify(patch),
});

export const deleteChecklistTask = (boardId: string, taskId: string) =>
  authFetch<{ deleted: boolean }>(`${base(boardId)}/tasks/${taskId}`, { method: 'DELETE' });

export const reorderChecklistTasks = (
  boardId: string,
  groupId: string,
  orderedTaskIds: string[],
) => authFetch<BoardChecklistGroup[]>(`${base(boardId)}/groups/${groupId}/tasks/reorder`, {
  method: 'PATCH', body: JSON.stringify({ orderedTaskIds }),
});
