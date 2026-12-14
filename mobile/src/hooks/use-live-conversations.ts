import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import type { Socket } from 'socket.io-client';

import { getBoardSocket } from '@/lib/socket';
import type { ConversationSummary } from '@/lib/types';
import { queryKeys } from '@/lib/query-keys';

/** `message:new` payload as broadcast by the ChatGateway. */
interface LiveMessage {
  id: number;
  conversationId: string;
  senderId: string;
  body: string;
  createdAt: string;
}

/**
 * Fold one live message into the cached conversation list: newest first, the
 * preview updated, and the unread badge bumped unless we sent it ourselves.
 * Pure so it can be exercised without a socket.
 */
export function applyLiveMessage(
  list: ConversationSummary[],
  event: LiveMessage,
  myId: string | undefined,
): ConversationSummary[] {
  const index = list.findIndex((conv) => conv.id === event.conversationId);
  if (index === -1) return list;

  const conv = list[index];
  const unread =
    event.senderId === myId ? 0 : (conv.unreadCount ?? 0) + 1;
  const next = [...list];
  next[index] = {
    ...conv,
    lastMessage: {
      id: event.id,
      senderId: event.senderId,
      body: event.body,
      createdAt: event.createdAt,
    },
    unreadCount: unread,
  };
  return next.sort(
    (a, b) => (b.lastMessage?.id ?? 0) - (a.lastMessage?.id ?? 0),
  );
}

/** Clear one conversation's badge (the reader is us — the server tells others). */
export function markConversationRead(
  list: ConversationSummary[],
  conversationId: string | undefined,
): ConversationSummary[] {
  if (!conversationId) return list;
  return list.map((conv) =>
    conv.id === conversationId ? { ...conv, unreadCount: 0 } : conv,
  );
}

/**
 * Keep the cached conversation list live while any screen is mounted.
 *
 * Sockets auto-join every conversation room on connect (ChatGateway
 * `handleConnection`), so new messages arrive even on the board screen — the
 * badge updates without polling and without a refetch. A conversation we have
 * never seen (someone just added us to a group) falls back to one refetch.
 */
export function useLiveConversations(myId: string | undefined): void {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!myId) return;
    let cancelled = false;
    let socket: Socket | null = null;

    const onMessage = (event: LiveMessage) => {
      const cached = queryClient.getQueryData<ConversationSummary[]>([
        'conversations',
      ]);
      if (!cached) return;
      if (!cached.some((conv) => conv.id === event.conversationId)) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.conversations() });
        return;
      }
      queryClient.setQueryData<ConversationSummary[]>(
        queryKeys.conversations(),
        (current) =>
          current ? applyLiveMessage(current, event, myId) : current,
      );
    };

    const onRead = (payload: { conversationId: string; userId: string }) => {
      if (payload.userId === myId) {
        // Our other device read it — the badge is stale here.
        queryClient.setQueryData<ConversationSummary[]>(
          queryKeys.conversations(),
          (current) =>
            current ? markConversationRead(current, payload.conversationId) : current,
        );
      }
    };

    const onConversationsChanged = () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.conversations() }, { cancelRefetch: false });
      void queryClient.invalidateQueries({ queryKey: ['conversation'] }, { cancelRefetch: false });
    };
    const onInvitationsChanged = () => void queryClient.invalidateQueries({ queryKey: queryKeys.invitations() });
    const reconnect = () => { onConversationsChanged(); onInvitationsChanged(); };

    getBoardSocket()
      .then((connected) => {
        if (cancelled) return;
        socket = connected;
        connected.on('message:new', onMessage);
        connected.on('conversation:read', onRead);
        connected.on('conversation:changed', onConversationsChanged);
        connected.on('invitation:changed', onInvitationsChanged);
        connected.on('connect', reconnect);
      })
      .catch(() => {
        // Not signed in / offline: the list still works with its fetch.
      });

    return () => {
      cancelled = true;
      socket?.off('message:new', onMessage);
      socket?.off('conversation:read', onRead);
      socket?.off('conversation:changed', onConversationsChanged);
      socket?.off('invitation:changed', onInvitationsChanged);
      socket?.off('connect', reconnect);
    };
  }, [queryClient, myId]);
}
