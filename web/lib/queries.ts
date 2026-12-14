"use client";

import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from "@tanstack/react-query";
import {
  fetchBoardMembers,
  fetchConversation,
  fetchConversations,
  fetchExploreFeed,
  fetchFollowingFeed,
  fetchMe,
  fetchMySettings,
  fetchNotifications,
  fetchPresence,
  fetchUnreadNotificationCount,
  listMessages,
  searchUsers,
  type BoardMember,
} from "@/lib/api";
import { fetchMyBoards, fetchSavedBoards, type MyBoard } from "@/lib/boards";
import {
  fetchBoardCategories,
  type BoardCategory,
} from "@/lib/taxonomy";
import { useSignedIn } from "@/hooks/use-signed-in";
import type {
  AuthUser,
  ExploreResult,
  NotificationListResult,
  SearchUser,
  UserSettings,
} from "@/lib/types";

/** Centralized cache keys — keep invalidation consistent across the app. */
export const queryKeys = {
  myBoards: ["boards", "mine"] as const,
  savedBoards: ["boards", "saved"] as const,
  board: (id: string) => ["board", id] as const,
  followingFeed: ["explore", "following"] as const,
  boardMembers: (boardId: string) => ["board", boardId, "members"] as const,
  boardItinerary: (boardId: string) => ["board", boardId, "itinerary"] as const,
  boardBudget: (boardId: string) => ["board", boardId, "budget"] as const,
  boardChecklists: (boardId: string) => ["board", boardId, "checklists"] as const,
  boardAnnouncements: (boardId: string) => ["board", boardId, "announcements"] as const,
  boardNotes: (boardId: string, viewerId?: string) =>
    (viewerId ? (["board", boardId, "notes", viewerId] as const) : (["board", boardId, "notes"] as const)),
  itineraryPublication: (boardId: string) => ["board", boardId, "itinerary-publication"] as const,
  me: ["me"] as const,
  mySettings: ["me", "settings"] as const,
  followRequests: ["me", "follow-requests"] as const,
  savedPlaces: ["me", "saved-places"] as const,
  savedPlaceIds: ["me", "saved-place-ids"] as const,
  destinationOptions: ["explore", "destinations"] as const,
  boardCategories: ["board-categories"] as const,
  userSearch: (q: string) => ["users", "search", q] as const,
  conversations: ["chat", "conversations"] as const,
  conversation: (id: string) => ["chat", "conversations", id] as const,
  invitations: ["chat", "invitations"] as const,
  polls: (id: string) => ["chat", "polls", id] as const,
  poll: (id: string, messageId: number) => ["chat", "polls", id, messageId] as const,
  messages: (conversationId: string, cursor?: number) =>
    ["chat", "messages", conversationId, cursor ?? "latest"] as const,
  presence: (userIds: string[]) => ["chat", "presence", ...userIds] as const,
  notifications: ["notifications", "list"] as const,
  unreadNotifications: ["notifications", "unread"] as const,
};

/**
 * Shared query options so imperative call sites (socket-driven components)
 * still route through the React Query cache. `fetchQuery` de-dupes concurrent
 * callers and reuses fresh entries.
 */
export const meQueryOptions = {
  queryKey: queryKeys.me,
  queryFn: async (): Promise<AuthUser> => (await fetchMe()).user,
};

export const conversationListQueryOptions = {
  queryKey: queryKeys.conversations,
  queryFn: fetchConversations,
  staleTime: 0,
};

export function conversationQueryOptions(id: string) {
  return {
    queryKey: queryKeys.conversation(id),
    queryFn: () => fetchConversation(id),
  };
}

export function messagesQueryOptions(conversationId: string, cursor?: number) {
  return {
    queryKey: queryKeys.messages(conversationId, cursor),
    queryFn: () => listMessages(conversationId, cursor),
  };
}

export function presenceQueryOptions(userIds: string[]) {
  return {
    queryKey: queryKeys.presence(userIds),
    queryFn: () => fetchPresence(userIds),
    staleTime: 15_000,
  };
}

/** Unique destinations from the newest public boards (autocomplete options). */
export function useDestinationOptions(): UseQueryResult<string[]> {
  return useQuery({
    queryKey: queryKeys.destinationOptions,
    queryFn: async () => {
      const result = await fetchExploreFeed("newest", 50, 0);
      const seen = new Set<string>();
      for (const item of result.items) {
        if (item.destination) {
          seen.add(item.destination);
        }
      }
      return [...seen];
    },
    staleTime: 5 * 60_000,
  });
}

