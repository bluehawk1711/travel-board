import { useQuery } from '@tanstack/react-query';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avatar } from '@/components/avatar';
import { BoardMembersSheet } from '@/components/board/board-members-sheet';
import { BoardNotificationPreference } from '@/components/board/board-notification-preference';
import { ChatAvatar } from '@/components/chat/chat-avatar';
import { GroupInviteSheet } from '@/components/chat/chat-invitations';
import { ScreenHeader } from '@/components/premium/screen-header';
import { ThemedText } from '@/components/themed-text';
import { EmptySection } from '@/components/ui/empty-section';
import { LoadingSection } from '@/components/ui/loading-section';
import { PillButton } from '@/components/ui/pill-button';
import { SearchField } from '@/components/ui/search-field';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useLiveConversations } from '@/hooks/use-live-conversations';
import { api } from '@/lib/api';
import { useAuthStore } from '@/lib/auth-store';
import { conversationName } from '@/lib/chat-display';
import { queryKeys } from '@/lib/query-keys';
import { isUuid } from '@/lib/uuid';

export default function GroupDetailScreen() {
  const { id: routeId } = useLocalSearchParams<{ id?: string | string[] }>();
  const id = Array.isArray(routeId) ? routeId[0] : routeId;
  if (!isUuid(id)) return <Redirect href="/(tabs)/chat" />;
  return <GroupDetailContent id={id} />;
}

function GroupDetailContent({ id }: { id: string }) {
  const router = useRouter();
  const theme = useTheme();
  const viewer = useAuthStore((state) => state.user);
  useLiveConversations(viewer?.id);
  const [search, setSearch] = useState('');
  const [inviting, setInviting] = useState(false);
  const [managing, setManaging] = useState(false);
  const group = useQuery({
    queryKey: queryKeys.conversation(id),
    queryFn: () => api.getConversation(id),
    enabled: Boolean(id),
  });
  const conversation = group.data;
  const board = useQuery({
    queryKey: queryKeys.board(conversation?.boardId ?? ''),
    queryFn: () => api.getBoard(conversation!.boardId!),
    enabled: Boolean(managing && conversation?.boardId),
  });
  const back = () =>
    router.canGoBack()
      ? router.back()
      : router.replace({ pathname: '/chat/[id]', params: { id } });
  const title = conversation
    ? conversationName(conversation, viewer?.id)
    : 'Group details';
  const members = conversation?.members ?? [];
  const visible = members.filter((member) =>
    member.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()),
  );
  const isGroup = conversation && conversation.type !== 'DIRECT';

  return (
    <SafeAreaView
      edges={['top', 'left', 'right', 'bottom']}
      style={[styles.screen, { backgroundColor: theme.background }]}
    >
      <ScreenHeader title="Group details" onBack={back} />
      {group.isPending ? (
        <LoadingSection for="members" style={styles.content} />
      ) : group.isError ? (
        <EmptySection
          icon="people-outline"
          title="Group unavailable"
          description={group.error.message}
          action="Try again"
          onAction={() => void group.refetch()}
        />
      ) : !isGroup ? (
        <EmptySection
          icon="chatbubble-outline"
          title="Direct conversation"
          action="Open conversation"
          onAction={back}
        />
      ) : (
        <FlatList
          data={visible}
          keyExtractor={(member) => member.userId}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={group.isRefetching}
              onRefresh={() => void group.refetch()}
            />
          }
          ListHeaderComponent={
            <View style={styles.header}>
              <View style={styles.identity}>
                <ChatAvatar
                  name={title}
                  group
                  board={conversation.type === 'BOARD'}
                  size={84}
                />
                <ThemedText type="subtitle" style={styles.title}>
                  {title}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {members.length} members
                </ThemedText>
              </View>
              {conversation.boardId ? (
                <View style={styles.actions}>
                  <PillButton
                    label="Open connected board"
                    onPress={() =>
                      router.push({
                        pathname: '/board/[id]',
                        params: { id: conversation.boardId! },
                      })
                    }
                  />
                  <PillButton
                    variant="secondary"
                    label="Board access"
                    onPress={() => setManaging(true)}
                  />
                </View>
              ) : conversation.createdBy === viewer?.id ? (
                <PillButton
                  label="Invite members"
                  onPress={() => setInviting(true)}
                />
              ) : null}
              {conversation.boardId && viewer ? (
                <BoardNotificationPreference
                  boardId={conversation.boardId}
                  viewerId={viewer.id}
                />
              ) : null}
              <ThemedText type="smallBold" accessibilityRole="header">
                Members
              </ThemedText>
              <SearchField
                value={search}
                onChangeText={setSearch}
                placeholder="Find a member"
              />
            </View>
          }
          renderItem={({ item }) => (
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={`View ${item.name}'s profile`}
              onPress={() =>
                router.push({
                  pathname: '/user/[id]',
                  params: { id: item.userId },
                })
              }
              style={({ pressed }) => [
                styles.member,
                {
                  borderBottomColor: theme.borderSubtle,
                  opacity: pressed ? 0.7 : 1,
                },
              ]}
            >
              <Avatar name={item.name} uri={item.avatarUrl} size={44} />
              <View style={styles.memberName}>
                <ThemedText type="smallBold">
                  {item.name}
                  {item.userId === viewer?.id ? ' (you)' : ''}
                </ThemedText>
                {item.userId === conversation.createdBy ? (
                  <ThemedText type="small" themeColor="textSecondary">
                    Group creator
                  </ThemedText>
                ) : null}
              </View>
            </Pressable>
          )}
          ListEmptyComponent={
            <EmptySection icon="search-outline" title="No matching members" />
          }
        />
      )}
      {inviting && conversation?.type === 'GROUP' ? (
        <GroupInviteSheet
          conversationId={id}
          memberIds={members.map((member) => member.userId)}
          onClose={() => setInviting(false)}
        />
      ) : null}
      {managing && conversation?.boardId && board.data && viewer ? (
        <BoardMembersSheet
          boardId={conversation.boardId}
          creatorId={board.data.ownerId}
          viewerId={viewer.id}
          manage={board.data.role === 'OWNER' && !board.data.completedAt}
          onClose={() => setManaging(false)}
        />
      ) : null}
      {managing && board.isPending ? (
        <LoadingSection for="members" compact style={styles.content} />
      ) : null}
      {managing && board.isError ? (
        <EmptySection
          icon="people-outline"
          title="Board access unavailable"
          description={board.error.message}
          action="Try again"
          onAction={() => void board.refetch()}
        />
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.two },
  header: { gap: Spacing.three, paddingBottom: Spacing.two },
  identity: {
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.three,
  },
  title: { textAlign: 'center' },
  actions: { gap: Spacing.two },
  member: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.three,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  memberName: { flex: 1, gap: 2 },
});
