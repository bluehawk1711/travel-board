import { getAccessToken, refreshAccessToken } from './auth';
import type { BoardDetail } from './board-types';
import type {
  ChatMessage,
  ConversationDetail,
  ConversationSummary,
  MessagePage,
} from './chat-types';
import type {
  AuthUser,
  ExploreResult,
  FeedSort,
  FollowListResult,
  FollowRequestUser,
  NotificationListResult,
  PublicProfile,
  SearchUser,
  UserBoardsResult,
} from './types';
import { createCollaborationClient, type BoardMemberPermissions, type BoardRole, type NotificationPreferences, type ReportReason, type UserSettings } from '@travel-board/shared';

export const collaborationApi = createCollaborationClient<ChatMessage>(authFetch);

/**
 * NestJS API base URL. Set `NEXT_PUBLIC_API_URL` in `web/.env.local`
 * (see `.env.example`); defaults to the local backend.
 */
export const API_URL =
  process.env.NEXT_PUBLIC_API_URL ??
  (process.env.NODE_ENV === 'production'
    ? 'https://outscout-api-server.onrender.com'
    : 'http://localhost:4000');

/** Page size passed to `GET /explore` (API clamps to 50). */
export const FEED_PAGE_SIZE = 20;

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function parseResponse<T>(response: Response): Promise<T> {
  if (response.ok) {
    if (response.status === 204) return undefined as T;
    return response.json() as Promise<T>;
  }
  let message = `Request failed (${response.status})`;
  try {
    const body = (await response.json()) as { message?: string | string[] };
    if (Array.isArray(body.message)) {
      message = body.message.join(', ');
    } else if (typeof body.message === 'string') {
      message = body.message;
    }
  } catch {
    // non-JSON error body — keep the generic message
  }
  throw new ApiError(message, response.status);
}

export async function fetchExploreFeed(
  sort: FeedSort,
  limit: number,
  offset: number,
  q?: string,
): Promise<ExploreResult> {
  const url = new URL('/explore', API_URL);
  url.searchParams.set('sort', sort);
  url.searchParams.set('limit', String(limit));
  url.searchParams.set('offset', String(offset));
  if (q) {
    url.searchParams.set('q', q);
  }

  const response = await fetch(url, { cache: 'no-store' });
  return parseResponse<ExploreResult>(response);
}

/** Boards from the users I follow (auth-only). */
export function fetchFollowingFeed(
  limit: number,
  offset: number,
): Promise<ExploreResult> {
  const url = new URL('/explore/following', API_URL);
  url.searchParams.set('limit', String(limit));
  url.searchParams.set('offset', String(offset));
  return authFetch(url.pathname + url.search);
}

/**
 * Board detail. Works in three contexts:
 * - RSC pages pass `cookieHeader` (from `next/headers` cookies) so the API can
 *   authorize private boards via its httpOnly `tb_access_token` fallback;
 * - client code attaches the in-memory Bearer token (authFetch);
 * - anonymous client reads just get the public payload or a 404.
 * The API itself caches public board reads for 60s.
 */
export async function fetchBoardOverview(id: string, cookieHeader?: string): Promise<import('@travel-board/shared').BoardOverview> {
  if (typeof window !== 'undefined') return authFetch(`/boards/${encodeURIComponent(id)}/overview`);
  return parseResponse(await fetch(new URL(`/boards/${encodeURIComponent(id)}/overview`, API_URL), {
    cache: 'no-store',
    headers: cookieHeader ? { Cookie: cookieHeader } : undefined,
  }));
}

export async function fetchBoard(
  id: string,
  cookieHeader?: string,
): Promise<BoardDetail> {
  if (typeof window !== 'undefined') {
    return authFetch<BoardDetail>(`/boards/${id}`);
  }
  const response = await fetch(new URL(`/boards/${id}`, API_URL), {
    cache: 'no-store',
    headers: cookieHeader ? { Cookie: cookieHeader } : undefined,
  });
  return parseResponse<BoardDetail>(response);
}

/**
 * Authenticated fetch for client-only calls (like/save/chat/edit). Reads the
 * JWT from memory; anonymous users get a 401 ApiError which callers
 * handle. Automatically retries once on 401 after refreshing the token.
 */
export async function authFetch<T>(path: string, init?: RequestInit): Promise<T> {
  return parseResponse<T>(await authenticatedResponse(path, init));
}

