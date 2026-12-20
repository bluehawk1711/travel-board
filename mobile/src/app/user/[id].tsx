import { LoadingSection } from '@/components/ui/loading-section';
import { Ionicons } from '@/components/ui/brand-icons';
import { FlashList } from '@shopify/flash-list';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Redirect, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, Share, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { UI_MESSAGES } from '@travel-board/shared';

import { BoardCard, type BoardCardModel } from '@/components/board-card';
import { ScreenHeader } from '@/components/premium/screen-header';
import { ProfileSummary } from '@/components/profile/profile-summary';
import { ProfileUserRow } from '@/components/profile/profile-user-row';
import { UserReportSheet } from '@/components/profile/user-report-sheet';
import { ThemedText } from '@/components/themed-text';
import { AnchoredMenu } from '@/components/ui/anchored-menu';
import { IconButton } from '@/components/ui/icon-button';
import { PillButton } from '@/components/ui/pill-button';
import { BottomTabInset, MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, ApiError } from '@/lib/api';
import { useAuthStore } from '@/lib/auth-store';
import { hapticFeedback } from '@/lib/haptics';
import { interestLabels, profileBoardDuration } from '@/lib/profile-utils';
import { queryKeys } from '@/lib/query-keys';
import { useToastStore } from '@/lib/toast-store';
import type { FollowRequestUser, PublicProfile, UserBoardFeedItem } from '@/lib/types';

function formatCount(value: number | null | undefined): string {
  const n = value ?? 0;
  if (n < 1000) return String(n);
  const k = n / 1000;
  return `${k >= 10 ? Math.round(k) : Math.round(k * 10) / 10}k`;
}

function toCardModel(board: UserBoardFeedItem): BoardCardModel {
  const places = `${board.itemCount} ${board.itemCount === 1 ? 'place' : 'places'}`;
  const duration = profileBoardDuration(board);
  const saves = `${formatCount(board.saveCount)} ${board.saveCount === 1 ? 'save' : 'saves'}`;
  return {
    id: board.id,
    coverImageUrl: board.coverImageUrl,
    title: board.title,
    destination: board.destination,
    badge:
      board.category?.name ??
      (board.boardType === 'ITINERARY' ? 'Itinerary' : null),
    owner: null,
    meta: [places, duration, saves].filter(Boolean).join(' · '),
    saveCount: board.saveCount,
  };
}

type FollowActionProps = {
  profile: PublicProfile;
  followPending: boolean;
  onFollow: () => void;
};

function FollowButton({ profile, followPending, onFollow }: FollowActionProps) {
  const theme = useTheme();
  const following = Boolean(profile.isFollowing);
  const requested = profile.followRequestPending;
  const label = following
    ? 'Following'
    : requested
      ? 'Requested'
      : profile.isPrivateProfile
        ? 'Request to Follow'
        : 'Follow';
  const highlighted = !following && !requested;
  return (
    <PillButton
      label={label}
      loading={followPending}
      variant={highlighted ? 'primary' : 'secondary'}
      backgroundColor={highlighted ? theme.accent : undefined}
      textColor={highlighted ? '#FFFFFF' : undefined}
      style={styles.flexButton}
      onPress={onFollow}
    />
  );
}

