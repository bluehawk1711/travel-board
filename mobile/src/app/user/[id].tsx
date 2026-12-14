import { LoadingSection } from '@/components/ui/loading-section';
import { Ionicons } from '@/components/ui/brand-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FlashList } from '@shopify/flash-list';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { BoardCard, type BoardCardModel } from '@/components/board-card';
import { PillButton } from '@/components/ui/pill-button';
import { IconButton } from '@/components/ui/icon-button';
import { ScreenHeader } from '@/components/premium/screen-header';
import { ThemedText } from '@/components/themed-text';
import { BottomTabInset, MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, ApiError } from '@/lib/api';
import type { FollowRequestUser, PublicProfile, SearchUser, UserBoardFeedItem } from '@/lib/types';
import { queryKeys } from '@/lib/query-keys';
import { useToastStore } from '@/lib/toast-store';
import { useAuthStore } from '@/lib/auth-store';
import { UI_MESSAGES } from '@travel-board/shared';
import { UserReportSheet } from '@/components/profile/user-report-sheet';
import { ProfileMasthead } from '@/components/profile/profile-masthead';
import { hapticFeedback } from '@/lib/haptics';

function toCardModel(board: UserBoardFeedItem): BoardCardModel {
  return {
    id: board.id,
    coverImageUrl: board.coverImageUrl,
    title: board.title,
    destination: board.destination,
    badge:
      board.category?.name ??
      (board.boardType === 'ITINERARY' ? 'Itinerary' : null),
    owner: null,
    meta: `${board.itemCount} ${board.itemCount === 1 ? 'item' : 'items'} · ♥ ${board.likeCount}`,
  };
}

type Tab = 'boards' | 'followers' | 'following' | 'requests';

const TABS: { key: Tab; label: string }[] = [
  { key: 'boards', label: 'Boards' },
  { key: 'followers', label: 'Followers' },
  { key: 'following', label: 'Following' },
  { key: 'requests', label: 'Requests' },
];

function UserRow({
  user,
  onPress,
  onRemove,
  removeDisabled = false,
}: {
  user: SearchUser;
  onPress?: () => void;
  onRemove?: () => void;
  removeDisabled?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.userRow,
        { borderColor: theme.borderSubtle, backgroundColor: pressed ? theme.backgroundElement : theme.surfaceCard },
      ]}
    >
      <Avatar uri={user.avatarUrl} name={user.name} size={44} />
      <View style={styles.userInfo}>
        <ThemedText type="smallBold">{user.name}</ThemedText>
      </View>
      {onRemove ? (
        <PillButton
          label="Remove"
          variant="secondary"
          compact
          disabled={removeDisabled}
          onPress={onRemove}
        />
      ) : (
        <Ionicons name="chevron-forward" size={16} color={theme.textSecondary} />
      )}
    </Pressable>
  );
}

/** Premium profile header: tinted hero band, ringed avatar, stats, actions, tabs. */
function ProfileHeader({ profile, cover, tab, onTab, onFollow, onChat, onBlock, onUnblock, onReport, canModerate }: {
  profile: PublicProfile; cover?: string | null; tab: Tab; onTab: (t: Tab) => void; onFollow: () => void; onChat: () => void; onBlock: () => void; onUnblock: () => void; onReport: () => void; canModerate: boolean;
}) {
  const theme = useTheme();
  const tabs = profile.isMe
    ? TABS
    : profile.canViewContent
      ? TABS.filter((item) => item.key !== 'requests')
      : TABS.filter((item) => item.key === 'boards');
  const following = Boolean(profile.isFollowing);
  const requested = profile.followRequestPending;
  const followLabel = following
    ? 'Following'
    : requested
      ? 'Requested'
      : profile.isPrivateProfile
        ? 'Request to follow'
        : 'Follow';
  return (
    <View style={styles.headerWrap}>
      <ProfileMasthead
        name={profile.name}
        avatar={profile.avatarUrl}
        cover={profile.canViewContent ? cover : null}
        bio={profile.canViewContent ? profile.bio : null}
        actions={!profile.isMe && profile.blockedByMe && canModerate ? (
            <PillButton label={UI_MESSAGES.SOCIAL.UNBLOCK} variant="secondary" onPress={onUnblock} />
          ) : !profile.isMe ? (
            <>
              <PillButton label={followLabel} variant={following || requested ? 'secondary' : 'primary'} onPress={onFollow} />
              <IconButton icon="chatbox-outline" label="Message" backgroundColor={theme.backgroundElement} onPress={onChat} />
              {canModerate ? <IconButton icon="flag-outline" label={UI_MESSAGES.SOCIAL.REPORT_USER} backgroundColor={theme.backgroundElement} onPress={onReport} /> : null}
              {canModerate ? <IconButton icon="ban-outline" label={UI_MESSAGES.SOCIAL.BLOCK} backgroundColor={theme.backgroundElement} onPress={onBlock} /> : null}
            </>
          ) : undefined}
      />
          {profile.canViewContent ? <View style={styles.statsRow}>
            {([{ label: 'Following', value: profile.followingCount, tab: 'following' }, { label: 'Followers', value: profile.followerCount, tab: 'followers' }] as const).map((item) => (
              <Pressable accessibilityRole="button" key={item.label} onPress={() => onTab(item.tab)} style={styles.statCard}>
                <ThemedText type="smallBold" style={styles.statValue}>{item.value ?? 0}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">{item.label}</ThemedText>
              </Pressable>
            ))}
          </View> : null}
        <View style={[styles.segment, { backgroundColor: theme.backgroundElement }]}>
          {tabs.map((item) => (
            <Pressable key={item.key} accessibilityRole="tab" accessibilityState={{ selected: tab === item.key }} onPress={() => {
              if (tab !== item.key) hapticFeedback('selection');
              onTab(item.key);
            }} style={[styles.segmentItem, tab === item.key && { backgroundColor: theme.primaryContainer }]}>
              <ThemedText type="smallBold" themeColor={tab === item.key ? 'primaryDark' : 'textSecondary'}>{item.label}</ThemedText>
            </Pressable>
          ))}
        </View>
    </View>
  );
}

