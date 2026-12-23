import { LoadingSection } from '@/components/ui/loading-section';
import { ThemedInput } from '@/components/ui/themed-input';
import { Ionicons } from '@/components/ui/brand-icons';
import { randomUUID } from 'expo-crypto';
import { Image } from 'expo-image';
import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { Redirect, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  type TextInput,
  View,
  type ViewToken,
} from 'react-native';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import type { Socket } from 'socket.io-client';
import {
  BRAND_COLORS,
  getMentionQuery,
  insertPlaceToken,
  MAX_CHAT_MENTIONS,
  selectDraftMention,
  serializeDraftMentions,
  updateDraftMentions,
  UI_MESSAGES,
  type DraftMention,
} from '@travel-board/shared';

import { BoardPickerModal } from '@/components/board/board-picker-modal';
import { ChatAvatar } from '@/components/chat/chat-avatar';
import { ChatPlacePickerSheet } from '@/components/chat/chat-place-picker';
import { ChatState } from '@/components/chat/chat-state';
import { CreateChatPollSheet } from '@/components/chat/chat-poll';
import { GroupInviteSheet } from '@/components/chat/chat-invitations';
import { MessageBubble } from '@/components/chat/message-bubble';
import { ThemedText } from '@/components/themed-text';
import { AppSheet } from '@/components/ui/app-sheet';
import { IconButton } from '@/components/ui/icon-button';
import { PillButton } from '@/components/ui/pill-button';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { markConversationRead } from '@/hooks/use-live-conversations';
import { useReactionsMap, useToggleReaction } from '@/hooks/use-reactions';
import { useTheme } from '@/hooks/use-theme';
import { api, ApiError } from '@/lib/api';
import { track } from '@/lib/analytics';
import { insertBoardMention } from '@/lib/board-mentions';
import {
  conversationName,
  dateKey,
  mergeChatMessages,
  messageDay,
} from '@/lib/chat-display';
import { queryKeys } from '@/lib/query-keys';
import { isUuid } from '@/lib/uuid';
import { hapticFeedback } from '@/lib/haptics';
import { getBoardSocket } from '@/lib/socket';
import type {
  ChatMessage,
  ConversationSummary,
  ReactionSummary,
} from '@/lib/types';

type ChatAttachment =
  | { kind: 'board'; id: string; title: string }
  | {
      kind: 'place';
      id: string;
      title: string;
      subtitle: string;
      imageUrl: string | null;
    };

export default function ChatViewScreen() {
  const { id: routeId } = useLocalSearchParams<{ id?: string | string[] }>();
  const id = Array.isArray(routeId) ? routeId[0] : routeId;
  if (!isUuid(id)) return <Redirect href="/(tabs)/chat" />;
  return <ConversationScreen key={id} id={id} />;
}

