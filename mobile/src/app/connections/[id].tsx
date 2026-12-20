import { LoadingSection } from '@/components/ui/loading-section';
import { Ionicons } from '@/components/ui/brand-icons';
import { FlashList } from '@shopify/flash-list';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { UI_MESSAGES } from '@travel-board/shared';

import { ScreenHeader } from '@/components/premium/screen-header';
import { ProfileUserRow } from '@/components/profile/profile-user-row';
import { ThemedText } from '@/components/themed-text';
import { IconButton } from '@/components/ui/icon-button';
import { PillButton } from '@/components/ui/pill-button';
import { SearchField } from '@/components/ui/search-field';
import { BottomTabInset, MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, ApiError } from '@/lib/api';
import { useAuthStore } from '@/lib/auth-store';
import { hapticFeedback } from '@/lib/haptics';
import { queryKeys } from '@/lib/query-keys';
import { useToastStore } from '@/lib/toast-store';
import type { FollowUser } from '@/lib/types';

type Tab = 'followers' | 'following' | 'requests';

export default function ConnectionsScreen() {
  const theme = useTheme();
  const router = useRouter();
  const queryClient = useQueryClient();
  const showToast = useToastStore((state) => state.showToast);
  const viewerId = useAuthStore((state) => state.user?.id);
  const authStatus = useAuthStore((state) => state.status);
  const params = useLocalSearchParams<{ id?: string; tab?: string }>();
  const id = typeof params.id === 'string' ? params.id : '';
  const [tab, setTab] = useState<Tab>(() =>
    params.tab === 'following' || params.tab === 'requests' ? params.tab : 'followers',
  );
  const [search, setSearch] = useState('');

  const profileQuery = useQuery({
    queryKey: queryKeys.profile(id, viewerId),
    queryFn: () => api.getProfile(id),
    enabled: Boolean(id) && authStatus !== 'loading',
  });
  const profile = profileQuery.data;

  const followersQuery = useQuery({
    queryKey: queryKeys.followers(id, viewerId),
    queryFn: () => api.getUserFollowers(id),
    enabled: Boolean(id) && Boolean(profile?.canViewContent) && tab === 'followers',
  });
  const followingQuery = useQuery({
    queryKey: queryKeys.following(id, viewerId),
    queryFn: () => api.getUserFollowing(id),
    enabled: Boolean(id) && Boolean(profile?.canViewContent) && tab === 'following',
  });
  const requestsQuery = useQuery({
    queryKey: queryKeys.myFollowRequests(viewerId),
    queryFn: api.getMyFollowRequests,
    enabled: Boolean(profile?.isMe),
  });

  const followingUsers = tab === 'followers' ? followersQuery.data?.items : followingQuery.data?.items;
  const requestItems = requestsQuery.data?.items ?? [];
  const pendingCount = requestsQuery.data?.total ?? requestItems.length;

  const invalidateLists = async (targetId: string) => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.followers(id, viewerId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.following(id, viewerId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.followers(targetId, viewerId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.following(targetId, viewerId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.myFollowRequests(viewerId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.profile(id, viewerId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.profile(targetId, viewerId) }),
    ]);
  };

  const followMutation = useMutation({
    mutationFn: ({ userId, following }: { userId: string; following: boolean }) =>
      api.toggleFollowUser(userId, following),
    onSuccess: async (_result, variables) => {
      hapticFeedback('selection');
      await invalidateLists(variables.userId);
    },
    onError: (error) =>
      showToast(error instanceof ApiError ? error.message : UI_MESSAGES.COMMON.GENERIC_ERROR, 'error'),
  });

  const removeMutation = useMutation({
    mutationFn: (userId: string) => api.removeFollower(userId),
    onSuccess: async (_result, userId) => {
      showToast('Follower removed', 'success');
      await invalidateLists(userId);
    },
    onError: (error) =>
      showToast(error instanceof ApiError ? error.message : UI_MESSAGES.COMMON.GENERIC_ERROR, 'error'),
  });

  const requestMutation = useMutation({
    mutationFn: ({ requesterId, accept }: { requesterId: string; accept: boolean }) =>
      api.respondToFollowRequest(requesterId, accept),
    onSuccess: async (_result, variables) => {
      hapticFeedback('selection');
      if (variables.accept) setTab('followers');
      await invalidateLists(variables.requesterId);
    },
    onError: (error) =>
      showToast(error instanceof ApiError ? error.message : UI_MESSAGES.COMMON.GENERIC_ERROR, 'error'),
  });

  const rows: FollowUser[] = tab === 'requests' ? requestItems : followingUsers ?? [];
  const query = tab === 'requests' ? requestsQuery : tab === 'followers' ? followersQuery : followingQuery;
  const normalizedSearch = search.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      rows.filter((user) => {
        if (!normalizedSearch) return true;
        return [
          user.name,
          user.username ? `@${user.username}` : '',
          user.homeBase ?? '',
          user.bio ?? '',
        ]
          .join(' ')
          .toLowerCase()
          .includes(normalizedSearch);
      }),
    [normalizedSearch, rows],
  );

  const handle = profile?.username ? `@${profile.username}` : profile?.name ?? 'Connections';
  const followAction = (user: FollowUser) => {
    if (user.id === viewerId) return null;
    if (user.followRequestPending) {
      return <PillButton compact variant="secondary" label="Requested" disabled onPress={() => undefined} />;
    }
    if (user.isFollowing) {
      return (
        <PillButton
          compact
          variant="secondary"
          label="Following"
          loading={followMutation.isPending && followMutation.variables?.userId === user.id}
          disabled={followMutation.isPending}
          onPress={() => followMutation.mutate({ userId: user.id, following: true })}
        />
      );
    }
    return (
      <PillButton
        compact
        label="Follow back"
        loading={followMutation.isPending && followMutation.variables?.userId === user.id}
        disabled={followMutation.isPending}
        backgroundColor={theme.accent}
        textColor="#FFFFFF"
        onPress={() => followMutation.mutate({ userId: user.id, following: false })}
      />
    );
  };

  const actions = profile?.isMe ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Follow requests, ${pendingCount} pending`}
      onPress={() => setTab(tab === 'requests' ? 'followers' : 'requests')}
      style={[
        styles.requestsPill,
        {
          backgroundColor: tab === 'requests' ? theme.primaryContainer : theme.surfaceCard,
          borderColor: theme.borderSubtle,
        },
      ]}
    >
      <View style={[styles.requestsDot, { backgroundColor: theme.accent }]} />
      <ThemedText type="smallBold">{pendingCount} Requests</ThemedText>
    </Pressable>
  ) : undefined;

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top', 'left', 'right']}>
      <ScreenHeader title={handle} align="left" actions={actions} />

      <View style={[styles.tabs, { borderBottomColor: theme.borderSubtle }]}>
        {([
          { key: 'followers' as const, label: 'Followers', count: profile?.followerCount ?? 0 },
          { key: 'following' as const, label: 'Following', count: profile?.followingCount ?? 0 },
        ]).map((item) => {
          const active = tab === item.key;
          return (
            <Pressable
              key={item.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => {
                if (!active) hapticFeedback('selection');
                setTab(item.key);
              }}
              style={[styles.tab, active && { borderBottomColor: theme.accent }]}
            >
              <ThemedText type="smallBold" themeColor={active ? 'text' : 'textSecondary'}>
                {item.label} {item.count}
              </ThemedText>
            </Pressable>
          );
        })}
        {profile?.isMe ? (
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === 'requests' }}
            onPress={() => {
              if (tab !== 'requests') hapticFeedback('selection');
              setTab('requests');
            }}
            style={[styles.tab, tab === 'requests' && { borderBottomColor: theme.accent }]}
          >
            <ThemedText type="smallBold" themeColor={tab === 'requests' ? 'text' : 'textSecondary'}>
              Requests {pendingCount}
            </ThemedText>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.searchWrap}>
        <SearchField
          value={search}
          onChangeText={setSearch}
          placeholder={tab === 'requests' ? 'Search requests' : `Search ${tab}`}
        />
      </View>

      {profileQuery.isLoading || authStatus === 'loading' ? (
        <View style={styles.center}><LoadingSection for="profile" /></View>
      ) : !profile ? (
        <View style={styles.center}>
          <ThemedText type="smallBold">User not found</ThemedText>
          <PillButton variant="secondary" label="Go back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))} />
        </View>
      ) : !profile.canViewContent && !profile.isMe ? (
        <View style={styles.center}>
          <View style={[styles.lockCircle, { backgroundColor: theme.backgroundElement }]}>
            <Ionicons name="lock-closed-outline" size={26} color={theme.text} />
          </View>
          <ThemedText type="smallBold">This account is private</ThemedText>
          <ThemedText type="small" themeColor="textSecondary" style={styles.centerText}>
            Follow {profile.name} to see this list.
          </ThemedText>
        </View>
      ) : query.isPending ? (
        <View style={styles.center}><LoadingSection for="profile" compact /></View>
      ) : query.isError ? (
        <View style={styles.center}>
          <ThemedText type="small" themeColor="danger" accessibilityRole="alert">Couldn’t load this list.</ThemedText>
          <PillButton variant="secondary" label="Retry" onPress={() => void query.refetch()} />
        </View>
      ) : (
        <FlashList
          data={filtered}
          keyExtractor={(item) => item.id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[styles.list, { paddingBottom: BottomTabInset + Spacing.four }]}
          renderItem={({ item }) => {
            const onOpen = () => router.push(`/user/${item.id}` as Href);
            if (tab === 'requests') {
              return (
                <ProfileUserRow
                  user={item}
                  onPress={onOpen}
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
              );
            }
            const canRemove = profile.isMe && tab === 'followers';
            const subtitle = [
              item.username ? `@${item.username}` : null,
              item.homeBase || item.bio
                ? [item.homeBase, item.publicBoardCount ? `${item.publicBoardCount} public ${item.publicBoardCount === 1 ? 'board' : 'boards'}` : null]
                    .filter(Boolean)
                    .join(' · ')
                : null,
            ]
              .filter(Boolean)
              .join('\n') || null;
            return (
              <ProfileUserRow
                user={item}
                onPress={onOpen}
                subtitle={subtitle}
                trailing={
                  <>
                    {followAction(item)}
                    {canRemove ? (
                      <IconButton
                        icon="close"
                        label={`Remove ${item.name} from followers`}
                        size={34}
                        color={theme.textSecondary}
                        loading={removeMutation.isPending && removeMutation.variables === item.id}
                        disabled={removeMutation.isPending}
                        onPress={() => removeMutation.mutate(item.id)}
                      />
                    ) : null}
                  </>
                }
              />
            );
          }}
          ListEmptyComponent={
            <View style={styles.empty}>
              <ThemedText type="small" themeColor="textSecondary">
                {search.trim()
                  ? 'No people match that search.'
                  : tab === 'requests'
                    ? 'No pending follow requests.'
                    : tab === 'followers'
                      ? 'No followers yet.'
                      : 'Not following anyone yet.'}
              </ThemedText>
            </View>
          }
          showsVerticalScrollIndicator={false}
        />
      )}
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
  requestsPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one + 2,
    minHeight: 34,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.full,
    borderWidth: 1,
  },
  requestsDot: { width: 7, height: 7, borderRadius: 4 },
  tabs: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth, paddingHorizontal: Spacing.two },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  searchWrap: { paddingHorizontal: Spacing.three, paddingTop: Spacing.three, paddingBottom: Spacing.two },
  list: { paddingHorizontal: Spacing.three },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.two, padding: Spacing.four },
  centerText: { textAlign: 'center' },
  lockCircle: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center' },
  empty: { alignItems: 'center', paddingVertical: Spacing.five },
});