export default function UserProfileScreen() {
  const theme = useTheme();
  const router = useRouter();
  const queryClient = useQueryClient();
  const showToast = useToastStore((state) => state.showToast);
  const viewerId = useAuthStore((state) => state.user?.id);
  const authStatus = useAuthStore((state) => state.status);
  const { id, tab: requestedTab } = useLocalSearchParams<{ id: string; tab?: string }>();
  const [tab, setTab] = useState<Tab>(() =>
    requestedTab === 'followers' || requestedTab === 'following' || requestedTab === 'requests'
      ? requestedTab
      : 'boards',
  );
  const [reportOpen, setReportOpen] = useState(false);

  const profileQuery = useQuery({
    queryKey: queryKeys.profile(id ?? '', viewerId),
    queryFn: () => api.getProfile(id ?? ''),
    enabled: Boolean(id) && authStatus !== 'loading',
  });

  const boardsQuery = useQuery({
    queryKey: queryKeys.userBoards(id ?? '', viewerId),
    queryFn: () => api.getUserBoards(id ?? '', 50, 0),
    enabled: Boolean(id) && Boolean(profileQuery.data?.canViewContent) && tab === 'boards',
  });

  const followersQuery = useQuery({
    queryKey: queryKeys.followers(id, viewerId),
    queryFn: () => api.getUserFollowers(id ?? ''),
    enabled: Boolean(id) && Boolean(profileQuery.data?.canViewContent) && tab === 'followers',
  });

  const followingQuery = useQuery({
    queryKey: queryKeys.following(id, viewerId),
    queryFn: () => api.getUserFollowing(id ?? ''),
    enabled: Boolean(id) && Boolean(profileQuery.data?.canViewContent) && tab === 'following',
  });

  const requestsQuery = useQuery({
    queryKey: queryKeys.myFollowRequests(viewerId),
    queryFn: api.getMyFollowRequests,
    enabled: Boolean(profileQuery.data?.isMe) && tab === 'requests',
  });

  const requestMutation = useMutation({
    mutationFn: ({ requesterId, accept }: { requesterId: string; accept: boolean }) =>
      api.respondToFollowRequest(requesterId, accept),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.myFollowRequests(viewerId) });
      await queryClient.invalidateQueries({ queryKey: queryKeys.profile(id ?? '', viewerId) });
    },
    onError: (error) => {
      showToast(
        error instanceof ApiError ? error.message : UI_MESSAGES.COMMON.GENERIC_ERROR,
        'error',
      );
    },
  });

  const removeFollowerMutation = useMutation({
    mutationFn: api.removeFollower,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.followers(id, viewerId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.profile(id ?? '', viewerId) }),
      ]);
    },
    onError: (error) => {
      showToast(
        error instanceof ApiError ? error.message : UI_MESSAGES.COMMON.GENERIC_ERROR,
        'error',
      );
    },
  });

  const blockMutation = useMutation({
    mutationFn: (blocked: boolean) => blocked ? api.unblockUser(id ?? '') : api.blockUser(id ?? ''),
    onSuccess: async (_result, blocked) => {
      showToast(blocked ? UI_MESSAGES.SOCIAL.UNBLOCKED : UI_MESSAGES.SOCIAL.BLOCKED, 'success');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.profile(id ?? '', viewerId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.userBoards(id ?? '', viewerId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.followers(id, viewerId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.following(id, viewerId) }),
        queryClient.invalidateQueries({ queryKey: ['conversations'] }),
      ]);
    },
    onError: (error) => showToast(error instanceof ApiError ? error.message : UI_MESSAGES.COMMON.GENERIC_ERROR, 'error'),
  });

  const profile = profileQuery.data;

  const handleFollow = async () => {
    if (!profile) return;
    if (!viewerId) {
      router.push('/(auth)/sign-in');
      return;
    }
    try {
      await api.toggleFollowUser(
        profile.id,
        Boolean(profile.isFollowing || profile.followRequestPending),
      );
      await profileQuery.refetch();
    } catch (error) {
      showToast(
        error instanceof ApiError ? error.message : UI_MESSAGES.COMMON.GENERIC_ERROR,
        'error',
      );
    }
  };

  const handleStartChat = async () => {
    if (!profile) return;
    try {
      const conv = await api.createDirectConversation(profile.id);
      router.push(`/chat/${conv.id}`);
    } catch (error) {
      showToast(
        error instanceof ApiError ? error.message : UI_MESSAGES.COMMON.GENERIC_ERROR,
        'error',
      );
    }
  };

  const handleBlock = (blocked: boolean) => {
    if (!profile) return;
    if (blocked) {
      blockMutation.mutate(true);
      return;
    }
    Alert.alert(UI_MESSAGES.SOCIAL.BLOCK_TITLE, UI_MESSAGES.SOCIAL.BLOCK_DESCRIPTION, [
      { text: UI_MESSAGES.COMMON.CANCEL, style: 'cancel' },
      { text: UI_MESSAGES.SOCIAL.BLOCK, style: 'destructive', onPress: () => blockMutation.mutate(false) },
    ]);
  };

  const notFound = profileQuery.error instanceof ApiError && profileQuery.error.status === 404;

  // Shared header rendered once above whichever list is active.
  const header = profile ? (
    <ProfileHeader
      profile={profile}
      cover={profile.bannerUrl ?? boardsQuery.data?.items.find((item) => item.coverImageUrl)?.coverImageUrl}
      tab={tab}
      onTab={setTab}
      onFollow={() => void handleFollow()}
      onChat={() => void handleStartChat()}
      onBlock={() => handleBlock(false)}
      onUnblock={() => handleBlock(true)}
      onReport={() => setReportOpen(true)}
      canModerate={Boolean(viewerId)}
    />
  ) : null;

  const boardItems: BoardCardModel[] = (boardsQuery.data?.items ?? []).map(toCardModel);
  const people: SearchUser[] =
    tab === 'followers'
      ? (followersQuery.data?.items ?? [])
      : (followingQuery.data?.items ?? []);
  const requests: FollowRequestUser[] = requestsQuery.data?.items ?? [];

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top', 'left', 'right']}>
      {/* Premium nav bar */}
      <ScreenHeader title={profile?.name ?? 'Profile'} />

      {profileQuery.isLoading ? (
        <View style={styles.center}>
          <LoadingSection for="profile" />
        </View>
      ) : notFound ? (
        <View style={styles.center}>
          <Ionicons name="person-remove-outline" size={32} color={theme.textSecondary} />
          <ThemedText themeColor="textSecondary">User not found</ThemedText>
        </View>
      ) : profileQuery.isError ? (
        <View style={styles.center}>
          <Ionicons name="cloud-offline-outline" size={30} color={theme.textSecondary} />
          <ThemedText type="smallBold">Couldn&apos;t load this profile</ThemedText>
          <ThemedText themeColor="textSecondary" style={styles.emptyText}>
            Check your connection, then try again.
          </ThemedText>
          <PillButton label="Try again" onPress={() => void profileQuery.refetch()} />
        </View>
      ) : profile ? (
        tab === 'requests' && profile.isMe ? (
          <FlashList
            data={requests}
            keyExtractor={(item) => item.id}
            renderItem={({ item }) => (
              <View style={[styles.requestRow, { borderColor: theme.borderSubtle, backgroundColor: theme.surfaceCard }]}>
                <UserRow user={item} onPress={() => router.push(`/user/${item.id}`)} />
                <PillButton label="Accept" variant="primary" disabled={requestMutation.isPending} onPress={() => requestMutation.mutate({ requesterId: item.id, accept: true })} />
                <PillButton label="Decline" variant="secondary" disabled={requestMutation.isPending} onPress={() => requestMutation.mutate({ requesterId: item.id, accept: false })} />
              </View>
            )}
            ListHeaderComponent={header}
            ListEmptyComponent={requestsQuery.isError
              ? <ThemedText themeColor="textSecondary" style={styles.emptyText}>Couldn&apos;t load requests. Try again shortly.</ThemedText>
              : !requestsQuery.isLoading
                ? <ThemedText themeColor="textSecondary" style={styles.emptyText}>No pending follow requests.</ThemedText>
                : null}
            contentContainerStyle={[styles.listContent, { paddingBottom: BottomTabInset + Spacing.four }]}
          />
        ) : !profile.canViewContent && !profile.isMe ? (
          <FlashList
            data={[]}
            renderItem={() => null}
            ListHeaderComponent={<View>{header}<View style={styles.center}>
              <Ionicons name="lock-closed-outline" size={34} color={theme.textSecondary} />
              <ThemedText type="smallBold">{profile.blockedByMe ? "You've blocked this account" : 'This profile is private'}</ThemedText>
              <ThemedText themeColor="textSecondary" style={styles.emptyText}>Request to follow to see this traveller’s profile and public boards.</ThemedText>
            </View></View>}
            contentContainerStyle={[styles.listContent, { paddingBottom: BottomTabInset + Spacing.four }]}
          />
        ) : tab === 'boards' ? (
          <FlashList
            data={boardItems}
            keyExtractor={(item) => item.id}
            renderItem={({ item }) => (
              <BoardCard board={item} onPress={() => router.push(`/board/${item.id}`)} />
            )}
            numColumns={2}
            ListHeaderComponent={header}
            contentContainerStyle={[styles.listContent, { paddingBottom: BottomTabInset + Spacing.four }]}
            ListEmptyComponent={
              !boardsQuery.isLoading ? (
                <ThemedText themeColor="textSecondary" style={styles.emptyText}>
                  No public boards yet.
                </ThemedText>
              ) : null
            }
          />
        ) : (
          <FlashList
            data={people}
            keyExtractor={(item) => item.id}
            renderItem={({ item }) => (
              <UserRow
                user={item}
                onPress={() => router.push(`/user/${item.id}`)}
                onRemove={profile.isMe && tab === 'followers'
                  ? () => removeFollowerMutation.mutate(item.id)
                  : undefined}
                removeDisabled={removeFollowerMutation.isPending}
              />
            )}
            numColumns={1}
            ListHeaderComponent={header}
            contentContainerStyle={[styles.listContent, { paddingBottom: BottomTabInset + Spacing.four }]}
            ListEmptyComponent={
              !followersQuery.isLoading && !followingQuery.isLoading ? (
                <ThemedText themeColor="textSecondary" style={styles.emptyText}>
                  {tab === 'followers' ? 'No followers yet.' : 'Not following anyone yet.'}
                </ThemedText>
              ) : null
            }
          />
        )
      ) : null}
      {reportOpen && profile ? <UserReportSheet userId={profile.id} onClose={() => setReportOpen(false)} /> : null}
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
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.four, gap: Spacing.two },
  listContent: { paddingHorizontal: Spacing.three, gap: Spacing.three, paddingTop: 0 },
  emptyText: { textAlign: 'center', paddingVertical: Spacing.four },
  requestRow: { borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.two, marginHorizontal: Spacing.three, gap: Spacing.one, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },

  // Header
  headerWrap: { marginBottom: Spacing.three, gap: Spacing.three },
  statsRow: { flexDirection: 'row', gap: Spacing.three },
  statCard: { alignItems: 'flex-start', justifyContent: 'center', minHeight: 48 },
  statValue: { fontSize: 16, fontWeight: '800' },
  pressed: { opacity: 0.8, transform: [{ scale: 0.98 }] },
  segment: {
    flexDirection: 'row',
    padding: Spacing.half,
    borderRadius: Radius.full,
    gap: Spacing.one,
    width: '100%',
  },
  segmentItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.two,
    borderRadius: Radius.full,
  },

  userRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    padding: Spacing.two + Spacing.half,
    borderRadius: Radius.lg,
    borderWidth: 1,
  },
  userInfo: { flex: 1 },
});
