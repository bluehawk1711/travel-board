export type BoardRole = 'OWNER' | 'EDITOR' | 'VIEWER';
export type InviteRole = Exclude<BoardRole, 'OWNER'>;

export interface BoardNotificationSettings {
  muted: boolean;
}

export interface BoardMemberPermissions {
  /** Effective permission to add or edit places, days and itinerary content. */
  editBoardContent: boolean;
  /** Explicit member override; null means inherit the role default. */
  editBoardContentOverride: boolean | null;
}

export const BOARD_ROLE_LABELS: Record<BoardRole, string> = {
  OWNER: 'Admin',
  EDITOR: 'Member',
  VIEWER: 'Viewer',
};

export const MAX_GROUP_MEMBERS = 50;
export const MAX_POLL_OPTIONS = 6;

export const BOARD_READ_ONLY = 'This board is complete. Duplicate it to continue planning.';

export function canEditBoard(board?: {
  role: BoardRole | null;
  completedAt?: string | null;
  permissions?: Partial<BoardMemberPermissions> | null;
} | null): boolean {
  if (!board || board.completedAt) return false;
  return board.permissions?.editBoardContent ?? (board.role === 'OWNER' || board.role === 'EDITOR');
}

export interface BoardInviteSelection {
  userIds?: string[];
  groupId?: string;
  role: InviteRole;
}

export interface CollaborationInvitation {
  id: string;
  kind: 'BOARD' | 'GROUP';
  title: string;
  inviterName: string;
  role: InviteRole | null;
  expiresAt: string;
}

export interface InvitationResponse {
  boardId: string | null;
  conversationId: string | null;
}

export interface PollDraft {
  question: string;
  options: string[];
  clientId: string;
}

export interface ChatPoll {
  options: { label: string; votes: number }[];
  myVote: number | null;
}

export function createCollaborationClient<Message>(request: <T>(path: string, init?: RequestInit) => Promise<T>) {
  const board = (id: string) => '/boards/' + encodeURIComponent(id);
  const chat = (id: string) => '/chat/conversations/' + encodeURIComponent(id);
  const write = <T>(path: string, method: 'POST' | 'PUT' | 'PATCH', data?: object) =>
    request<T>(path, { method, body: data ? JSON.stringify(data) : undefined });
  return {
    completeBoard: (id: string) => write<{ completedAt: string }>(board(id) + '/complete', 'POST'),
    inviteToBoard: (id: string, selection: BoardInviteSelection) =>
      write<{ invitedCount: number }>(board(id) + '/invitations/members', 'POST', selection),
    inviteByEmail: (id: string, email: string, role: InviteRole) =>
      write<{ sent: true; expiresAt: string }>(board(id) + '/invitations', 'POST', { email, role }),
    inviteToGroup: (id: string, userIds: string[]) =>
      write<{ invitedCount: number }>(chat(id) + '/invitations', 'POST', { userIds }),
    boardNotifications: (id: string) => request<BoardNotificationSettings>(board(id) + '/notification-settings'),
    updateBoardNotifications: (id: string, muted: boolean) =>
      write<BoardNotificationSettings>(board(id) + '/notification-settings', 'PATCH', { muted }),
    invitations: () => request<CollaborationInvitation[]>('/invitations'),
    respond: (id: string, accept: boolean) =>
      write<InvitationResponse>('/invitations/' + encodeURIComponent(id) + '/respond', 'POST', { accept }),
    createPoll: (id: string, draft: PollDraft) => write<Message>(chat(id) + '/polls', 'POST', draft),
    poll: (id: string, messageId: number) => request<ChatPoll>(chat(id) + '/polls/' + messageId),
    vote: (id: string, messageId: number, option: number) =>
      write<ChatPoll>(chat(id) + '/polls/' + messageId + '/vote', 'PUT', { option }),
  };
}
