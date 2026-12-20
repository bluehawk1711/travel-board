/**
 * Central React Query key factory (plan.md Phase 2).
 *
 * Every key in the mobile app comes from here, so invalidation stays
 * consistent. Keys are nested on purpose: React Query invalidates by prefix,
 * so `queryKeys.board(id)` also refreshes `queryKeys.boardMembers(id)`.
 */
export const queryKeys = {
  /** The signed-in user. */
  me: () => ['me'] as const,
  /** Account settings (never persisted to disk). */
  settings: () => ['me', 'settings'] as const,
  /** Active refresh sessions (Password & security devices list). */
  sessions: () => ['me', 'sessions'] as const,
  myFollowRequests: (userId?: string) => ['me', userId ?? 'current', 'follow-requests'] as const,

  /** One board (detail, sections and items). */
  board: (id: string) => ['board', id] as const,
  boardBudget: (id: string) => ['board', id, 'budget'] as const,
  boardItinerary: (id: string) => ['board', id, 'itinerary'] as const,
  /** User-scoped because checklist responses can contain private groups. */
  boardChecklists: (id: string, viewerId?: string) =>
    (viewerId ? (['board', id, 'checklists', viewerId] as const) : (['board', id, 'checklists'] as const)),
  boardAnnouncements: (id: string) => ['board', id, 'announcements'] as const,
  boardNotes: (id: string, viewerId?: string) =>
    (viewerId ? (['board', id, 'notes', viewerId] as const) : (['board', id, 'notes'] as const)),
  /** Members of one board — child of `board`. */
  boardMembers: (id: string) => ['board', id, 'members'] as const,

  /** Every board list. */
  boards: {
    all: () => ['boards'] as const,
    mine: () => ['boards', 'mine'] as const,
    saved: () => ['boards', 'saved'] as const,
  },
  /** Boards the user saved (feed of saved boards). */
  savedBoards: () => ['savedBoards'] as const,
  /** Private place bookmarks (distinct from saved boards). */
  savedPlaces: () => ['savedPlaces'] as const,
  savedPlaceIds: () => ['savedPlaceIds'] as const,

  /** Home feed — `scope` is the tab, `cursor` the feed page, `theme` the filter. */
  home: (scope: string, cursor = '', theme = '') =>
    ['home', scope, cursor, theme] as const,
  /** Every home feed (used when a board changes). */
  homeAll: () => ['home'] as const,
  /** Feed of the accounts the user follows. */
  followingFeed: () => ['followingFeed'] as const,

  /** Public profile of a user. */
  profile: (id: string, viewerId?: string) => ['profile', id, viewerId ?? 'anonymous'] as const,
  /** Privacy-filtered data must be scoped to the current viewer. */
  userBoards: (id: string, viewerId?: string) => ['userBoards', id, viewerId ?? 'anonymous'] as const,
  followers: (id: string, viewerId?: string) => ['followers', id, viewerId ?? 'anonymous'] as const,
  following: (id: string, viewerId?: string) => ['following', id, viewerId ?? 'anonymous'] as const,

  /** Traveler experiences (place tips). */
  experiences: {
    all: () => ['experiences'] as const,
    feed: (authorId?: string) =>
      (authorId ? (['experiences', 'feed', authorId] as const) : (['experiences', 'feed'] as const)),
    detail: (id: string) => ['experiences', 'detail', id] as const,
  },

  /** Notifications. */
  notifications: () => ['notifications'] as const,
  unreadNotifications: () => ['unreadNotifications'] as const,

  /** Chat. */
  conversations: () => ['conversations'] as const,
  conversation: (id: string) => ['conversation', id] as const,
  invitations: () => ['chat-invitations'] as const,
  polls: (id: string) => ['chat-polls', id] as const,
  poll: (id: string, messageId: number) => ['chat-polls', id, messageId] as const,
  messages: (id: string) => ['messages', id] as const,
  presence: (ids: string) => ['presence', ids] as const,

  /** Comments of a board. */
  comments: (boardId: string) => ['comments', boardId] as const,

  /** Reaction summaries — `key` scopes the batch to one target set. */
  reactions: (key?: string) =>
    (key ? (['reactions', key] as const) : (['reactions'] as const)),

  /** Google Places search results. */
  placeSearch: (query: string, region = '') =>
    (['places', 'search', query, region] as const),
  /** Details of one Google Place. */
  placeDetails: (placeId: string | null) =>
    (['place', 'details', placeId] as const),

  /** Admin-curated board/trip taxonomy (active themes). */
  boardCategories: () => ['boardCategories'] as const,

  /** People search (user directory). */
  userSearch: (query: string) => (['users', 'search', query] as const),
  /** Who reacted to one target, grouped by emoji. */
  reactionReactors: (targetType: string, targetId: string) =>
    (['reaction-reactors', targetType, targetId] as const),
};
