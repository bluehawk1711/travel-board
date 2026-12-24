import type { BoardMemberPermissions, ExperienceType, OnboardingInterest } from '@travel-board/shared';

/** Admin-curated board/trip theme (`GET /board-categories`). */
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

/** Category chip data attached to boards and feed rows. */
export interface BoardCategoryRef {
  id: string;
  name: string;
  slug: string;
  icon: string | null;
  color: string | null;
}

/** Mirror of backend `DiscoveryService.FeedItem`. */
export interface FeedItem {
  id: string;
  title: string;
  coverImageUrl: string | null;
  destination: string | null;
  boardType: string;
  category: BoardCategoryRef | null;
  itemCount: number;
  likeCount: number;
  saveCount: number;
  owner: { id: string; name: string; avatarUrl: string | null };
  createdAt: string;
  startDate: string | null;
  endDate: string | null;
}

export interface ExploreResult {
  items: FeedItem[];
  hasMore: boolean;
}

export type FeedSort = 'newest' | 'trending';

/** Board row from `GET /boards/mine` (board + role/memberCount/itemCount/likeCount). */
export interface MyBoard {
  id: string;
  ownerId: string;
  title: string;
  description: string | null;
  coverImageUrl: string | null;
  destination: string | null;
  boardType: 'ITINERARY' | 'FREEFORM';
  experienceType?: ExperienceType;
  category: BoardCategoryRef | null;
  visibility: 'PUBLIC' | 'PRIVATE';
  startDate: string | null;
  endDate: string | null;
  archivedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  role: 'OWNER' | 'EDITOR' | 'VIEWER' | null;
  permissions?: BoardMemberPermissions | null;
  memberCount: number;
  itemCount: number;
  likeCount: number;
}

/** Sanitized user shape from the API (never contains passwordHash). */
export interface AuthUser {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  bannerUrl?: string | null;
  bio: string | null;
  homeBase?: string | null;
  onboardingInterests?: OnboardingInterest[];
  privateProfile: boolean;
  hasPassword?: boolean;
  passwordChangedAt?: string | null;
  sessionId?: string | null;
}

export interface AuthSession {
  id: string;
  deviceName: string | null;
  platform: string | null;
  createdAt: string;
  lastUsedAt: string;
  expiresAt: string;
  current: boolean;
}

export interface TokensResponse {
  accessToken: string;
  refreshToken: string;
  user: AuthUser;
}

export interface SearchUser {
  id: string;
  name: string;
  email?: string | null;
  avatarUrl: string | null;
}

