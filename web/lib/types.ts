/** Mirrors backend `DiscoveryService.FeedItem` (backend/src/discovery/discovery.service.ts). */
export interface FeedItem {
  id: string;
  title: string;
  coverImageUrl: string | null;
  destination: string | null;
  boardType: string;
  itemCount: number;
  likeCount: number;
  saveCount: number;
  /** Admin-curated trip theme, when assigned. */
  category: {
    id: string;
    name: string;
    slug: string;
    icon: string | null;
    color: string | null;
  } | null;
  owner: { id: string; name: string; avatarUrl: string | null };
  createdAt: string;
  /** Trip window (nullable) — lets clients filter itineraries by date range. */
  startDate: string | null;
  endDate: string | null;
}

export interface ExploreResult {
  items: FeedItem[];
  hasMore: boolean;
}

export type FeedSort = 'newest' | 'trending';

/** Sanitized user shape from `GET /auth/me` (never contains passwordHash). */
export interface AuthUser {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  bannerUrl?: string | null;
  bio: string | null;
  privateProfile: boolean;
}

/** Re-exported from the shared brand module (single source of truth). */
export type { UserSettings, ThemeMode } from '@travel-board/shared';

export interface SearchUser {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
}

export interface PublicProfile {
  id: string;
  name: string;
  avatarUrl: string | null;
  bannerUrl: string | null;
  bio: string | null;
  createdAt: string;
  followerCount: number | null;
  followingCount: number | null;
  publicBoardCount: number | null;
  isPrivateProfile: boolean;
  canViewContent: boolean;
  followRequestPending: boolean;
  /** null = anonymous viewer; false/true = signed-in viewer. */
  isFollowing: boolean | null;
  isMe: boolean;
  blockedByMe: boolean;
}

export interface UserBoardFeedItem {
  id: string;
  title: string;
  coverImageUrl: string | null;
  destination: string | null;
  boardType: string;
  category: {
    id: string;
    name: string;
    slug: string;
    icon: string | null;
    color: string | null;
  } | null;
  itemCount: number;
  likeCount: number;
  saveCount: number;
  createdAt: string;
}

export interface UserBoardsResult {
  items: UserBoardFeedItem[];
  hasMore: boolean;
}

export interface FollowListResult<T> {
  items: T[];
  total: number;
}

export interface FollowRequestUser {
  id: string;
  name: string;
  avatarUrl: string | null;
  requestedAt: string;
}

export interface BoardAnnouncement {
  id: string;
  boardId: string;
  title: string;
  content: string;
  pinned: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  author: { id: string; name: string; avatarUrl: string | null };
  readAt: string | null;
  readCount: number;
}

export type BoardNoteVisibility = 'SHARED' | 'PRIVATE';

export interface BoardNote {
  id: string;
  boardId: string;
  title: string;
  content: string;
  visibility: BoardNoteVisibility;
  relatedItemId: string | null;
  sectionId: string | null;
  placeTitle: string | null;
  dayTitle: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  author: { id: string; name: string; avatarUrl: string | null };
}

// ── Notifications ─────────────────────────────────────────────

export type NotificationType =
  | 'FOLLOW_REQUEST'
  | 'NEW_FOLLOWER'
  | 'NEW_BOARD_FOLLOWER'
  | 'NEW_COMMENT'
  | 'NEW_LIKE'
  | 'NEW_SAVE'
  | 'NEW_CHAT_MESSAGE'
  | 'TRIP_REMINDER'
  | 'BOARD_ANNOUNCEMENT'
  | 'MENTION';

export interface NotificationItem {
  id: string;
  type: NotificationType;
  actor: { id: string; name: string; avatarUrl: string | null };
  targetId: string | null;
  targetType: string | null;
  metadata: Record<string, unknown> | null;
  read: boolean;
  createdAt: string;
}

export interface NotificationListResult {
  items: NotificationItem[];
  total: number;
}
