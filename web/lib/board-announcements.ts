import { authFetch } from './api';
import type { BoardAnnouncement } from './types';

const base = (boardId: string) => `/boards/${boardId}/announcements`;

export const fetchBoardAnnouncements = (boardId: string) =>
  authFetch<BoardAnnouncement[]>(base(boardId));

export const createBoardAnnouncement = (
  boardId: string,
  payload: { title: string; content: string; notifyMembers: boolean },
) => authFetch<BoardAnnouncement>(base(boardId), {
  method: 'POST', body: JSON.stringify(payload),
});

export const updateBoardAnnouncement = (
  boardId: string,
  announcementId: string,
  payload: { title?: string; content?: string; pinned?: boolean },
) => authFetch<BoardAnnouncement>(`${base(boardId)}/${announcementId}`, {
  method: 'PATCH', body: JSON.stringify(payload),
});

export const deleteBoardAnnouncement = (boardId: string, announcementId: string) =>
  authFetch<{ deleted: boolean }>(`${base(boardId)}/${announcementId}`, { method: 'DELETE' });

export const markBoardAnnouncementRead = (boardId: string, announcementId: string) =>
  authFetch<{ readAt: string | null }>(`${base(boardId)}/${announcementId}/read`, { method: 'POST' });
