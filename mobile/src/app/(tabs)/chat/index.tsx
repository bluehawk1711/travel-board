import { FlashList } from '@shopify/flash-list';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { BRAND_COLORS, EXPERIENCE_THEMES, UI_MESSAGES } from '@travel-board/shared';

import { ChatAvatar } from '@/components/chat/chat-avatar';
import { ChatInvitations } from '@/components/chat/chat-invitations';
import { ChatState } from '@/components/chat/chat-state';
import { NewChatModal } from '@/components/chat/new-chat-modal';
import { ThemedText } from '@/components/themed-text';
import { IconButton } from '@/components/ui/icon-button';
import { Chip } from '@/components/ui/pill-button';
import { SearchField } from '@/components/ui/search-field';
import { LoadingSection } from '@/components/ui/loading-section';
import { BottomTabInset, MaxContentWidth } from '@/constants/theme';
import { useLiveConversations } from '@/hooks/use-live-conversations';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import { conversationName, conversationTime, messagePreview } from '@/lib/chat-display';
import { queryKeys } from '@/lib/query-keys';
import type { ConversationSummary, MyBoard } from '@/lib/types';

type Filter = 'all' | 'board' | 'direct' | 'unread';
const FILTERS: readonly { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'board', label: 'Board chats' },
  { value: 'direct', label: 'Direct' },
  { value: 'unread', label: 'Unread' },
];

export default function ChatListScreen() {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [newChatOpen, setNewChatOpen] = useState(false);
  const query = useQuery({ queryKey: queryKeys.conversations(), queryFn: api.getConversations });
  const meQuery = useQuery({ queryKey: queryKeys.me(), queryFn: api.me });
  const boardsQuery = useQuery({ queryKey: queryKeys.boards.mine(), queryFn: api.getMyBoards });
  const me = meQuery.data?.user;
  useLiveConversations(me?.id);

  const conversations = useMemo(() => query.data ?? [], [query.data]);
  const boards = useMemo(() => new Map((boardsQuery.data ?? []).map((board) => [board.id, board])), [boardsQuery.data]);
  const unread = conversations.filter((conversation) => (conversation.unreadCount ?? 0) > 0).length;
  const filteredEntries = useMemo(() => {
    const term = search.trim().toLowerCase();
    const matches = conversations.filter((conversation) => {
      if (filter === 'unread' && !conversation.unreadCount) return false;
      if (filter === 'board' && conversation.type !== 'BOARD') return false;
      if (filter === 'direct' && conversation.type !== 'DIRECT') return false;
      return !term || `${conversationName(conversation, me?.id)} ${conversation.members.map((member) => member.name).join(' ')} ${messagePreview(conversation.lastMessage?.body ?? '')}`
        .toLowerCase()
        .includes(term);
    });

    const sections: { type: ConversationSummary['type']; title: string }[] = filter === 'board'
      ? [{ type: 'BOARD', title: 'BOARD CONVERSATIONS' }]
      : filter === 'direct'
        ? [{ type: 'DIRECT', title: 'DIRECT MESSAGES' }]
        : [
            { type: 'BOARD', title: 'BOARD CONVERSATIONS' },
            { type: 'GROUP', title: 'GROUP CHATS' },
            { type: 'DIRECT', title: 'DIRECT MESSAGES' },
          ];

    return sections.flatMap(({ type, title }) => {
      const rows = matches.filter((conversation) => conversation.type === type);
      if (!rows.length) return [];
      return [
        { kind: 'section' as const, id: `section-${type}`, title, count: rows.length },
        ...rows.map((conversation) => ({ kind: 'conversation' as const, id: conversation.id, conversation })),
      ];
    });
  }, [conversations, filter, me?.id, search]);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.chatBackground }]} edges={['top', 'left', 'right']}>
      <View style={styles.list}>
        <FlashList
          data={filteredEntries}
          keyExtractor={(item) => item.id}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          onRefresh={() => void query.refetch()}
          refreshing={query.isRefetching}
          contentContainerStyle={{ paddingBottom: Math.max(BottomTabInset, insets.bottom + 100) }}
          // Title, search and filters live in the list header so the rows start
          // directly beneath them: no column spacing can open up between them.
          ListHeaderComponent={(
            <View style={styles.listHeader}>
              <View style={styles.header}>
                <ThemedText style={styles.title} accessibilityRole="header">Chats</ThemedText>
                <View style={styles.headerActions}>
                  <ChatInvitations />
                  <IconButton
                    icon="add"
                    label="New chat"
                    onPress={() => setNewChatOpen(true)}
                    size={42}
                    backgroundColor={theme.accent}
                    color={BRAND_COLORS.charcoal}
                  />
                </View>
              </View>

              <View style={styles.search}>
                <SearchField value={search} onChangeText={setSearch} placeholder="Search boards, friends or messages" />
              </View>

              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
                {FILTERS.map((option) => (
                  <Chip
                    key={option.value}
                    label={option.value === 'unread' && unread ? `Unread ${unread}` : option.label}
                    active={filter === option.value}
                    accent={theme.accent}
                    onAccent={BRAND_COLORS.charcoal}
                    onPress={() => setFilter(option.value)}
                  />
                ))}
              </ScrollView>
            </View>
          )}
          renderItem={({ item }) => {
            if (item.kind === 'section') {
              return (
                <View style={styles.sectionHeader}>
                  <ThemedText type="smallBold" themeColor="textSecondary" style={styles.sectionLabel}>
                    {item.title}
                  </ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">{item.count} active</ThemedText>
                </View>
              );
            }

            const conversation = item.conversation;
            const board = conversation.boardId ? boards.get(conversation.boardId) : undefined;
            return (
              <ConversationRow
                conversation={conversation}
                board={board}
                myId={me?.id}
                onPress={() => router.push(`/chat/${conversation.id}`)}
              />
            );
          }}
          ListEmptyComponent={
            query.isPending ? (
              <LoadingSection for="chats" />
            ) : query.isError ? (
              <ChatState error title="Let’s reconnect" description={UI_MESSAGES.CHAT.LOAD_FAILED} action="Try again" onAction={() => void query.refetch()} />
            ) : search || filter !== 'all' ? (
              <ChatState
                title={filter === 'unread' && !search ? 'You’re all caught up' : 'No conversations here yet'}
                description={search ? 'Try a different name or message.' : 'Choose All to see your conversations, or start a new one.'}
                action="Show all chats"
                onAction={() => { setSearch(''); setFilter('all'); }}
              />
            ) : (
              <ChatState title="A little hello goes a long way" description="Message a fellow traveler, share a board, and make your next trip happen." action="Start a new chat" onAction={() => setNewChatOpen(true)} />
            )
          }
        />
      </View>

      {newChatOpen ? (
        <NewChatModal myId={me?.id} conversations={conversations} onClose={() => setNewChatOpen(false)} />
      ) : null}
    </SafeAreaView>
  );
}