/**
 * Active board/trip taxonomy terms. Public and rarely changing, so a longer
 * stale window keeps pickers and filters instant.
 */
export function useBoardCategories(): UseQueryResult<BoardCategory[]> {
  return useQuery({
    queryKey: queryKeys.boardCategories,
    queryFn: fetchBoardCategories,
    staleTime: 5 * 60_000,
  });
}

/** Current authenticated user (auth-only). */
export function useMe(): UseQueryResult<AuthUser> {
  const signedIn = useSignedIn();
  return useQuery({
    queryKey: queryKeys.me,
    queryFn: async () => {
      // Tolerate both the {user} wrapper and a flat payload (and any legacy
      // cached wrapper) — the header crashes on `me.name` if a wrapper leaks.
      const payload = (await fetchMe()) as unknown;
      if (payload && typeof payload === "object" && "user" in payload) {
        return (payload as { user: AuthUser }).user;
      }
      return payload as AuthUser;
    },
    enabled: signedIn,
  });
}

/** Boards I own or collaborate on (auth-only). */
export function useMyBoards(): UseQueryResult<MyBoard[]> {
  const signedIn = useSignedIn();
  return useQuery({
    queryKey: queryKeys.myBoards,
    queryFn: fetchMyBoards,
    enabled: signedIn,
  });
}

/** Boards I saved for later (auth-only). */
export function useSavedBoards(): UseQueryResult<MyBoard[]> {
  const signedIn = useSignedIn();
  return useQuery({
    queryKey: queryKeys.savedBoards,
    queryFn: fetchSavedBoards,
    enabled: signedIn,
  });
}

/** Boards from people I follow (auth-only, first page). */
export function useFollowingFeed(): UseQueryResult<ExploreResult> {
  const signedIn = useSignedIn();
  return useQuery({
    queryKey: queryKeys.followingFeed,
    queryFn: () => fetchFollowingFeed(24, 0),
    enabled: signedIn,
  });
}

/** Members of a board (auth-only). */
export function useBoardMembers(
  boardId: string,
): UseQueryResult<{ members: BoardMember[] }> {
  const signedIn = useSignedIn();
  return useQuery({
    queryKey: queryKeys.boardMembers(boardId),
    queryFn: () => fetchBoardMembers(boardId),
    enabled: boardId.length > 0 && signedIn,
  });
}

/** My backend settings (theme/notifications/currency) — lazy-created server-side. */
export function useMySettings(): UseQueryResult<UserSettings> {
  const signedIn = useSignedIn();
  return useQuery({
    queryKey: queryKeys.mySettings,
    queryFn: fetchMySettings,
    enabled: signedIn,
  });
}

/** Debounced user search — pass a debounced query string. */
export function useUserSearch(q: string): UseQueryResult<{
  users: SearchUser[];
}> {
  return useQuery({
    queryKey: queryKeys.userSearch(q),
    queryFn: () => searchUsers(q),
    enabled: q.trim().length >= 1,
  });
}

/** Notification inbox (auth-only, first page). */
export function useNotifications(): UseQueryResult<NotificationListResult> {
  const signedIn = useSignedIn();
  return useQuery({
    queryKey: queryKeys.notifications,
    queryFn: () => fetchNotifications(30, 0),
    enabled: signedIn,
  });
}

/** Unread badge count — polled lightly so the bell stays fresh. */
export function useUnreadNotificationCount(): UseQueryResult<number> {
  const signedIn = useSignedIn();
  return useQuery({
    queryKey: queryKeys.unreadNotifications,
    queryFn: async () =>
      (await fetchUnreadNotificationCount()).unreadCount,
    enabled: signedIn,
    refetchInterval: 60_000,
  });
}

export function useInvalidate() {
  const qc = useQueryClient();
  return {
    invalidateMyBoards: () =>
      qc.invalidateQueries({ queryKey: queryKeys.myBoards }),
    invalidateFollowing: () =>
      qc.invalidateQueries({ queryKey: queryKeys.followingFeed }),
    invalidateBoard: (boardId: string) =>
      qc.invalidateQueries({ queryKey: ["board", boardId] }),
    invalidateSettings: () =>
      qc.invalidateQueries({ queryKey: queryKeys.mySettings }),
  };
}

export { useMutation };
