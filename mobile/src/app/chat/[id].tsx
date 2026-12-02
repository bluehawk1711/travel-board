import { Ionicons } from '@expo/vector-icons';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Socket } from 'socket.io-client';

import { BoardPickerModal } from '@/components/board/board-picker-modal';
import { ScreenHeader } from '@/components/premium/screen-header';
import { ReactionBar } from '@/components/reactions/reaction-bar';
import { ThemedText } from '@/components/themed-text';
import { MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useReactionsMap, useToggleReaction } from '@/hooks/use-reactions';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import { track } from '@/lib/analytics';
import { insertBoardMention, splitBoardMentions } from '@/lib/board-mentions';
import { getBoardSocket } from '@/lib/socket';
import type { ReactionSummary } from '@/lib/types';
import { queryKeys } from '@/lib/query-keys';
import { UI_MESSAGES } from '@travel-board/shared';

interface Message {
  /** Message ids are numeric in the API but arrive as strings over JSON. */
  id: number | string;
  body: string;
  senderId: string;
  senderName?: string | null;
  senderAvatarUrl?: string | null;
  createdAt: string;
}

interface Member {
  userId: string;
  name: string;
  avatarUrl: string | null;
}

export default function ChatViewScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const queryClient = useQueryClient();

  const [input, setInput] = useState('');
  /** Board mention picker (“@” button in the composer). */
  const [mentionOpen, setMentionOpen] = useState(false);
  const myBoardsQuery = useQuery({
    queryKey: queryKeys.boards.mine(),
    queryFn: api.getMyBoards,
    enabled: mentionOpen,
  });
  /**
   * Messages received over the socket (and optimistic sends) since the query
   * snapshot was taken, tagged with their conversation so switching chats
   * never leaks the previous buffer. Merged (deduped) with the fetched page
   * below so the React Query cache stays the source of truth for history.
   */
  const [liveMessages, setLiveMessages] = useState<{
    conversationId: string | undefined;
    items: Message[];
  }>({ conversationId: undefined, items: [] });
  const [typingUserIds, setTypingUserIds] = useState<string[]>([]);
  const flatListRef = useRef<FlatList>(null);
  const myIdRef = useRef<string | null>(null);
  const typingSentAtRef = useRef(0);
  /** Last message id marked read — avoids re-emitting on every render. */
  const lastReadIdRef = useRef<number | string | null>(null);
  /** Last id we auto-scrolled to — distinguishes new messages from prepends. */
  const lastScrolledIdRef = useRef<number | string | null>(null);

  // Get current user — cache via query client to avoid redundant calls.
  const meQuery = useQuery({
    queryKey: queryKeys.me(),
    queryFn: api.me,
  });
  const myId = meQuery.data?.user.id ?? null;
  useEffect(() => {
    myIdRef.current = myId;
  }, [myId]);

  // Fetch conversation details + messages
  const convQuery = useQuery({
    queryKey: queryKeys.conversation(id),
    queryFn: () => api.getConversation(id ?? ''),
    enabled: Boolean(id),
  });

  const messagesQuery = useInfiniteQuery({
    queryKey: queryKeys.messages(id),
    queryFn: ({ pageParam }) => api.getMessages(id ?? '', pageParam),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled: Boolean(id),
  });

  // Fetched history + locally received messages, deduped by id.
  // Pages arrive newest-first (page 0 = newest 50); reverse the page order
  // so the flat list renders oldest → newest. Live socket/send payloads are
  // deduped via String(id) (backend ids are numeric over JSON).
  const messages = useMemo(() => {
    const fetched: Message[] = (messagesQuery.data?.pages ?? [])
      .slice()
      .reverse()
      .flatMap((page) => page.items);
    const merged = [...fetched];
    if (liveMessages.conversationId === id) {
      for (const msg of liveMessages.items) {
        if (!merged.some((m) => String(m.id) === String(msg.id))) {
          merged.push(msg);
        }
      }
    }
    return merged;
  }, [messagesQuery.data, liveMessages, id]);

  const messageIds = useMemo(() => messages.map((m) => String(m.id)), [messages]);
  const reactionsQuery = useReactionsMap('MESSAGE', messageIds);
  const reactions = reactionsQuery.data ?? {};
  const toggleReaction = useToggleReaction('MESSAGE');

  // Mark loaded messages read once per conversation open / new batch.
  useEffect(() => {
    const last = messages.at(-1);
    if (!id || !last || lastReadIdRef.current === last.id) return;
    lastReadIdRef.current = last.id;
    getBoardSocket()
      .then((socket) => {
        socket.emit('message:read', {
          conversationId: id,
          lastMessageId: Number(last.id),
        });
      })
      .catch(() => {});
  }, [messages, id]);

  // One view event per trip room open (EDITOR_V2_PLAN.md Phase 5).
  useEffect(() => {
    if (!id) return;
    track('viewTripRoom', { conversationId: id });
  }, [id]);

  // Socket for realtime — cleanup runs outside .then() via ref.
  const socketRef = useRef<Socket | null>(null);
  const cleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;

    getBoardSocket()
      .then((socket) => {
        if (cancelled) return;
        socket.emit('conversation:join', { conversationId: id });
        socketRef.current = socket;

        const onMessage = (msg: Message) => {
          if (msg.senderId !== myIdRef.current) {
            setLiveMessages((prev) =>
              prev.conversationId !== id
                ? { conversationId: id, items: [msg] }
                : prev.items.some((m) => String(m.id) === String(msg.id))
                  ? prev
                  : { ...prev, items: [...prev.items, msg] },
            );
            // Screen is open — mark newly received messages read immediately.
            socket.emit('message:read', {
              conversationId: id,
              lastMessageId: Number(msg.id),
            });
            queryClient.invalidateQueries({ queryKey: queryKeys.conversations() });
          }
        };
        socket.on('message:new', onMessage);

        const onTyping = (payload: {
          conversationId: string;
          userId: string;
        }) => {
          if (
            payload.conversationId !== id ||
            payload.userId === myIdRef.current
          ) {
            return;
          }
          setTypingUserIds((prev) =>
            prev.includes(payload.userId) ? prev : [...prev, payload.userId],
          );
        };
        socket.on('user:typing', onTyping);

        const onReaction = (payload: {
          targetType: string;
          targetId: string;
          counts: { emoji: string; count: number }[];
        }) => {
          if (payload.targetType !== 'MESSAGE') return;
          queryClient.setQueriesData<Record<string, ReactionSummary>>(
            { queryKey: queryKeys.reactions() },
            (current) =>
              current && current[payload.targetId]
                ? {
                    ...current,
                    [payload.targetId]: {
                      counts: payload.counts,
                      // `mine` is per-viewer, so keep the local copy.
                      mine: current[payload.targetId]!.mine,
                    },
                  }
                : current,
          );
        };
        socket.on('reaction:changed', onReaction);

        cleanupRef.current = () => {
          socket.off('message:new', onMessage);
          socket.off('user:typing', onTyping);
          socket.off('reaction:changed', onReaction);
        };
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      cleanupRef.current?.();
      cleanupRef.current = null;
    };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Typing indicators are momentary — clear them after a few seconds.
  useEffect(() => {
    if (typingUserIds.length === 0) return;
    const t = setTimeout(() => setTypingUserIds([]), 4_000);
    return () => clearTimeout(t);
  }, [typingUserIds]);

  const handleSend = async () => {
    if (!input.trim() || !id) return;
    const body = input.trim();
    setInput('');
    try {
      const msg = await api.sendMessage(id, body);
      setLiveMessages((prev) =>
        prev.conversationId !== id
          ? { conversationId: id, items: [msg] }
          : prev.items.some((m) => String(m.id) === String(msg.id))
            ? prev
            : { ...prev, items: [...prev.items, msg] },
      );
    } catch {
      // silent
    }
  };

  const members = convQuery.data?.members ?? [];
  const getMemberName = (userId: string) => {
    const m = members.find((m: Member) => m.userId === userId);
    return m?.name ?? 'Unknown';
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top', 'left', 'right']}>
      {/* Premium nav bar */}
      <ScreenHeader title={convQuery.data?.name ?? 'Chat'} />
      {typingUserIds.length > 0 ? (
        <ThemedText
          type="small"
          themeColor="textSecondary"
          style={styles.typingRow}
        >
          {typingUserIds.length === 1
            ? `${getMemberName(typingUserIds[0])} is typing…`
            : 'Several people are typing…'}
        </ThemedText>
      ) : null}

      {/* Messages */}
      <FlatList
        ref={flatListRef}
        data={messages}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={styles.messagesList}
        // Taps on mentions/buttons must not need a second tap to dismiss the
        // keyboard, and dragging the list should dismiss it.
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        // Keep the visible message in place when older pages prepend at the top.
        maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
        onContentSizeChange={() => {
          // Scroll to the bottom only when a NEW newest message arrives —
          // never after a load-older prepend (last id is unchanged there).
          const lastId = messages.at(-1)?.id ?? null;
          if (lastId !== null && lastId !== lastScrolledIdRef.current) {
            lastScrolledIdRef.current = lastId;
            flatListRef.current?.scrollToEnd({ animated: false });
          }
        }}
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          if (messagesQuery.hasNextPage && !messagesQuery.isFetchingNextPage) {
            messagesQuery.fetchNextPage();
          }
        }}
        ListHeaderComponent={
          messagesQuery.isFetchingNextPage ? (
            <View style={styles.center}>
              <ActivityIndicator color={theme.textSecondary} />
            </View>
          ) : null
        }
        renderItem={({ item }) => {
          const isMine = item.senderId === myId;
          return (
            <View style={[styles.messageGroup, isMine ? styles.groupMine : styles.groupTheirs]}>
            <View
              style={[
                styles.bubble,
                isMine
                  ? [styles.bubbleMine, { backgroundColor: theme.text }]
                  : [styles.bubbleTheirs, { backgroundColor: theme.backgroundElement }],
              ]}
            >
              {!isMine ? (
          <ThemedText type="small" themeColor="textSecondary" style={styles.senderName}>
            {item.senderName ?? getMemberName(item.senderId)}
                </ThemedText>
              ) : null}
              <View style={styles.bodyWrap}>
                {splitBoardMentions(item.body).map((part, partIndex) =>
                  part.kind === 'text' ? (
                    <ThemedText
                      key={`t${partIndex}`}
                      type="small"
                      style={{ color: isMine ? theme.background : theme.text }}
                    >
                      {part.text}
                    </ThemedText>
                  ) : (
                    <Pressable
                      key={`b${partIndex}`}
                      onPress={() =>
                        router.push({
                          pathname: '/board/[id]',
                          params: { id: part.boardId },
                        })
                      }
                      accessibilityRole="link"
                      accessibilityLabel={`Open board ${part.title}`}
                      style={[
                        styles.mention,
                        {
                          backgroundColor: isMine
                            ? 'rgba(255,255,255,0.16)'
                            : theme.primaryContainer,
                          borderColor: isMine
                            ? 'rgba(255,255,255,0.4)'
                            : theme.primary,
                        },
                      ]}
                    >
                      <Ionicons
                        name="grid-outline"
                        size={11}
                        color={isMine ? theme.background : theme.primaryDark}
                      />
                      <ThemedText
                        numberOfLines={1}
                        style={[
                          styles.mentionText,
                          {
                            color: isMine ? theme.background : theme.primaryDark,
                          },
                        ]}
                      >
                        {part.title}
                      </ThemedText>
                    </Pressable>
                  ),
                )}
              </View>
            </View>
            <ReactionBar
              summary={reactions[String(item.id)]}
              onReact={(emoji) =>
                toggleReaction.mutate({ targetId: String(item.id), emoji })
              }
              targetType="MESSAGE"
              targetId={String(item.id)}
            />
            </View>
          );
        }}
        ListEmptyComponent={
          messagesQuery.isLoading ? (
            <View style={styles.center}>
              <ActivityIndicator color={theme.textSecondary} />
            </View>
          ) : (
            <ThemedText themeColor="textSecondary" style={styles.emptyText}>
              No messages yet.
            </ThemedText>
          )
        }
      />

      {/* Input — the composer rides above the keyboard on both platforms. */}
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={0}
        style={styles.keyboardWrap}
      >
        <View style={[styles.inputBar, { borderTopColor: theme.backgroundSelected }]}>
          <Pressable
            onPress={() => setMentionOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={UI_MESSAGES.CHAT.MENTION_BOARD}
            style={({ pressed }) => [
              styles.mentionBtn,
              { backgroundColor: theme.backgroundElement },
              pressed && { opacity: 0.7 },
            ]}
          >
            <Ionicons name="at" size={18} color={theme.text} />
          </Pressable>
          <TextInput
            style={[
              styles.textInput,
              {
                backgroundColor: theme.backgroundElement,
                borderColor: theme.backgroundSelected,
                color: theme.text,
              },
            ]}
            placeholder={UI_MESSAGES.CHAT.TYPE_MESSAGE}
            placeholderTextColor={theme.textSecondary}
            value={input}
            onChangeText={(text) => {
              setInput(text);
              // Throttled typing indicator — at most one emit per 2.5s.
              const now = Date.now();
              if (
                text.trim() &&
                id &&
                now - typingSentAtRef.current > 2_500 &&
                socketRef.current?.connected
              ) {
                typingSentAtRef.current = now;
                socketRef.current.emit('message:typing', {
                  conversationId: id,
                });
              }
            }}
            onSubmitEditing={handleSend}
            returnKeyType="send"
          />
          <Pressable
            onPress={handleSend}
            disabled={!input.trim()}
            style={[styles.sendBtn, { backgroundColor: theme.text }, !input.trim() && { opacity: 0.5 }]}
          >
            <ThemedText type="smallBold" style={{ color: theme.background }}>
              {UI_MESSAGES.CHAT.SEND}
            </ThemedText>
          </Pressable>
        </View>
      </KeyboardAvoidingView>

      <BoardPickerModal
        visible={mentionOpen}
        heading={UI_MESSAGES.CHAT.MENTION_BOARD_TITLE}
        boards={(myBoardsQuery.data ?? []).map((board) => ({
          id: board.id,
          title: board.title,
        }))}
        emptyText={UI_MESSAGES.CHAT.MENTION_EMPTY}
        busyBoardId={null}
        onClose={() => setMentionOpen(false)}
        onPick={(boardId) => {
          const board = myBoardsQuery.data?.find((entry) => entry.id === boardId);
          if (board) {
            setInput((draft) => insertBoardMention(draft, board));
          }
          setMentionOpen(false);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    width: '100%',
    alignSelf: 'center',
    maxWidth: MaxContentWidth,
  },
  typingRow: { paddingHorizontal: Spacing.three, marginBottom: Spacing.one },
  bodyWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 4,
  },
  mention: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: Spacing.one + 2,
    paddingVertical: 2,
    borderRadius: Radius.full,
    borderWidth: 1,
    maxWidth: 210,
  },
  mentionText: { fontSize: 12, fontWeight: '700' },
  mentionBtn: {
    width: 38,
    height: 38,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyboardWrap: { width: '100%' },
  messagesList: {
    flexGrow: 1,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    gap: Spacing.two,
  },
  messageGroup: { maxWidth: '78%', gap: 3 },
  groupMine: { alignSelf: 'flex-end', alignItems: 'flex-end' },
  groupTheirs: { alignSelf: 'flex-start', alignItems: 'flex-start' },
  bubble: {
    borderRadius: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  bubbleMine: {
    alignSelf: 'flex-end',
    borderBottomRightRadius: Spacing.half,
  },
  bubbleTheirs: {
    alignSelf: 'flex-start',
    borderBottomLeftRadius: Spacing.half,
  },
  senderName: { marginBottom: Spacing.half, fontWeight: '600' },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  textInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    fontSize: 16,
  },
  sendBtn: {
    borderRadius: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + Spacing.half,
    alignItems: 'center',
    justifyContent: 'center',
  },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  emptyText: { textAlign: 'center', paddingVertical: Spacing.four },
});