async function authenticatedResponse(
  path: string,
  init?: RequestInit,
): Promise<Response> {
  const token = getAccessToken();
  const headers = new Headers(init?.headers);
  if (!headers.has('Accept')) headers.set('Accept', 'application/json');
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (init?.body && typeof init.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  const response = await fetch(new URL(path, API_URL), {
    ...init,
    headers,
    credentials: 'include', // send httpOnly cookies for refresh endpoint
  });

  // If 401 and we have a token, try refreshing and retry once.
  if (response.status === 401 && getAccessToken()) {
    const newToken = await refreshAccessToken();
    if (newToken) {
      headers.set('Authorization', `Bearer ${newToken}`);
      return fetch(new URL(path, API_URL), {
        ...init,
        headers,
        credentials: 'include',
      });
    }
  }

  return response;
}

// ── Likes & saves ─────────────────────────────────────────────

export function toggleBoardLike(
  id: string,
): Promise<{ liked: boolean; likeCount: number }> {
  return authFetch(`/boards/${id}/like`, { method: 'POST' });
}

export function toggleBoardSave(
  id: string,
): Promise<{ saved: boolean; saveCount: number }> {
  return authFetch(`/boards/${id}/save`, { method: 'POST' });
}

// ── Board chat (backend/src/chat) ─────────────────────────────

/** Get-or-create the per-board collaboration room (board members only). */
export function getBoardConversation(
  boardId: string,
): Promise<ConversationDetail> {
  return authFetch(`/chat/boards/${boardId}`);
}

export function listMessages(
  conversationId: string,
  cursor?: number,
): Promise<MessagePage> {
  const url = new URL(
    `/chat/conversations/${conversationId}/messages`,
    API_URL,
  );
  if (cursor) {
    url.searchParams.set('cursor', String(cursor));
  }
  return authFetch(url.pathname + url.search);
}

export function sendChatMessage(
  conversationId: string,
  body: string,
  clientId?: string,
): Promise<ChatMessage> {
  return authFetch(`/chat/conversations/${conversationId}/messages`, {
    method: 'POST',
    body: JSON.stringify({ body, clientId }),
  });
}

export async function fetchChatImage(conversationId: string, messageId: number, signal: AbortSignal) {
  const response = await authenticatedResponse(`/chat/conversations/${conversationId}/messages/${messageId}/image`, {
    headers: { Accept: 'image/*' }, signal, cache: 'no-store',
  });
  if (!response.ok) await parseResponse(response);
  return response.blob();
}

export function markChatRead(conversationId: string, lastMessageId: number) {
  return authFetch<{ readThrough: number }>(`/chat/conversations/${conversationId}/read`, {
    method: 'POST',
    body: JSON.stringify({ lastMessageId }),
  });
}

/** Current user (for aligning chat bubbles as mine/theirs). */
export function fetchMe(): Promise<{ user: AuthUser }> {
  return authFetch('/auth/me');
}

export function deleteMyAccount(email: string, password?: string) {
  return authFetch<{ deleted: boolean }>('/users/me/delete-account', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
}

// ── Users & profiles (backend/src/users, /follows) ──────────

/**
 * Public profile. The API returns the profile object flat (`/users/:id` →
 * `{id, name, ...}`), unlike `/auth/me` which wraps in `{user}` — verified by
 * the E2E suite's `Reads a public profile` check.
 */
export function fetchProfile(id: string): Promise<PublicProfile> {
  return authFetch(`/users/${id}`);
}

export function fetchUserBoards(
  id: string,
  limit: number,
  offset: number,
): Promise<UserBoardsResult> {
  const url = new URL(`/users/${id}/boards`, API_URL);
  url.searchParams.set('limit', String(limit));
  url.searchParams.set('offset', String(offset));
  return authFetch(url.pathname + url.search);
}

export function updateMyProfile(payload: {
  name?: string;
  bio?: string;
  avatarUrl?: string;
  bannerUrl?: string;
  privateProfile?: boolean;
}): Promise<{ user: AuthUser }> {
  return authFetch('/users/me', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

// ── User settings (backend/src/users, `user_settings` table) ──

export function fetchMySettings(): Promise<UserSettings> {
  return authFetch('/users/me/settings');
}

export function updateMySettings(
  payload: Partial<Omit<UserSettings, 'notificationPreferences'>> & {
    notificationPreferences?: Partial<NotificationPreferences>;
  },
): Promise<UserSettings> {
  return authFetch('/users/me/settings', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function toggleFollowUser(
  userId: string,
  following: boolean,
): Promise<{ following: boolean; requested: boolean; followerCount: number }> {
  return authFetch(`/users/${userId}/follow`, {
    method: following ? 'DELETE' : 'POST',
  });
}

export function fetchMyFollowRequests(): Promise<FollowListResult<FollowRequestUser>> {
  return authFetch('/users/me/follow-requests');
}

export function respondToFollowRequest(
  requesterId: string,
  accept: boolean,
): Promise<{ accepted?: boolean; rejected?: boolean; followerCount?: number }> {
  return authFetch(
    `/users/me/follow-requests/${requesterId}${accept ? '/accept' : ''}`,
    { method: accept ? 'POST' : 'DELETE' },
  );
}

export function fetchUserFollowers(
  userId: string,
): Promise<FollowListResult<SearchUser>> {
  return authFetch(`/users/${userId}/followers`);
}

export function fetchUserFollowing(
  userId: string,
): Promise<FollowListResult<SearchUser>> {
  return authFetch(`/users/${userId}/following`);
}

export function removeFollower(userId: string): Promise<{ removed: boolean; followerCount: number }> {
  return authFetch(`/users/me/followers/${userId}`, { method: "DELETE" });
}

export function blockUser(userId: string): Promise<{ blocked: boolean }> {
  return authFetch(`/users/me/blocks/${userId}`, { method: "POST" });
}

export function unblockUser(userId: string): Promise<{ blocked: boolean }> {
  return authFetch(`/users/me/blocks/${userId}`, { method: "DELETE" });
}

export function reportUser(userId: string, reason: ReportReason, details: string): Promise<{ message: string }> {
  return authFetch(`/users/${userId}/reports`, {
    method: "POST",
    body: JSON.stringify({ reason, details }),
  });
}

// ── Uploads (backend/src/uploads) ──────────────────────────

/** Upload an image (≤5MB, jpeg/png/webp/gif) → public `/uploads/...` URL. */
export function uploadImage(file: File): Promise<{ url: string }> {
  const form = new FormData();
  form.append('file', file);
  return authFetch<{ url: string }>('/uploads/image', { method: 'POST', body: form }).then(
    (data) => ({
      // The API returns root-relative URLs — make them absolute so covers,
      // avatars and item photos resolve from the web origin too.
      url: data.url.startsWith('/') ? `${API_URL}${data.url}` : data.url,
    }),
  );
}

export function isLocalUpload(url: string): boolean {
  return /^http:\/\/(?:localhost|127\.0\.0\.1):\d+\/uploads\/[a-f0-9-]+\.(?:jpg|jpeg|png|webp|gif)$/i.test(url);
}

// ── Chat: conversations & users (backend/src/chat, /users) ─

export function fetchConversations(): Promise<ConversationSummary[]> {
  return authFetch('/chat/conversations');
}

export function fetchConversation(
  conversationId: string,
): Promise<ConversationDetail> {
  return authFetch(`/chat/conversations/${conversationId}`);
}

export function searchUsers(q: string): Promise<{ users: SearchUser[] }> {
  const url = new URL('/users/search', API_URL);
  url.searchParams.set('q', q);
  return authFetch(url.pathname + url.search);
}

export function createDirectConversation(
  userId: string,
): Promise<ConversationDetail> {
  return authFetch('/chat/conversations', {
    method: 'POST',
    body: JSON.stringify({ type: 'DIRECT', userId }),
  });
}

export function createGroupConversation(
  name: string | null,
  memberIds: string[],
): Promise<ConversationDetail> {
  return authFetch('/chat/conversations', {
    method: 'POST',
    body: JSON.stringify({ type: 'GROUP', name, memberIds }),
  });
}

// ── Board members ──────────────────────────────────────

export interface BoardMember {
  userId: string;
  role: 'OWNER' | 'EDITOR' | 'VIEWER';
  permissions: BoardMemberPermissions;
  user: { id: string; name: string; email: string; avatarUrl: string | null };
}

export function fetchBoardMembers(boardId: string): Promise<BoardMember[]> {
  return authFetch(`/boards/${boardId}/members`);
}

export function addBoardMember(
  boardId: string,
  email: string,
  role: 'EDITOR' | 'VIEWER' = 'VIEWER',
): Promise<{ member: BoardMember }> {
  return authFetch(`/boards/${boardId}/members`, {
    method: 'POST',
    body: JSON.stringify({ email, role }),
  });
}

export function sendBoardInvitation(boardId: string, email: string, role: "EDITOR" | "VIEWER") {
  return authFetch<{ sent: true; expiresAt: string }>(`/boards/${boardId}/invitations`, {
    method: "POST",
    body: JSON.stringify({ email, role }),
  });
}

export function acceptBoardInvitation(token: string) {
  return authFetch<{ boardId: string }>("/boards/invitations/accept", {
    method: "POST",
    body: JSON.stringify({ token }),
  });
}

export function updateBoardMemberRole(
  boardId: string,
  userId: string,
  role: BoardRole,
): Promise<{ updated: boolean }> {
  return authFetch(`/boards/${boardId}/members/${userId}`, {
    method: 'PATCH',
    body: JSON.stringify({ role }),
  });
}

export function updateBoardMemberPermissions(
  boardId: string,
  userId: string,
  editBoardContent: boolean | null,
): Promise<{ permissions: BoardMemberPermissions }> {
  return authFetch(`/boards/${boardId}/members/${userId}/permissions`, {
    method: 'PATCH',
    body: JSON.stringify({ editBoardContent }),
  });
}

export function removeBoardMember(
  boardId: string,
  userId: string,
): Promise<{ removed: boolean }> {
  return authFetch(`/boards/${boardId}/members/${userId}`, {
    method: 'DELETE',
  });
}

export function deleteBoard(boardId: string): Promise<{ deleted: boolean }> {
  return authFetch(`/boards/${boardId}`, { method: 'DELETE' });
}

/**
 * Duplicate a public board into the caller's own boards (POST /boards/:id/copy).
 * The copy starts private so the owner can edit before sharing; returns the
 * full new board so callers can navigate straight to it.
 */
export function copyBoard(boardId: string): Promise<BoardDetail> {
  return authFetch(`/boards/${boardId}/copy`, { method: 'POST' });
}

// ── Password reset ────────────────────────────────────

export interface AuthTokensResponse {
  accessToken: string;
  refreshToken: string;
  user: { id: string; name: string };
}

/** POST /auth/login — access token in memory, refresh token in httpOnly cookie. */
export function login(
  email: string,
  password: string,
): Promise<AuthTokensResponse> {
  return fetch(`${API_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
    credentials: 'include',
  }).then((r) => parseResponse<AuthTokensResponse>(r));
}

/** POST /auth/register — creates the account and returns a session. */
export function signup(
  name: string,
  email: string,
  password: string,
): Promise<AuthTokensResponse> {
  return fetch(`${API_URL}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, email, password }),
    credentials: 'include',
  }).then((r) => parseResponse<AuthTokensResponse>(r));
}

export function forgotPassword(
  email: string,
): Promise<{ success: boolean }> {
  return fetch(`${API_URL}/auth/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  }).then((r) => parseResponse<{ success: boolean }>(r));
}

export function resetPassword(
  token: string,
  password: string,
): Promise<{ accessToken: string; refreshToken: string }> {
  return fetch(`${API_URL}/auth/reset-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, password }),
  }).then((r) => parseResponse<{ accessToken: string; refreshToken: string }>(r));
}

// ── Presence (chat) ─────────────────────────────────────

/** Presence lookup for the active conversation's members. */
export function fetchPresence(
  userIds: string[],
): Promise<Record<string, boolean>> {
  const url = new URL('/chat/presence', API_URL);
  url.searchParams.set('userIds', userIds.join(','));
  return authFetch(url.pathname + url.search);
}

// ── Notifications (inbox + unread badge) ─────────────────────

export function fetchNotifications(
  limit: number,
  offset: number,
): Promise<NotificationListResult> {
  return authFetch(`/notifications?limit=${limit}&offset=${offset}`);
}

export function fetchUnreadNotificationCount(): Promise<{ unreadCount: number }> {
  return authFetch('/notifications/unread-count');
}

export function markNotificationsRead(
  ids: string[],
): Promise<{ updated: number }> {
  return authFetch('/notifications/read', {
    method: 'PATCH',
    body: JSON.stringify({ ids }),
  });
}

export function markAllNotificationsRead(): Promise<{ updated: number }> {
  return authFetch('/notifications/read-all', { method: 'PATCH' });
}