export default function UserProfileScreen() {
  const theme = useTheme();
  const router = useRouter();
  const queryClient = useQueryClient();
  const showToast = useToastStore((state) => state.showToast);
  const viewerId = useAuthStore((state) => state.user?.id);
  const authStatus = useAuthStore((state) => state.status);
  const params = useLocalSearchParams<{ id?: string; tab?: string }>();
  const id = typeof params.id === 'string' ? params.id : '';
  const requestedTab = typeof params.tab === 'string' ? params.tab : undefined;
  const [reportOpen, setReportOpen] = useState(false);

  const profileQuery = useQuery({
    queryKey: queryKeys.profile(id, viewerId),
    queryFn: () => api.getProfile(id),
    enabled: Boolean(id) && authStatus !== 'loading',
  });
  const profile = profileQuery.data;
  const canViewContent = Boolean(profile?.canViewContent);

  const boardsQuery = useQuery({
    queryKey: queryKeys.userBoards(id, viewerId),
    queryFn: () => api.getUserBoards(id, 50, 0),
    enabled: Boolean(id) && canViewContent,
  });

  const followersPreviewQuery = useQuery({
    queryKey: queryKeys.followers(id, viewerId),
    queryFn: () => api.getUserFollowers(id),
    enabled: Boolean(id) && canViewContent && Boolean(profile && !profile.isMe),
  });

  const requestsQuery = useQuery({
    queryKey: queryKeys.myFollowRequests(viewerId),
    queryFn: api.getMyFollowRequests,
    enabled: Boolean(profile?.isMe),
  });

  const followMutation = useMutation({
    mutationFn: (following: boolean) => api.toggleFollowUser(id, following),
    onSuccess: async () => {
      hapticFeedback('selection');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.profile(id, viewerId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.followers(id, viewerId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.following(id, viewerId) }),
      ]);
    },
    onError: (error) =>
      showToast(error instanceof ApiError ? error.message : UI_MESSAGES.COMMON.GENERIC_ERROR, 'error'),
  });

  const requestMutation = useMutation({
    mutationFn: ({ requesterId, accept }: { requesterId: string; accept: boolean }) =>
      api.respondToFollowRequest(requesterId, accept),
    onSuccess: async (_result, variables) => {
      hapticFeedback('selection');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.myFollowRequests(viewerId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.profile(id, viewerId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.followers(id, viewerId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.followers(variables.requesterId, viewerId) }),
      ]);
    },
    onError: (error) =>
      showToast(error instanceof ApiError ? error.message : UI_MESSAGES.COMMON.GENERIC_ERROR, 'error'),
  });

  const blockMutation = useMutation({
    mutationFn: (blocked: boolean) =>
      blocked ? api.unblockUser(id) : api.blockUser(id),
    onSuccess: async (_result, blocked) => {
      showToast(blocked ? UI_MESSAGES.SOCIAL.UNBLOCKED : UI_MESSAGES.SOCIAL.BLOCKED, 'success');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.profile(id, viewerId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.userBoards(id, viewerId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.followers(id, viewerId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.following(id, viewerId) }),
        queryClient.invalidateQueries({ queryKey: ['conversations'] }),
      ]);
    },
    onError: (error) =>
      showToast(error instanceof ApiError ? error.message : UI_MESSAGES.COMMON.GENERIC_ERROR, 'error'),
  });

  const handleFollow = () => {
    if (!profile) return;
    if (!viewerId) {
      router.push('/(auth)/sign-in');
      return;
    }
    followMutation.mutate(Boolean(profile.isFollowing || profile.followRequestPending));
  };

  const handleStartChat = async () => {
    if (!profile) return;
    try {
      const conv = await api.createDirectConversation(profile.id);
      router.push(`/chat/${conv.id}`);
    } catch (error) {
      showToast(error instanceof ApiError ? error.message : UI_MESSAGES.COMMON.GENERIC_ERROR, 'error');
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

  const shareProfile = async () => {
    if (!profile) return;
    const origin = process.env.EXPO_PUBLIC_WEB_URL?.trim() || 'https://travel-board.app';
    try {
      await Share.share({
        message: `${profile.name} on Outscout\n${origin.replace(/\/$/, '')}/u/${profile.id}`,
      });
    } catch {
      showToast('Couldn’t open sharing. Try again.', 'error');
    }
  };

  if (
    requestedTab &&
    (requestedTab === 'followers' || requestedTab === 'following' || requestedTab === 'requests')
  ) {
    return (
      <Redirect
        href={
          {
            pathname: '/connections/[id]',
            params: { id, tab: requestedTab },
          } as Href
        }
      />
    );
  }

  const notFound = profileQuery.error instanceof ApiError && profileQuery.error.status === 404;
  const boardItems: BoardCardModel[] = canViewContent
    ? (boardsQuery.data?.items ?? []).map(toCardModel)
    : [];
  const requests: FollowRequestUser[] = requestsQuery.data?.items ?? [];
  const pendingCount = requestsQuery.data?.total ?? requests.length;
  const followersPreview = followersPreviewQuery.data;
  const handle = profile
    ? profile.username
      ? `@${profile.username}`
      : profile.name
    : 'Profile';

  const header = profile ? (
    <View style={styles.headerWrap}>
      <ProfileSummary
        name={profile.name}
        username={profile.username}
        avatarUrl={profile.avatarUrl}
        homeBase={profile.homeBase}
        bio={profile.bio}
        interests={interestLabels(profile.onboardingInterests)}
        stats={[
          {
            label: 'Boards',
            value: profile.publicBoardCount,
          },
          {
            label: 'Followers',
            value: profile.followerCount,
            onPress: () =>
              router.push({ pathname: '/connections/[id]', params: { id: profile.id, tab: 'followers' } } as Href),
          },
          {
            label: 'Following',
            value: profile.followingCount,
            onPress: () =>
              router.push({ pathname: '/connections/[id]', params: { id: profile.id, tab: 'following' } } as Href),
          },
        ]}
      />

      {followersPreview && followersPreview.items.length > 0 && !profile.isMe ? (
        <View style={styles.followedBy}>
          <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
            Followed by {followersPreview.items[0]?.name}
            {followersPreview.total > 1
              ? ` and ${followersPreview.total - 1} other${followersPreview.total - 1 === 1 ? '' : 's'}`
              : ''}
          </ThemedText>
        </View>
      ) : null}

      <View style={styles.actions}>
        {profile.blockedByMe ? (
          <PillButton
            label={UI_MESSAGES.SOCIAL.UNBLOCK}
            variant="secondary"
            style={styles.flexButton}
            onPress={() => handleBlock(true)}
          />
        ) : !profile.isMe ? (
          <>
            <FollowButton
              profile={profile}
              followPending={followMutation.isPending}
              onFollow={handleFollow}
            />
            <PillButton
              variant="ghost"
              label="Share"
              backgroundColor={theme.surfaceCard}
              textColor={theme.text}
              style={[styles.flexButton, { borderColor: theme.borderSubtle }]}
              onPress={() => void shareProfile()}
            />
          </>
        ) : (
          <>
            <PillButton
              label="Edit profile"
              style={styles.flexButton}
              onPress={() => router.push('/settings')}
            />
            <PillButton
              variant="ghost"
              label="Share profile"
              backgroundColor={theme.surfaceCard}
              textColor={theme.text}
              style={[styles.flexButton, { borderColor: theme.borderSubtle }]}
              onPress={() => void shareProfile()}
            />
          </>
        )}
      </View>

      {!profile.canViewContent && !profile.isMe ? (
        <View
          style={[
            styles.privateCard,
            { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle },
          ]}
        >
          <View style={[styles.privateIcon, { backgroundColor: theme.backgroundElement }]}>
            <Ionicons name="lock-closed-outline" size={22} color={theme.text} />
          </View>
          <ThemedText type="smallBold">
            {profile.blockedByMe ? "You've blocked this account" : 'This account is private'}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary" style={styles.privateText}>
            {profile.blockedByMe
              ? 'Unblock this account to see their profile again.'
              : `Follow ${profile.name} to see their public boards, shared outings, and trip plans.`}
          </ThemedText>
        </View>
      ) : null}

      {profile.isMe && profile.isPrivateProfile && pendingCount > 0 ? (
        <View
          style={[
            styles.requestsCard,
            { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle },
          ]}
        >
          <View style={styles.sectionHeadingRow}>
            <ThemedText type="smallBold" accessibilityRole="header">Follow requests</ThemedText>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${pendingCount} pending follow requests`}
              onPress={() =>
                router.push({ pathname: '/connections/[id]', params: { id: profile.id, tab: 'requests' } } as Href)
              }
              style={[styles.countPill, { backgroundColor: theme.backgroundElement }]}
            >
              <ThemedText type="small" themeColor="textSecondary" style={styles.countPillText}>
                {pendingCount} pending
              </ThemedText>
            </Pressable>
          </View>
          {requests.slice(0, 3).map((item, index) => (
            <View key={item.id}>
              {index > 0 ? <View style={[styles.hr, { backgroundColor: theme.borderSubtle }]} /> : null}
              <ProfileUserRow
                user={item}
                onPress={() => router.push(`/user/${item.id}` as Href)}
                subtitle={item.username ? `@${item.username}` : item.bio ?? undefined}
                trailing={
                  <>
                    <PillButton
                      compact
                      label="Accept"
                      backgroundColor={theme.accent}
                      textColor="#FFFFFF"
                      loading={requestMutation.isPending && requestMutation.variables?.requesterId === item.id && requestMutation.variables.accept}
                      disabled={requestMutation.isPending}
                      onPress={() => requestMutation.mutate({ requesterId: item.id, accept: true })}
                    />
                    <PillButton
                      compact
                      variant="secondary"
                      label="Decline"
                      loading={requestMutation.isPending && requestMutation.variables?.requesterId === item.id && !requestMutation.variables.accept}
                      disabled={requestMutation.isPending}
                      onPress={() => requestMutation.mutate({ requesterId: item.id, accept: false })}
                    />
                  </>
                }
              />
            </View>
          ))}
          {pendingCount > requests.slice(0, 3).length ? (
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                router.push({ pathname: '/connections/[id]', params: { id: profile.id, tab: 'requests' } } as Href)
              }
              style={styles.viewAll}
            >
              <ThemedText type="smallBold">View all requests</ThemedText>
              <Ionicons name="chevron-forward" size={15} color={theme.text} />
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {profile.canViewContent ? (
        <View style={[styles.boardHeading, { backgroundColor: theme.background }]}>
          <ThemedText style={styles.boardHeadingTitle} accessibilityRole="header">
            {profile.isMe ? 'Your boards' : 'Public boards'}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {boardItems.length} {boardItems.length === 1 ? 'plan' : 'plans'}
          </ThemedText>
        </View>
      ) : null}
    </View>
  ) : null;

  const menuActions = profile && !profile.isMe
    ? [
        { key: 'message', label: 'Message', onPress: () => void handleStartChat() },
        ...(viewerId
          ? [
              {
                key: 'report',
                label: UI_MESSAGES.SOCIAL.REPORT_USER,
                onPress: () => setReportOpen(true),
              },
              {
                key: 'block',
                label: profile.blockedByMe ? UI_MESSAGES.SOCIAL.UNBLOCK : UI_MESSAGES.SOCIAL.BLOCK,
                danger: !profile.blockedByMe,
                onPress: () => handleBlock(profile.blockedByMe),
              },
            ]
          : []),
      ]
    : [];

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top', 'left', 'right']}>
      <ScreenHeader
        title={handle}
        align="left"
        actions={
          profile ? (
            <>
              <IconButton
                icon="share-outline"
                label="Share profile"
                size={40}
                backgroundColor={theme.backgroundElement}
                onPress={() => void shareProfile()}
              />
              {profile.isMe ? (
                <IconButton
                  icon="settings-outline"
                  label="Settings"
                  size={40}
                  backgroundColor={theme.backgroundElement}
                  onPress={() => router.push('/settings')}
                />
              ) : menuActions.length > 0 ? (
                <AnchoredMenu label="Profile actions" actions={menuActions} />
              ) : null}
            </>
          ) : undefined
        }
      />

      {profileQuery.isLoading || authStatus === 'loading' ? (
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
        <FlashList
          data={boardItems}
          keyExtractor={(item) => item.id}
          numColumns={2}
          ListHeaderComponent={header}
          renderItem={({ item }) => (
            <View style={styles.cell}>
              <BoardCard
                board={item}
                variant="stacked"
                ctaLabel={profile.isMe ? undefined : 'Use This Plan'}
                onPress={() => router.push(`/board/${item.id}`)}
              />
            </View>
          )}
          ListEmptyComponent={
            profile.canViewContent && !boardsQuery.isLoading ? (
              <View style={styles.empty}>
                <ThemedText type="small" themeColor="textSecondary" style={styles.emptyText}>
                  No public boards yet.
                </ThemedText>
              </View>
            ) : null
          }
          contentContainerStyle={[styles.listContent, { paddingBottom: BottomTabInset + Spacing.four }]}
          showsVerticalScrollIndicator={false}
        />
      ) : null}

      {reportOpen && profile ? (
        <UserReportSheet userId={profile.id} onClose={() => setReportOpen(false)} />
      ) : null}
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
  listContent: { paddingHorizontal: Spacing.three, paddingTop: 0 },
  cell: { padding: Spacing.half, flex: 1 },
  headerWrap: { gap: Spacing.three, marginBottom: Spacing.two },
  followedBy: { paddingHorizontal: 2 },
  actions: { flexDirection: 'row', gap: Spacing.two },
  flexButton: { flex: 1 },
  privateCard: {
    borderWidth: 1,
    borderRadius: Radius.xl,
    padding: Spacing.four,
    alignItems: 'center',
    gap: Spacing.two,
  },
  privateIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  privateText: { textAlign: 'center', lineHeight: 19, maxWidth: 280 },
  requestsCard: {
    borderWidth: 1,
    borderRadius: Radius.xl,
    padding: Spacing.three,
    gap: Spacing.one,
  },
  sectionHeadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
    marginBottom: Spacing.one,
  },
  countPill: {
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.two + 2,
    paddingVertical: 4,
  },
  countPillText: { fontSize: 11, lineHeight: 15 },
  hr: { height: StyleSheet.hairlineWidth },
  viewAll: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.one,
    minHeight: 40,
  },
  boardHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
    paddingTop: Spacing.one,
  },
  boardHeadingTitle: { fontSize: 18, lineHeight: 24, fontWeight: '800', letterSpacing: -0.2 },
  empty: { alignItems: 'center', paddingVertical: Spacing.five },
  emptyText: { textAlign: 'center', paddingVertical: Spacing.four },
});
