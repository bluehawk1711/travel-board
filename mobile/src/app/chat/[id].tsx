import { Ionicons } from '@/components/ui/brand-icons';
import { randomUUID } from 'expo-crypto';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type ViewToken,
} from 'react-native';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import type { Socket } from 'socket.io-client';
import { UI_MESSAGES } from '@travel-board/shared';

import {
  BoardPickerModal,
  type PickerBoard,
} from '@/components/board/board-picker-modal';
import { ChatAvatar } from '@/components/chat/chat-avatar';
import { ChatState } from '@/components/chat/chat-state';
import { MessageBubble } from '@/components/chat/message-bubble';
import { ThemedText } from '@/components/themed-text';
import { IconButton } from '@/components/ui/icon-button';
import { MaxContentWidth } from '@/constants/theme';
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
import { prepareImageForUpload } from '@/lib/image-upload';
import { getBoardSocket } from '@/lib/socket';
import type {
  ChatMessage,
  ConversationSummary,
  ReactionSummary,
} from '@/lib/types';

export default function ChatViewScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ConversationScreen key={id} id={id} />;
}

function ConversationScreen({ id }: { id: string }) {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const [input, setInput] = useState('');
  const [mentionOpen, setMentionOpen] = useState(false);
  const [attachment, setAttachment] = useState<PickerBoard | null>(null);
  const [photo, setPhoto] = useState<{ uri: string; name: string; type: string } | null>(null);
  const [photoPending, setPhotoPending] = useState(false);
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
  const lastAttempt = useRef<{ body: string; uri?: string; clientId: string } | null>(null);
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
  const other = members.find((member) => member.userId !== myId);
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
      router.push(`/user/${other.userId}`);
    else if (conversation.boardId)
      router.push(`/board/${conversation.boardId}`);
  };
  const body = attachment
    ? insertBoardMention(input, attachment).trim()
    : input.trim();
  const canSend =
    Boolean(body || photo) && body.length <= 2000 && Boolean(conversation) && !sending && !photoPending;
  const attachPhoto = async () => {
    Keyboard.dismiss();
    setPhotoPending(true);
    setSendError(false);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85 });
      if (result.canceled) return;
      const asset = result.assets[0];
      const resized = await prepareImageForUpload(asset);
      setPhoto(resized.uri === asset.uri
        ? { uri: asset.uri, name: asset.fileName ?? 'photo.jpg', type: asset.mimeType ?? 'image/jpeg' }
        : { uri: resized.uri, name: 'photo.jpg', type: 'image/jpeg' });
    } catch {
      setSendError(true);
    } finally {
      setPhotoPending(false);
    }
  };
  const handleSend = async () => {
    if (!canSend || sendingRef.current || !id) return;
    sendingRef.current = true;
    setSending(true);
    setSendError(false);
    try {
      const prior = lastAttempt.current;
      const clientId = prior?.body === body && prior?.uri === photo?.uri ? prior.clientId : randomUUID();
      lastAttempt.current = { body, uri: photo?.uri, clientId };
      const message = photo ? await api.sendChatImage(id, photo, body, clientId) : await api.sendMessage(id, body, clientId);
      setLive((current) => ({
        conversationId: id,
        items: mergeChatMessages(
          current.conversationId === id ? current.items : [],
          [message],
        ),
      }));
      setInput('');
      setAttachment(null);
      setPhoto(null);
      lastAttempt.current = null;
      nearBottomRef.current = true;
      listRef.current?.scrollToOffset({ offset: 0, animated: false });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.conversations(),
      });
    } catch {
      // Keep the draft and attachment intact so a failed send loses no work.
      setSendError(true);
    } finally {
      sendingRef.current = false;
      setSending(false);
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
            disabled={!conversation || (isGroup && !conversation.boardId)}
            accessibilityRole="button"
            accessibilityLabel={
              isGroup ? `Open ${title} board` : `View ${title}'s profile`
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
          {conversation?.boardId || (!isGroup && other) ? (
            <IconButton
              icon="information-circle-outline"
              label={isGroup ? 'View trip board' : 'View contact profile'}
              onPress={openContact}
              color={theme.chatAccent}
            />
          ) : null}
        </View>

        <View
          style={[styles.history, { backgroundColor: theme.chatBackground }]}
        >
          {convQuery.isPending ? (
            <ActivityIndicator
              style={styles.loading}
              color={theme.chatAccent}
            />
          ) : convQuery.isError && !conversation ? (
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
                  <ActivityIndicator
                    color={theme.chatAccent}
                    style={styles.loadingOlder}
                  />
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
                          style={[
                            styles.day,
                            { backgroundColor: theme.chatMuted },
                          ]}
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
                    />
                  </View>
                );
              }}
              ListEmptyComponent={
                messagesQuery.isPending ? (
                  <ActivityIndicator
                    color={theme.chatAccent}
                    style={styles.loading}
                  />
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

        {conversation ? (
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
                  { backgroundColor: theme.chatMuted },
                ]}
              >
                <Ionicons
                  name="map-outline"
                  size={21}
                  color={theme.chatAccent}
                />
                <View style={styles.attachmentCopy}>
                  <ThemedText type="small" themeColor="textSecondary">
                    Sharing a board
                  </ThemedText>
                  <ThemedText type="smallBold" numberOfLines={1}>
                    {attachment.title}
                  </ThemedText>
                </View>
                <IconButton
                  icon="close"
                  label="Remove board attachment"
                  disabled={sending}
                  onPress={() => setAttachment(null)}
                />
              </View>
            ) : null}
            {photo ? (
              <View style={[styles.attachment, { backgroundColor: theme.chatMuted }]}>
                <Image source={{ uri: photo.uri }} style={styles.photoPreview} contentFit="cover" accessibilityLabel="Photo preview" />
                <ThemedText type="smallBold" style={styles.attachmentCopy}>Photo</ThemedText>
                <IconButton icon="close" label="Remove photo" disabled={sending} onPress={() => setPhoto(null)} />
              </View>
            ) : null}
            <View style={styles.inputRow}>
              <IconButton
                icon="add"
                label="Share a travel board"
                color={theme.chatAccent}
                disabled={sending}
                onPress={() => {
                  Keyboard.dismiss();
                  setMentionOpen(true);
                }}
              />
              <IconButton icon="image-outline" label="Attach a photo" color={theme.chatAccent} disabled={sending} loading={photoPending} onPress={() => void attachPhoto()} />
              <View
                style={[
                  styles.inputField,
                  { backgroundColor: theme.chatMuted },
                ]}
              >
                <TextInput
                  ref={inputRef}
                  accessibilityLabel="Message"
                  placeholder="Message"
                  placeholderTextColor={theme.textSecondary}
                  style={[styles.input, { color: theme.text }]}
                  value={input}
                  multiline
                  maxLength={2000}
                  editable={!sending}
                  onChangeText={(text) => {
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
                icon="send"
                label="Send message"
                size={46}
                color={theme.chatOnAccent}
                backgroundColor={theme.chatAccent}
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
            if (board) setAttachment({ id: board.id, title: board.title });
            setMentionOpen(false);
          }}
        />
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
    minHeight: 68,
    paddingHorizontal: 8,
    paddingVertical: 8,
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
  contactName: { fontSize: 16, lineHeight: 22, fontWeight: '700' },
  subtitle: { fontSize: 12, lineHeight: 17, fontWeight: '400' },
  history: { flex: 1, minHeight: 0 },
  messageList: { flex: 1, minHeight: 0 },
  messageContent: {
    flexGrow: 1,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 20,
  },
  dayRow: { alignItems: 'center', paddingTop: 16, paddingBottom: 8 },
  day: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    overflow: 'hidden',
    borderRadius: 10,
    fontSize: 11,
    lineHeight: 16,
    fontWeight: '500',
  },
  composer: {
    paddingTop: 8,
    paddingHorizontal: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    flexShrink: 0,
  },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 4 },
  inputField: {
    flex: 1,
    minWidth: 0,
    borderRadius: 24,
    paddingHorizontal: 16,
    paddingVertical: 1,
  },
  input: {
    minHeight: 44,
    maxHeight: 120,
    paddingTop: 11,
    paddingBottom: 11,
    fontSize: 16,
    lineHeight: 22,
    textAlignVertical: 'center',
  },
  attachment: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingLeft: 16,
    paddingVertical: 4,
    marginHorizontal: 4,
    marginBottom: 8,
    borderRadius: 16,
  },
  attachmentCopy: { flex: 1, minWidth: 0, gap: 2 },
  photoPreview: { width: 36, height: 36, borderRadius: 6 },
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