function ConversationRow({
  conversation,
  board,
  myId,
  onPress,
}: {
  conversation: ConversationSummary;
  board?: MyBoard;
  myId?: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  const unread = conversation.unreadCount ?? 0;
  const isDirect = conversation.type === 'DIRECT';
  const other = conversation.members.find((member) => member.userId !== myId);
  const title = board?.title ?? conversationName(conversation, myId);
  const mine = conversation.lastMessage?.senderId === myId;
  const sender = conversation.members.find((member) => member.userId === conversation.lastMessage?.senderId)?.name.split(' ')[0];
  const experienceType = board?.experienceType;
  const subtitle = conversation.lastMessage
    ? `${!isDirect ? `${mine ? 'You' : sender ?? 'Traveler'}: ` : ''}${messagePreview(conversation.lastMessage.body) || (conversation.lastMessage.hasImage ? 'Photo' : '')}`
    : isDirect ? 'Say hello and start planning' : `${conversation.members.length} members · Plan together`;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}${unread ? `, ${unread} unread messages` : ''}`}
      style={({ pressed }) => [
        styles.row,
        { borderBottomColor: theme.chatBorder },
        pressed && { backgroundColor: theme.chatMuted },
      ]}
    >
      <ChatAvatar
        name={title}
        uri={isDirect ? other?.avatarUrl : board?.coverImageUrl}
        group={!isDirect}
        board={conversation.type === 'BOARD'}
        size={52}
      />
      <View style={styles.rowContent}>
        <View style={styles.rowTop}>
          <ThemedText numberOfLines={1} style={styles.name}>{title}</ThemedText>
          {experienceType && conversation.type === 'BOARD' ? (
            <ThemedText type="small" style={[styles.kind, { color: theme.textSecondary }]}>
              {EXPERIENCE_THEMES[experienceType].label}
            </ThemedText>
          ) : null}
          <ThemedText style={[styles.time, unread > 0 && { color: theme.accent }]}>
            {conversationTime(conversation.lastMessage?.createdAt)}
          </ThemedText>
        </View>
        <View style={styles.previewRow}>
          {mine ? <ThemedText type="smallBold" style={{ color: theme.textSecondary }}>✓</ThemedText> : null}
          <ThemedText
            numberOfLines={1}
            style={[
              styles.preview,
              unread > 0 && { color: theme.text, fontWeight: '600' },
            ]}
            themeColor="textSecondary"
          >
            {subtitle}
          </ThemedText>
          {unread > 0 ? (
            <View style={[styles.unreadBadge, { backgroundColor: theme.accent }]}>
              <ThemedText style={[styles.unreadCount, { color: BRAND_COLORS.charcoal }]}>
                {unread > 99 ? '99+' : unread}
              </ThemedText>
            </View>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, minHeight: 0, width: '100%', alignSelf: 'center', maxWidth: MaxContentWidth },
  list: { flex: 1, minHeight: 0 },
  listHeader: { gap: 6, paddingBottom: 4 },
  header: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 8, paddingBottom: 2 },
  title: { fontSize: 26, lineHeight: 32, letterSpacing: -0.6, fontWeight: '800' },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  search: { paddingHorizontal: 16 },
  filters: { alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 4 },
  sectionHeader: { minHeight: 26, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4 },
  sectionLabel: { fontSize: 11, letterSpacing: 0.9 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 72, paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  rowContent: { flex: 1, minWidth: 0, gap: 3 },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  name: { flexShrink: 1, minWidth: 0, fontSize: 16, lineHeight: 21, fontWeight: '700' },
  kind: { fontSize: 10, lineHeight: 15 },
  time: { marginLeft: 'auto', fontSize: 11, lineHeight: 15, fontWeight: '500' },
  previewRow: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 20 },
  preview: { flex: 1, fontSize: 13, lineHeight: 18 },
  unreadBadge: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  unreadCount: { fontSize: 11, lineHeight: 14, fontWeight: '700' },
});