function ConversationScreen({ id }: { id: string }) {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const [input, setInput] = useState('');
  const [mentions, setMentions] = useState<DraftMention[]>([]);
  const [selection, setSelection] = useState({ start: 0, end: 0 });
  const [requestedCaret, setRequestedCaret] = useState<number>();
  const [inputFocused, setInputFocused] = useState(false);
  const [mentionOpen, setMentionOpen] = useState(false);
  const [plusOpen, setPlusOpen] = useState(false);
  const [placePickerOpen, setPlacePickerOpen] = useState(false);
  const [pollOpen, setPollOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [attachment, setAttachment] = useState<ChatAttachment | null>(null);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState(false);
  const [reactingId, setReactingId] = useState<string | null>(null);
  const [visibleMessageIds, setVisibleMessageIds] = useState<string[]>([]);
  const [keyboardVisible, setKeyboardVisible] = useState(Keyboard.isVisible());
  const [live, setLive] = useState<{
    conversationId: string;
    items: ChatMessage[];
  }>({ conversationId: id, items: [] });
  const [typing, setTyping] = useState<{
    conversationId: string;
    ids: string[];
  }>({ conversationId: id, ids: [] });
  const listRef = useRef<FlatList<ChatMessage>>(null);
  const inputRef = useRef<TextInput>(null);
  const socketRef = useRef<Socket | null>(null);
  const activeRef = useRef(false);
  const nearBottomRef = useRef(true);
  const sendingRef = useRef(false);
  const lastAttempt = useRef<{ body: string; clientId: string } | null>(null);
  const typingSentAtRef = useRef(0);
  const readKeyRef = useRef('');

  const meQuery = useQuery({ queryKey: queryKeys.me(), queryFn: api.me });
  const myId = meQuery.data?.user.id;
  const convQuery = useQuery({
    queryKey: queryKeys.conversation(id),
    queryFn: () => api.getConversation(id),
    enabled: Boolean(id),
  });
  const conversation = convQuery.data;
  const messagesQuery = useInfiniteQuery({
    queryKey: queryKeys.messages(id),
    queryFn: ({ pageParam }) => api.getMessages(id, pageParam),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    enabled: Boolean(id) && Boolean(conversation),
  });
  const myBoardsQuery = useQuery({
    queryKey: queryKeys.boards.mine(),
    queryFn: api.getMyBoards,
    enabled: mentionOpen,
  });
  const members = conversation?.members ?? [];
  const activeMention = inputFocused && selection.start === selection.end &&
    mentions.length < MAX_CHAT_MENTIONS && !sending && !pollOpen && !mentionOpen
    ? getMentionQuery(input, selection.start, mentions)
    : null;
  const mentionMatches = activeMention && myId ? members.filter((member) =>
    member.userId !== myId && member.name.toLowerCase().includes(activeMention.query),
  ).slice(0, 3) : [];
  const other = myId ? members.find((member) => member.userId !== myId) : undefined;
  const isGroup = Boolean(conversation && conversation.type !== 'DIRECT');
  const presenceIds = !isGroup && other ? [other.userId] : [];
  const presenceQuery = useQuery({
    queryKey: queryKeys.presence(presenceIds.join(',')),
    queryFn: () => api.getPresence(presenceIds),
    enabled: Boolean(other) && !isGroup,
    refetchInterval: 30_000,
  });

  const messages = useMemo(
    () =>
      mergeChatMessages(
        messagesQuery.data?.pages.flatMap((page) => page.items) ?? [],
        live.conversationId === id ? live.items : [],
      ),
    [messagesQuery.data, live, id],
  );
  // Inversion anchors the newest message beside the composer. Older pages
  // load at the top instead of loading every page when we reach the bottom.
  const newestFirst = useMemo(() => [...messages].reverse(), [messages]);
  const newest = messages.at(-1);
  const reactionIds = useMemo(
    () =>
      visibleMessageIds.length
        ? visibleMessageIds
        : newestFirst.slice(0, 50).map((message) => String(message.id)),
    [newestFirst, visibleMessageIds],
  );
  const onVisibleMessages = useCallback(
    ({ viewableItems }: { viewableItems: ViewToken<ChatMessage>[] }) => {
      const ids = viewableItems.map(({ item }) => String(item.id)).sort();
      setVisibleMessageIds((current) =>
        current.join(',') === ids.join(',') ? current : ids,
      );
    },
    [],
  );
  const reactionsQuery = useReactionsMap('MESSAGE', reactionIds);
  const toggleReaction = useToggleReaction('MESSAGE');

  useFocusEffect(
    useCallback(() => {
      activeRef.current = true;
      if (newest && id) {
        const key = `${id}:${newest.id}`;
        queryClient.setQueryData<ConversationSummary[]>(
          queryKeys.conversations(),
          (current) => (current ? markConversationRead(current, id) : current),
        );
        if (readKeyRef.current !== key) {
          readKeyRef.current = key;
          // REST also marks messages read when a socket connection is unavailable.
          void api.markConversationRead(id, Number(newest.id)).catch(() => {
            readKeyRef.current = '';
          });
        }
      }
      return () => {
        activeRef.current = false;
      };
    }, [id, newest, queryClient]),
  );

  useEffect(() => {
    const show = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      () => {
        setKeyboardVisible(true);
        if (nearBottomRef.current)
          listRef.current?.scrollToOffset({ offset: 0, animated: false });
      },
    );
    const hide = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
      () => setKeyboardVisible(false),
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  useEffect(() => {
    if (!id) return;
    track('viewTripRoom', { conversationId: id });
    let cancelled = false;
    let socket: Socket | null = null;
    const onMessage = (message: ChatMessage) => {
      // The shared socket receives ALL joined rooms; never append another
      // conversation's broadcast to the currently open chat.
      if (message.conversationId !== id) return;
      setLive((current) => ({
        conversationId: id,
        items: mergeChatMessages(
          current.conversationId === id ? current.items : [],
          [message],
        ),
      }));
      setTyping((current) => ({
        conversationId: id,
        ids:
          current.conversationId === id
            ? current.ids.filter((userId) => userId !== message.senderId)
            : [],
      }));
    };
    const onTyping = (payload: { conversationId: string; userId: string }) => {
      if (
        payload.conversationId !== id ||
        payload.userId === myId ||
        !activeRef.current
      )
        return;
      setTyping((current) => ({
        conversationId: id,
        ids: [
          ...new Set([
            ...(current.conversationId === id ? current.ids : []),
            payload.userId,
          ]),
        ],
      }));
    };
    const onReaction = (payload: {
      targetType: string;
      targetId: string;
      counts: { emoji: string; count: number }[];
    }) => {
      if (payload.targetType !== 'MESSAGE') return;
      queryClient.setQueriesData<Record<string, ReactionSummary>>(
        { queryKey: queryKeys.reactions() },
        (current) =>
          current?.[payload.targetId]
            ? {
                ...current,
                [payload.targetId]: {
                  counts: payload.counts,
                  mine: current[payload.targetId]!.mine,
                },
              }
            : current,
      );
    };
    const join = () => {
      socket?.emit('conversation:join', { conversationId: id });
      void queryClient.invalidateQueries({ queryKey: queryKeys.messages(id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.conversation(id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.polls(id) });
    };
    const onPoll = (event: { conversationId: string; messageId: number }) => {
      if (event.conversationId === id) void queryClient.invalidateQueries({ queryKey: queryKeys.poll(id, event.messageId) });
    };
    const onMembersChanged = (event: { conversationId?: string }) => {
      if (!event.conversationId || event.conversationId === id) void queryClient.invalidateQueries({ queryKey: queryKeys.conversation(id) });
    };
    void getBoardSocket()
      .then((connected) => {
        if (cancelled) return;
        socket = connected;
        socketRef.current = connected;
        connected.emit('conversation:join', { conversationId: id });
        connected.on('connect', join);
        connected.on('message:new', onMessage);
        connected.on('user:typing', onTyping);
        connected.on('reaction:changed', onReaction);
        connected.on('poll:changed', onPoll);
        connected.on('conversation:changed', onMembersChanged);
      })
      .catch(() => {
        /* REST history and sending remain available offline from sockets. */
      });
    return () => {
      cancelled = true;
      socket?.off('connect', join);
      socket?.off('message:new', onMessage);
      socket?.off('user:typing', onTyping);
      socket?.off('reaction:changed', onReaction);
      socket?.off('poll:changed', onPoll);
      socket?.off('conversation:changed', onMembersChanged);
      socketRef.current = null;
    };
  }, [id, myId, queryClient]);

  useEffect(() => {
    if (!typing.ids.length) return;
    const timeout = setTimeout(
      () => setTyping({ conversationId: id, ids: [] }),
      4_000,
    );
    return () => clearTimeout(timeout);
  }, [typing, id]);

  const handleBack = () =>
    router.canGoBack() ? router.back() : router.replace('/(tabs)/chat');
  const openContact = () => {
    if (!conversation) return;
    if (conversation.type === 'DIRECT' && other)
      router.push({ pathname: '/user/[id]', params: { id: other.userId } });
    else if (conversation.type !== 'DIRECT')
      router.push({ pathname: '/chat/[id]/details', params: { id: conversation.id } });
  };
  const draftBody = serializeDraftMentions(input, mentions);
  const body = (attachment
    ? attachment.kind === 'board'
      ? insertBoardMention(draftBody, { id: attachment.id, title: attachment.title })
      : insertPlaceToken(draftBody, {
          placeId: attachment.id,
          title: attachment.title,
          subtitle: attachment.subtitle,
          imageUrl: attachment.imageUrl,
        })
    : draftBody
  ).trim();
  const canSend =
    Boolean(body) && body.length <= 2000 && Boolean(conversation) && !sending;
  const handleSend = async () => {
    if (!canSend || sendingRef.current || !id) return;
    sendingRef.current = true;
    setSending(true);
    setSendError(false);
    // Sending must never steal the keyboard: remember whether it was up.
    const hadFocus = inputFocused;
    try {
      const prior = lastAttempt.current;
      const clientId = prior?.body === body ? prior.clientId : randomUUID();
      lastAttempt.current = { body, clientId };
      const message = await api.sendMessage(id, body, clientId);
      setLive((current) => ({
        conversationId: id,
        items: mergeChatMessages(
          current.conversationId === id ? current.items : [],
          [message],
        ),
      }));
      setInput('');
      setMentions([]);
      setSelection({ start: 0, end: 0 });
      setAttachment(null);
      lastAttempt.current = null;
      hapticFeedback('success');
      nearBottomRef.current = true;
      listRef.current?.scrollToOffset({ offset: 0, animated: false });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.conversations(),
      });
    } catch {
      // Keep the draft and attachment intact so a failed send loses no work.
      setSendError(true);
      hapticFeedback('error');
    } finally {
      sendingRef.current = false;
      setSending(false);
      // A send is not a submit: keep the caret where the traveler left it.
      if (hadFocus) inputRef.current?.focus();
    }
  };

  const title = conversation ? conversationName(conversation, myId) : 'Chat';
  const typingIds = typing.conversationId === id ? typing.ids : [];
  const online = Boolean(other && presenceQuery.data?.[other.userId]);
  const subtitle = typingIds.length
    ? isGroup
      ? 'Someone is typing…'
      : 'typing…'
    : isGroup
      ? `${members.length} members${conversation?.type === 'BOARD' ? ' · Trip group' : ''}`
      : online
        ? 'Online'
        : 'Tap to view profile';
  const unavailable =
    convQuery.error instanceof ApiError &&
    [403, 404].includes(convQuery.error.status);

  return (
    <KeyboardAvoidingView
      style={[styles.keyboard, { backgroundColor: theme.chatSurface }]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={0}
    >
      <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
        <View
          style={[
            styles.header,
            {
              backgroundColor: theme.chatSurface,
              borderBottomColor: theme.chatBorder,
            },
          ]}
        >
          <IconButton
            icon={Platform.OS === 'ios' ? 'chevron-back' : 'arrow-back'}
            label="Back to chats"
            onPress={handleBack}
          />
          <Pressable
            onPress={openContact}
            disabled={!conversation}
            accessibilityRole="button"
            accessibilityLabel={
              isGroup ? `View ${title} group details` : `View ${title}'s profile`
            }
            style={styles.contact}
          >
            <ChatAvatar
              name={title}
              uri={other?.avatarUrl}
              size={40}
              group={isGroup}
              board={conversation?.type === 'BOARD'}
            />
            <View style={styles.contactCopy}>
              <ThemedText numberOfLines={1} style={styles.contactName}>
                {title}
              </ThemedText>
              <ThemedText
                numberOfLines={1}
                style={[
                  styles.subtitle,
                  (online || typingIds.length > 0) && {
                    color: theme.chatAccent,
                  },
                ]}
                themeColor="textSecondary"
              >
                {subtitle}
              </ThemedText>
            </View>
          </Pressable>
          {conversation && (isGroup || other) ? (
            <IconButton
              icon="ellipsis-vertical"
              label="Chat options"
              onPress={() => {
                Keyboard.dismiss();
                setMenuOpen(true);
              }}
            />
          ) : null}
        </View>

        <View
          style={[styles.history, { backgroundColor: theme.chatBackground }]}
        >
          {convQuery.isPending ? (
            <LoadingSection for="chat" style={styles.loading} />
          ) : convQuery.isError && (!conversation || unavailable) ? (
            <ChatState
              error
              title={unavailable ? 'Chat unavailable' : 'Let’s reconnect'}
              description={
                unavailable
                  ? UI_MESSAGES.CHAT.UNAVAILABLE
                  : UI_MESSAGES.CHAT.MESSAGES_FAILED
              }
              action={unavailable ? 'Back to chats' : 'Try again'}
              onAction={
                unavailable ? handleBack : () => void convQuery.refetch()
              }
            />
          ) : (
            <FlatList
              ref={listRef}
              style={styles.messageList}
              data={newestFirst}
              inverted={newestFirst.length > 0}
              keyExtractor={(item) => String(item.id)}
              onViewableItemsChanged={onVisibleMessages}
              contentContainerStyle={styles.messageContent}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode={
                Platform.OS === 'ios' ? 'interactive' : 'on-drag'
              }
              maintainVisibleContentPosition={{
                minIndexForVisible: 0,
                autoscrollToTopThreshold: 100,
              }}
              onScroll={(event) => {
                nearBottomRef.current =
                  event.nativeEvent.contentOffset.y <= 120;
              }}
              scrollEventThrottle={16}
              onEndReachedThreshold={0.2}
              onEndReached={() => {
                if (
                  messagesQuery.hasNextPage &&
                  !messagesQuery.isFetchingNextPage
                )
                  void messagesQuery.fetchNextPage();
              }}
              ListFooterComponent={
                messagesQuery.isFetchingNextPage ? (
                  <LoadingSection for="chat" compact style={styles.loadingOlder} />
                ) : messagesQuery.hasNextPage ? (
                  <Pressable
                    onPress={() => void messagesQuery.fetchNextPage()}
                    style={styles.older}
                  >
                    <ThemedText
                      type="smallBold"
                      style={{ color: theme.chatAccent }}
                    >
                      Load earlier messages
                    </ThemedText>
                  </Pressable>
                ) : null
              }
              renderItem={({ item, index }) => {
                const previous = newestFirst[index + 1];
                const sameDay = Boolean(
                  previous &&
                  dateKey(previous.createdAt) === dateKey(item.createdAt),
                );
                const grouped = Boolean(
                  sameDay &&
                  previous?.senderId === item.senderId &&
                  new Date(item.createdAt).getTime() -
                    new Date(previous.createdAt).getTime() <
                    300_000,
                );
                const mine = item.senderId === myId;
                return (
                  <View>
                    {!sameDay ? (
                      <View style={styles.dayRow}>
                        <ThemedText
                          style={styles.day}
                          themeColor="textSecondary"
                        >
                          {messageDay(item.createdAt)}
                        </ThemedText>
                      </View>
                    ) : null}
                    <MessageBubble
                      conversationId={id}
                      message={item}
                      mine={mine}
                      grouped={grouped}
                      showSender={isGroup && !mine && !grouped}
                      senderName={
                        item.senderName ??
                        members.find(
                          (member) => member.userId === item.senderId,
                        )?.name ??
                        'Traveler'
                      }
                      reactions={reactionsQuery.data?.[String(item.id)]}
                      onReact={(emoji) =>
                        toggleReaction.mutate({
                          targetId: String(item.id),
                          emoji,
                        })
                      }
                      reacting={reactingId === String(item.id)}
                      onToggleReactions={() =>
                        setReactingId((current) =>
                          current === String(item.id) ? null : String(item.id),
                        )
                      }
                      onCloseReactions={() => setReactingId(null)}
                      onOpenBoard={(boardId) =>
                        router.push(`/board/${boardId}`)
                      }
                      onOpenUser={(userId) => router.push(`/user/${userId}`)}
                      onOpenPlace={(placeId) =>
                        router.push({ pathname: '/catalog', params: { place: placeId } })
                      }
                    />
                  </View>
                );
              }}
              ListEmptyComponent={
                messagesQuery.isPending ? (
                  <LoadingSection for="chat" style={styles.loading} />
                ) : messagesQuery.isError ? (
                  <ChatState
                    error
                    title="Messages didn’t load"
                    description={UI_MESSAGES.CHAT.MESSAGES_FAILED}
                    action="Try again"
                    onAction={() => void messagesQuery.refetch()}
                  />
                ) : (
                  <ChatState
                    title={`Say hello${!isGroup && other ? ` to ${other.name.split(' ')[0]}` : ''}`}
                    description="Share an idea, send a board, or start planning something worth remembering."
                  />
                )
              }
            />
          )}
        </View>

        {conversation && !unavailable ? (
          <View
            style={[
              styles.composer,
              {
                backgroundColor: theme.chatSurface,
                borderTopColor: theme.chatBorder,
                paddingBottom: keyboardVisible
                  ? 8
                  : Math.max(insets.bottom, 12),
              },
            ]}
          >
            {sendError || body.length > 2000 ? (
              <ThemedText
                accessibilityRole="alert"
                style={[styles.error, { color: theme.danger }]}
              >
                {body.length > 2000
                  ? UI_MESSAGES.CHAT.MESSAGE_TOO_LONG
                  : UI_MESSAGES.CHAT.SEND_FAILED}
              </ThemedText>
            ) : null}
            {attachment ? (
              <View
                style={[
                  styles.attachment,
                  {
                    backgroundColor: theme.chatMuted,
                    borderColor: theme.chatBorder,
                  },
                ]}
              >
                {attachment.kind === 'place' && attachment.imageUrl ? (
                  <Image
                    source={attachment.imageUrl}
                    style={styles.attachmentImage}
                    contentFit="cover"
                    transition={120}
                  />
                ) : (
                  <View
                    style={[
                      styles.attachmentIcon,
                      { backgroundColor: theme.chatSurface },
                    ]}
                  >
                    <Ionicons
                      name={attachment.kind === 'place' ? 'location-outline' : 'map-outline'}
                      size={20}
                      color={theme.chatAccent}
                    />
                  </View>
                )}
                <View style={styles.attachmentCopy}>
                  <ThemedText type="small" themeColor="textSecondary">
                    {attachment.kind === 'board' ? 'Sharing a board' : 'Sharing a place'}
                  </ThemedText>
                  <ThemedText type="smallBold" numberOfLines={1}>
                    {attachment.title}
                  </ThemedText>
                  {attachment.kind === 'place' && attachment.subtitle ? (
                    <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                      {attachment.subtitle}
                    </ThemedText>
                  ) : null}
                </View>
                <IconButton
                  icon="close"
                  label={attachment.kind === 'place' ? 'Remove place attachment' : 'Remove board attachment'}
                  disabled={sending}
                  onPress={() => setAttachment(null)}
                />
              </View>
            ) : null}
            {activeMention && myId && members.length > 1 ? (
              <View style={[styles.mentionPanel, { borderColor: theme.chatBorder, backgroundColor: theme.chatBackground }]}>
                <ThemedText type="smallBold" themeColor="textSecondary" style={styles.mentionLabel}>
                  {mentionMatches.length ? 'Mention a member' : 'No matching members'}
                </ThemedText>
                {mentionMatches.map((member) => (
                  <Pressable
                    key={member.userId}
                    accessibilityRole="button"
                    accessibilityLabel={`Mention ${member.name}`}
                    style={({ pressed }) => [styles.mentionRow, pressed && { backgroundColor: theme.chatMuted }]}
                    onPress={() => {
                      const next = selectDraftMention(input, activeMention, mentions, member);
                      if (next.value.length > 2000) return;
                      setInput(next.value);
                      setMentions(next.mentions);
                      setSelection({ start: next.cursor, end: next.cursor });
                      setRequestedCaret(next.cursor);
                      setSendError(false);
                      hapticFeedback('selection');
                      inputRef.current?.focus();
                    }}
                  >
                    <ChatAvatar name={member.name} uri={member.avatarUrl} size={32} />
                    <ThemedText type="smallBold" numberOfLines={1} style={styles.mentionName}>{member.name}</ThemedText>
                    <Ionicons name="arrow-up-outline" size={16} color={theme.chatAccent} />
                  </Pressable>
                ))}
              </View>
            ) : null}
            <View style={styles.inputRow}>
              <IconButton
                icon="add"
                label="Add to chat"
                color={theme.onPrimary}
                backgroundColor={theme.primary}
                disabled={sending}
                onPress={() => {
                  Keyboard.dismiss();
                  setPlusOpen(true);
                }}
              />
              <View
                style={[
                  styles.inputField,
                  {
                    backgroundColor: theme.chatSurface,
                    borderColor: theme.chatBorder,
                  },
                ]}
              >
                <ThemedInput
                  ref={inputRef}
                  accessibilityLabel="Message"
                  placeholder={UI_MESSAGES.CHAT.SAY_SOMETHING}
                  placeholderTextColor={theme.textSecondary}
                  style={[styles.input, { color: theme.text }]}
                  value={input}
                  multiline
                  maxLength={2000}
                  onFocus={() => setInputFocused(true)}
                  onBlur={() => {
                    setInputFocused(false);
                    setRequestedCaret(undefined);
                  }}
                  selection={requestedCaret === undefined ? undefined : { start: requestedCaret, end: requestedCaret }}
                  onSelectionChange={({ nativeEvent }) => {
                    const next = nativeEvent.selection;
                    if (requestedCaret !== undefined) {
                      if (next.start !== requestedCaret || next.end !== requestedCaret) return;
                      setRequestedCaret(undefined);
                    }
                    setSelection(next);
                  }}
                  onChangeText={(text) => {
                    setMentions((current) => updateDraftMentions(input, text, current, selection.start));
                    setRequestedCaret(undefined);
                    setInput(text);
                    if (sendError) setSendError(false);
                    const now = Date.now();
                    if (
                      text.trim() &&
                      now - typingSentAtRef.current > 2_500 &&
                      socketRef.current?.connected
                    ) {
                      typingSentAtRef.current = now;
                      socketRef.current.emit('message:typing', {
                        conversationId: id,
                      });
                    }
                  }}
                />
              </View>
              <IconButton
                icon="arrow-up"
                label="Send message"
                size={44}
                color={BRAND_COLORS.charcoal}
                backgroundColor={theme.accent}
                loading={sending}
                disabled={!canSend && !sending}
                onPress={() => void handleSend()}
              />
            </View>
          </View>
        ) : null}

        <BoardPickerModal
          visible={mentionOpen}
          heading="Share a board"
          boards={(myBoardsQuery.data ?? []).map((board) => ({
            id: board.id,
            title: board.title,
          }))}
          emptyText={UI_MESSAGES.CHAT.MENTION_EMPTY}
          loading={myBoardsQuery.isPending}
          error={myBoardsQuery.isError ? UI_MESSAGES.CHAT.BOARDS_FAILED : null}
          onRetry={() => void myBoardsQuery.refetch()}
          onClose={() => setMentionOpen(false)}
          onPick={(boardId) => {
            const board = myBoardsQuery.data?.find(
              (entry) => entry.id === boardId,
            );
            if (board) setAttachment({ kind: 'board', id: board.id, title: board.title });
            setMentionOpen(false);
          }}
        />
        {placePickerOpen && (
          <ChatPlacePickerSheet
            onClose={() => setPlacePickerOpen(false)}
            onPick={(place) => {
              const subtitle = [place.city?.name, place.category?.name]
                .filter(Boolean)
                .join(' · ');
              setAttachment({
                kind: 'place',
                id: place.id,
                title: place.name,
                subtitle,
                imageUrl: place.primaryImageUrl ?? null,
              });
              setPlacePickerOpen(false);
              Keyboard.dismiss();
            }}
          />
        )}
        <AppSheet visible={plusOpen} title="Add to chat" onClose={() => setPlusOpen(false)}>
          <View style={{ gap: Spacing.two }}>
            <PillButton
              variant="secondary"
              label={UI_MESSAGES.CHAT.SHARE_PLACE}
              leadingIcon={<Ionicons name="location-outline" size={18} color={theme.text} />}
              onPress={() => {
                setPlusOpen(false);
                setPlacePickerOpen(true);
              }}
            />
            <PillButton
              variant="secondary"
              label={UI_MESSAGES.CHAT.SHARE_BOARD}
              leadingIcon={<Ionicons name="map-outline" size={18} color={theme.text} />}
              onPress={() => {
                setPlusOpen(false);
                setMentionOpen(true);
              }}
            />
            {isGroup ? (
              <PillButton
                variant="secondary"
                label="Create poll"
                leadingIcon={<Ionicons name="stats-chart-outline" size={18} color={theme.text} />}
                onPress={() => {
                  setPlusOpen(false);
                  setPollOpen(true);
                }}
              />
            ) : null}
          </View>
        </AppSheet>
        <AppSheet visible={menuOpen} title="Chat options" onClose={() => setMenuOpen(false)}>
          <View style={{ gap: Spacing.two }}>
            {conversation && (isGroup || other) ? (
              <PillButton
                variant="secondary"
                label={isGroup ? 'View group details' : 'View profile'}
                leadingIcon={<Ionicons name={isGroup ? 'people-outline' : 'person-outline'} size={18} color={theme.text} />}
                onPress={() => {
                  setMenuOpen(false);
                  openContact();
                }}
              />
            ) : null}
            {conversation?.type === 'GROUP' && conversation.createdBy === myId && !unavailable ? (
              <PillButton
                variant="secondary"
                label="Invite group members"
                leadingIcon={<Ionicons name="person-add-outline" size={18} color={theme.text} />}
                onPress={() => {
                  setMenuOpen(false);
                  setInviteOpen(true);
                }}
              />
            ) : null}
          </View>
        </AppSheet>
        {pollOpen && isGroup && !unavailable && <CreateChatPollSheet conversationId={id} onClose={() => setPollOpen(false)} onCreated={(message) => {
          setLive((current) => ({ conversationId: id, items: mergeChatMessages(current.items, [message]) }));
        }} />}
        {inviteOpen && conversation?.type === 'GROUP' && !unavailable && <GroupInviteSheet conversationId={id} memberIds={members.map((member) => member.userId)} onClose={() => setInviteOpen(false)} />}
      </SafeAreaView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  keyboard: { flex: 1, minHeight: 0 },
  safe: {
    flex: 1,
    minHeight: 0,
    width: '100%',
    alignSelf: 'center',
    maxWidth: MaxContentWidth,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 58,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexShrink: 0,
  },
  contact: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 48,
  },
  contactCopy: { flex: 1, minWidth: 0, gap: 2 },
  contactName: { fontSize: 17, lineHeight: 23, fontWeight: '700' },
  subtitle: { fontSize: 12, lineHeight: 17, fontWeight: '400' },
  history: { flex: 1, minHeight: 0 },
  messageList: { flex: 1, minHeight: 0 },
  messageContent: {
    flexGrow: 1,
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 12,
  },
  dayRow: { alignItems: 'center', paddingTop: 14, paddingBottom: 6 },
  day: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
  },
  composer: {
    paddingTop: 8,
    paddingHorizontal: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    flexShrink: 0,
  },
  mentionPanel: { marginBottom: 4, padding: 4, borderWidth: StyleSheet.hairlineWidth, borderRadius: 20 },
  mentionLabel: { paddingHorizontal: 12, paddingVertical: 6 },
  mentionRow: { minHeight: 46, paddingHorizontal: 10, borderRadius: 14, gap: 10, flexDirection: 'row', alignItems: 'center' },
  mentionName: { flex: 1 },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  inputField: {
    flex: 1,
    minWidth: 0,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 1,
  },
  input: {
    minHeight: 42,
    maxHeight: 110,
    paddingTop: 9,
    paddingBottom: 9,
    fontSize: 16,
    lineHeight: 22,
    textAlignVertical: 'center',
  },
  attachment: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingLeft: 6,
    paddingRight: 6,
    paddingVertical: 6,
    marginBottom: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 14,
  },
  attachmentImage: { width: 40, height: 40, borderRadius: 9 },
  attachmentIcon: {
    width: 40,
    height: 40,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  attachmentCopy: { flex: 1, minWidth: 0, gap: 1 },
  error: {
    paddingHorizontal: 12,
    paddingBottom: 8,
    fontSize: 12,
    lineHeight: 18,
  },
  loading: { paddingVertical: 48 },
  loadingOlder: { paddingVertical: 16 },
  older: { alignItems: 'center', paddingVertical: 16 },
});
