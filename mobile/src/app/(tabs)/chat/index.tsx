import { Ionicons } from '@/components/ui/brand-icons';
import { FlashList } from '@shopify/flash-list';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { UI_MESSAGES } from '@travel-board/shared';

import { Avatar } from '@/components/avatar';
import { ChatAvatar } from '@/components/chat/chat-avatar';
import { ChatState } from '@/components/chat/chat-state';
import { NewChatModal } from '@/components/chat/new-chat-modal';
import { ThemedText } from '@/components/themed-text';
import { IconButton } from '@/components/ui/icon-button';
import { SearchField } from '@/components/ui/search-field';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useLiveConversations } from '@/hooks/use-live-conversations';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import {
  conversationName,
  conversationTime,
  messagePreview,
} from '@/lib/chat-display';
import { queryKeys } from '@/lib/query-keys';

type Filter = 'all' | 'unread' | 'groups';

export default function ChatListScreen() {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [newChatOpen, setNewChatOpen] = useState(false);
  const query = useQuery({
    queryKey: queryKeys.conversations(),
    queryFn: api.getConversations,
  });
  const meQuery = useQuery({ queryKey: queryKeys.me(), queryFn: api.me });
  const me = meQuery.data?.user;
  useLiveConversations(me?.id);

  const conversations = useMemo(() => query.data ?? [], [query.data]);
  const otherUserIds = useMemo(
    () =>
      [
        ...new Set(
          conversations.flatMap((conversation) =>
            conversation.members
              .filter((member) => member.userId !== me?.id)
              .map((member) => member.userId),
          ),
        ),
      ].sort(),
    [conversations, me?.id],
  );
  const presenceQuery = useQuery({
    queryKey: queryKeys.presence(otherUserIds.join(',')),
    queryFn: () => api.getPresence(otherUserIds),
    enabled: otherUserIds.length > 0,
    refetchInterval: 30_000,
  });
  const presence = presenceQuery.data ?? {};
  const onlineContacts = useMemo(() => {
    const people = new Map<
      string,
      {
        userId: string;
        name: string;
        avatarUrl: string | null;
        conversationId: string;
      }
    >();
    for (const conversation of conversations) {
      if (conversation.type !== 'DIRECT') continue;
      const other = conversation.members.find(
        (member) => member.userId !== me?.id,
      );
      if (other && presenceQuery.data?.[other.userId])
        people.set(other.userId, { ...other, conversationId: conversation.id });
    }
    return [...people.values()].slice(0, 10);
  }, [conversations, me?.id, presenceQuery.data]);

  const unread = conversations.filter(
    (conversation) => (conversation.unreadCount ?? 0) > 0,
  ).length;
  const filtered = useMemo(
    () =>
      conversations.filter((conversation) => {
        if (filter === 'unread' && !conversation.unreadCount) return false;
        if (filter === 'groups' && conversation.type === 'DIRECT') return false;
        const term = search.trim().toLowerCase();
        return (
          !term ||
          `${conversationName(conversation, me?.id)} ${conversation.members.map((member) => member.name).join(' ')} ${messagePreview(conversation.lastMessage?.body ?? '')}`
            .toLowerCase()
            .includes(term)
        );
      }),
    [conversations, filter, search, me?.id],
  );

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: theme.chatSurface }]}
      edges={['top', 'left', 'right']}
    >
      <View style={styles.header}>
        <View style={styles.headerCopy}>
          <ThemedText style={styles.title}>Chats</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Good trips start with a conversation.
          </ThemedText>
        </View>
        <IconButton
          icon="add"
          label="New chat"
          onPress={() => setNewChatOpen(true)}
          size={46}
          backgroundColor={theme.chatAccent}
          color={theme.chatOnAccent}
        />
      </View>

      <View style={styles.search}>
        <SearchField
          value={search}
          onChangeText={setSearch}
          placeholder="Search chats"
        />
      </View>

      <View style={styles.filters}>
        {(
          [
            { key: 'all', label: 'All' },
            { key: 'unread', label: 'Unread', count: unread },
            { key: 'groups', label: 'Groups' },
          ] as const
        ).map((item) => {
          const active = filter === item.key;
          return (
            <Pressable
              key={item.key}
              onPress={() => setFilter(item.key)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              style={({ pressed }) => [
                styles.filter,
                {
                  backgroundColor: active
                    ? theme.chatOutgoing
                    : theme.chatMuted,
                },
                pressed && styles.pressed,
              ]}
            >
              <ThemedText
                type="smallBold"
                style={{
                  color: active ? theme.chatAccent : theme.textSecondary,
                }}
              >
                {item.label}
              </ThemedText>
              {'count' in item && item.count > 0 ? (
                <ThemedText
                  type="smallBold"
                  style={{ color: theme.chatAccent }}
                >
                  {item.count}
                </ThemedText>
              ) : null}
            </Pressable>
          );
        })}
      </View>

      <View style={styles.list}>
        <FlashList
          data={filtered}
          keyExtractor={(item) => item.id}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          onRefresh={() => void query.refetch()}
          refreshing={query.isRefetching}
          contentContainerStyle={{
            paddingBottom: Math.max(BottomTabInset, insets.bottom + 100),
          }}
          ListHeaderComponent={
            onlineContacts.length > 0 && !search && filter === 'all' ? (
              <View style={styles.onlineSection}>
                <ThemedText
                  type="smallBold"
                  themeColor="textSecondary"
                  style={styles.sectionLabel}
                >
                  AROUND NOW
                </ThemedText>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.onlineList}
                >
                  {onlineContacts.map((person) => (
                    <Pressable
                      key={person.userId}
                      onPress={() =>
                        router.push(`/chat/${person.conversationId}`)
                      }
                      accessibilityLabel={`Chat with ${person.name}, online`}
                      style={styles.onlinePerson}
                    >
                      <Avatar
                        uri={person.avatarUrl}
                        name={person.name}
                        size={54}
                        online
                      />
                      <ThemedText
                        type="small"
                        numberOfLines={1}
                        style={styles.onlineName}
                      >
                        {person.name.split(' ')[0]}
                      </ThemedText>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            ) : null
          }
          renderItem={({ item: conversation }) => {
            const other = conversation.members.find(
              (member) => member.userId !== me?.id,
            );
            const name = conversationName(conversation, me?.id);
            const isGroup = conversation.type !== 'DIRECT';
            const count = conversation.unreadCount ?? 0;
            const mine = conversation.lastMessage?.senderId === me?.id;
            const sender =
              isGroup && conversation.lastMessage
                ? conversation.members
                    .find(
                      (member) =>
                        member.userId === conversation.lastMessage?.senderId,
                    )
                    ?.name.split(' ')[0]
                : null;
            return (
              <Pressable
                onPress={() => router.push(`/chat/${conversation.id}`)}
                accessibilityRole="button"
                accessibilityLabel={`${name}${count ? `, ${count} unread messages` : ''}`}
                style={({ pressed }) => [
                  styles.row,
                  pressed && { backgroundColor: theme.chatMuted },
                ]}
              >
                <ChatAvatar
                  name={name}
                  uri={other?.avatarUrl}
                  group={isGroup}
                  board={conversation.type === 'BOARD'}
                  online={!isGroup && Boolean(other && presence[other.userId])}
                  size={56}
                />
                <View
                  style={[
                    styles.rowContent,
                    { borderBottomColor: theme.chatBorder },
                  ]}
                >
                  <View style={styles.rowTop}>
                    <ThemedText numberOfLines={1} style={styles.name}>
                      {name}
                    </ThemedText>
                    <ThemedText
                      style={[
                        styles.time,
                        {
                          color: count ? theme.chatAccent : theme.textSecondary,
                        },
                      ]}
                    >
                      {conversationTime(conversation.lastMessage?.createdAt)}
                    </ThemedText>
                  </View>
                  <View style={styles.previewRow}>
                    {mine ? (
                      <Ionicons
                        name="checkmark"
                        size={16}
                        color={theme.textSecondary}
                      />
                    ) : null}
                    <ThemedText
                      numberOfLines={1}
                      style={[
                        styles.preview,
                        count > 0 && { color: theme.text },
                      ]}
                      themeColor="textSecondary"
                    >
                      {conversation.lastMessage
                        ? `${isGroup ? `${mine ? 'You' : (sender ?? 'Traveler')}: ` : ''}${messagePreview(conversation.lastMessage.body) || (conversation.lastMessage.hasImage ? 'Photo' : '')}`
                        : isGroup
                          ? `${conversation.members.length} members · Plan together`
                          : 'Say hello and start planning'}
                    </ThemedText>
                    {count > 0 ? (
                      <View
                        style={[
                          styles.badge,
                          { backgroundColor: theme.chatAccent },
                        ]}
                      >
                        <ThemedText
                          style={[
                            styles.badgeText,
                            { color: theme.chatOnAccent },
                          ]}
                        >
                          {count > 99 ? '99+' : count}
                        </ThemedText>
                      </View>
                    ) : conversation.type === 'BOARD' ? (
                      <Ionicons
                        name="map-outline"
                        size={15}
                        color={theme.textSecondary}
                      />
                    ) : null}
                  </View>
                </View>
              </Pressable>
            );
          }}
          ListEmptyComponent={
            query.isPending ? (
              <ActivityIndicator
                color={theme.chatAccent}
                style={styles.loading}
              />
            ) : query.isError ? (
              <ChatState
                error
                title="Let’s reconnect"
                description={UI_MESSAGES.CHAT.LOAD_FAILED}
                action="Try again"
                onAction={() => void query.refetch()}
              />
            ) : search || filter !== 'all' ? (
              <ChatState
                title={
                  filter === 'unread' && !search
                    ? 'You’re all caught up'
                    : 'No chats here yet'
                }
                description={
                  search
                    ? 'Try a different name or message. To find someone new, start a new chat.'
                    : 'Choose All to see your conversations, or start a new one.'
                }
                action="Show all chats"
                onAction={() => {
                  setSearch('');
                  setFilter('all');
                }}
              />
            ) : (
              <ChatState
                title="A little hello goes a long way"
                description="Message a fellow traveler, share a board, and make your next trip happen."
                action="Start a new chat"
                onAction={() => setNewChatOpen(true)}
              />
            )
          }
        />
      </View>
      {newChatOpen ? (
        <NewChatModal
          myId={me?.id}
          conversations={conversations}
          onClose={() => setNewChatOpen(false)}
        />
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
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
    gap: 16,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 20,
  },
  headerCopy: { flex: 1, minWidth: 0, gap: 4 },
  title: {
    fontSize: 32,
    lineHeight: 40,
    letterSpacing: -0.8,
    fontWeight: '700',
  },
  search: { paddingHorizontal: 20 },
  filters: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 12,
  },
  filter: {
    minHeight: 40,
    paddingHorizontal: 16,
    borderRadius: 22,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  list: { flex: 1, minHeight: 0 },
  onlineSection: { paddingTop: 8, paddingBottom: 16 },
  sectionLabel: {
    paddingHorizontal: 20,
    fontSize: 10,
    letterSpacing: 1.2,
    marginBottom: 16,
  },
  onlineList: { paddingHorizontal: 20, gap: 16 },
  onlinePerson: { alignItems: 'center', gap: 8, width: 60 },
  onlineName: { fontSize: 12, maxWidth: 64 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingLeft: 20,
    paddingRight: 20,
    minHeight: 88,
  },
  rowContent: {
    flex: 1,
    minWidth: 0,
    gap: 6,
    justifyContent: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: 88,
    paddingVertical: 16,
  },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: {
    flex: 1,
    minWidth: 0,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '700',
  },
  time: { fontSize: 11, lineHeight: 16 },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 22,
  },
  preview: { flex: 1, fontSize: 14, lineHeight: 20, fontWeight: '400' },
  badge: {
    minWidth: 21,
    height: 21,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    marginLeft: 8,
  },
  badgeText: { fontSize: 11, lineHeight: 16, fontWeight: '700' },
  pressed: { opacity: 0.7 },
  loading: { paddingVertical: Spacing.six },
});