export interface PublicProfile {
  id: string;
  name: string;
  avatarUrl: string | null;
  bannerUrl: string | null;
  bio: string | null;
  homeBase: string | null;
  onboardingInterests: string[];
  createdAt: string;
  followerCount: number | null;
  followingCount: number | null;
  publicBoardCount: number | null;
  isPrivateProfile: boolean;
  canViewContent: boolean;
  followRequestPending: boolean;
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
  category: BoardCategoryRef | null;
  itemCount: number;
  likeCount: number;
  saveCount: number;
  startDate: string | null;
  endDate: string | null;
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

export interface FollowUser extends SearchUser {
  bio?: string | null;
  homeBase?: string | null;
  isFollowing?: boolean;
  followRequestPending?: boolean;
  publicBoardCount?: number;
}

export interface FollowRequestUser extends FollowUser {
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

export interface BoardMember {
  userId: string;
  role: 'OWNER' | 'EDITOR' | 'VIEWER';
  permissions: BoardMemberPermissions;
  user: { id: string; name: string; email: string; avatarUrl: string | null };
}

export type ChecklistVisibility = 'SHARED' | 'PRIVATE';
export type ChecklistPriority = 'LOW' | 'NORMAL' | 'HIGH';

export interface BoardChecklistTask {
  id: string;
  groupId: string;
  title: string;
  description: string | null;
  assignedTo: string | null;
  dueAt: string | null;
  priority: ChecklistPriority;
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
  visibility: ChecklistVisibility;
  position: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  tasks: BoardChecklistTask[];
}

export interface CatalogPlace {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  /** False when a provider suggest result omits coordinates until details are opened. */
  coordinatesAvailable?: boolean;
  shortDescription: string | null;
  formattedAddress: string | null;
  primaryImageUrl: string | null;
  city: { name: string; slug: string };
  region?: { name: string; slug: string };
  country?: { name: string; slug: string; isoCode: string };
  category: { name: string; slug: string };
  /** Present only for transient, no-store suggestions from a live provider. */
  providerReference?: ProviderPlaceReference & { sessionId: string };
  attribution?: string[];
  /** Credit for a free Wikipedia image used because the provider had none. */
  imageAttribution?: string | null;
  /** Wikipedia article behind `primaryImageUrl`, when the free fallback supplied it. */
  imageSourceUrl?: string | null;
  /** Human readable primary type, e.g. "Café" instead of `cafe`. */
  primaryTypeDisplayName?: string | null;
  /** Google rating out of 5; provider detail payloads only. */
  rating?: number | null;
  userRatingCount?: number | null;
  /** Google `PRICE_LEVEL_*` enum. */
  priceLevel?: string | null;
  websiteUri?: string | null;
  phone?: string | null;
  /** Provider's own directions URL; coordinates are the fallback. */
  googleMapsUri?: string | null;
  /** Whether the place is open right now, when the provider says so. */
  openNow?: boolean | null;
  /** Today's line from `currentOpeningHours`, e.g. "9:00 AM – 11:00 PM". */
  todayHours?: string | null;
  /** Every photo the provider returned, in order, for the detail gallery. */
  photoNames?: string[];
  /** Photographer credits required whenever a provider photo is rendered. */
  photoAttribution?: string | null;
  /** Google review snippets shown in the detail screen's Reviews tab. */
  reviews?: PlaceReview[];
}

export interface PlaceReview {
  text: string;
  author?: string;
  rating?: number | null;
  publishedAt?: string;
  relativeTime?: string;
}

/** A public board that uses a place. */
export interface PlacePublicBoard {
  id: string;
  title: string;
  coverImageUrl: string | null;
  destination: string | null;
  updatedAt: string;
  owner: { id: string; name: string; avatarUrl: string | null };
}

export interface ProviderPlaceReference {
  provider: string;
  providerId: string;
  providerType: string;
}

export interface SavedPlaceSnapshot {
  name: string;
  slug: string;
  latitude: number;
  longitude: number;
  shortDescription: string | null;
  formattedAddress: string | null;
  primaryImageUrl: string | null;
  city: { name: string; slug: string };
  region: { name: string; slug: string };
  country: { name: string; slug: string; isoCode: string };
  category: { name: string; slug: string };
}

export interface SavedPlace {
  placeId: string;
  snapshot: SavedPlaceSnapshot;
  savedAt: string;
}

export interface SavedPlacesPage {
  items: SavedPlace[];
  nextOffset: number | null;
}

export interface CatalogDestination {
  slug: string;
  name: string;
  description: string | null;
  coverImageUrl: string | null;
}

export interface CatalogPlaceDetails extends CatalogPlace {
  description: string | null;
  navigationUrl: string;
  tags?: string[];
  openingHours?: string | null;
}

export interface CatalogPhoto {
  id: string;
  publicUrl: string;
  attribution: string;
  sourceUrl: string;
  licenseId: string;
  licenseUrl: string;
  primary: boolean;
}

export interface PlaceResult {
  catalogPlace?: CatalogPlace;
  placeId: string;
  name: string;
  formattedAddress: string | null;
  location: { lat: number; lng: number } | null;
  types: string[];
  rating: number | null;
  userRatingCount: number | null;
  photoName: string | null;
  providerReference?: ProviderPlaceReference & { sessionId: string };
  attribution?: string[];
}

/** A review snippet shown on the place card. */
export interface PlaceDetailsReview {
  author: string | null;
  rating: number | null;
  text: string;
  publishedAt: string | null;
}

/** Aggregated card returned by GET /places/details. */
export interface PlaceDetails {
  placeId: string;
  name: string;
  formattedAddress: string | null;
  location: { lat: number; lng: number } | null;
  types: string[];
  categoryLabel: string | null;
  rating: number | null;
  userRatingCount: number | null;
  /** Google enum, e.g. `PRICE_LEVEL_MODERATE`. */
  priceLevel: string | null;
  summary: string | null;
  websiteUri: string | null;
  mapsUri: string | null;
  openingHours: string[];
  /** Photo resource names — render via `placePhotoUrl()`. */
  photos: string[];
  reviews: PlaceDetailsReview[];
}

export interface CommentItem {
  id: string;
  boardId: string;
  body: string;
  createdAt: string;
  author: { id: string; name: string; avatarUrl: string | null };
}

export interface CommentListResult {
  items: CommentItem[];
  total: number;
}

export interface ConversationMember {
  userId: string;
  name: string;
  avatarUrl: string | null;
}

export interface ChatMessage {
  poll?: import('@travel-board/shared').ChatPoll;
  id: number | string;
  conversationId?: string;
  senderId: string;
  senderName?: string | null;
  senderAvatarUrl?: string | null;
  body: string;
  hasImage?: boolean;
  createdAt: string;
}

export interface ConversationSummary {
  id: string;
  type: 'DIRECT' | 'GROUP' | 'BOARD';
  name: string | null;
  /** Set for BOARD conversations — lets a board screen find its own room. */
  boardId?: string | null;
  lastMessage?: {
    id?: number;
    senderId?: string;
    body: string;
    hasImage?: boolean;
    createdAt: string;
  } | null;
  members: ConversationMember[];
  unreadCount?: number;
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

// ── Reactions ─────────────────────────────────────────────────

/** Polymorphic reaction target — mirrors the API enum. */
export type ReactionTarget = 'BOARD' | 'ITEM' | 'COMMENT' | 'MESSAGE';

export interface ReactionSummary {
  counts: { emoji: string; count: number }[];
  /** Emojis the signed-in user reacted with (per-viewer). */
  mine: string[];
}

/** One emoji and the people behind it — the "who reacted" sheet. */
export interface ReactionGroup {
  emoji: string;
  users: { id: string; name: string; avatarUrl: string | null }[];
}
