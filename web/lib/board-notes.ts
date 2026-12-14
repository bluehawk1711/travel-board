import { authFetch } from './api';
import type { BoardNote, BoardNoteVisibility } from './types';

const base = (boardId: string) => `/boards/${boardId}/notes`;

export const fetchBoardNotes = (boardId: string) =>
  authFetch<BoardNote[]>(base(boardId));

export const createBoardNote = (
  boardId: string,
  note: {
    title: string;
    content: string;
    visibility: BoardNoteVisibility;
    relatedItemId?: string | null;
    sectionId?: string | null;
  },
) => authFetch<BoardNote>(base(boardId), {
  method: 'POST',
  body: JSON.stringify(note),
});

export const updateBoardNote = (
  boardId: string,
  noteId: string,
  changes: Partial<Pick<BoardNote, 'title' | 'content' | 'relatedItemId' | 'sectionId'>>,
) => authFetch<BoardNote>(`${base(boardId)}/${noteId}`, {
  method: 'PATCH',
  body: JSON.stringify(changes),
});

export const deleteBoardNote = (boardId: string, noteId: string) =>
  authFetch<{ deleted: boolean }>(`${base(boardId)}/${noteId}`, {
    method: 'DELETE',
  });
