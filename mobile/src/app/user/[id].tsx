import { LoadingSection } from '@/components/ui/loading-section';
import { Image } from 'expo-image';
import { Ionicons } from '@/components/ui/brand-icons';
import { useQuery } from '@tanstack/react-query';
import { FlashList } from '@shopify/flash-list';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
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
import type { PublicProfile, SearchUser, UserBoardFeedItem } from '@/lib/types';
import { queryKeys } from '@/lib/query-keys';
import { useToastStore } from '@/lib/toast-store';
import { UI_MESSAGES } from '@travel-board/shared';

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

type Tab = 'boards' | 'followers' | 'following';

const TABS: { key: Tab; label: string }[] = [
  { key: 'boards', label: 'Boards' },
  { key: 'followers', label: 'Followers' },
  { key: 'following', label: 'Following' },
];

function UserRow({ user, onPress }: { user: SearchUser; onPress?: () => void }) {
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
      <Ionicons name="chevron-forward" size={16} color={theme.textSecondary} />
    </Pressable>
  );
}

/** Premium profile header: tinted hero band, ringed avatar, stats, actions, tabs. */
function ProfileHeader({ profile, cover, tab, onTab, onFollow, onChat }: {
  profile: PublicProfile; cover?: string | null; tab: Tab; onTab: (t: Tab) => void; onFollow: () => void; onChat: () => void;
}) {
  const theme = useTheme();
  return (
    <View style={styles.headerWrap}>
      <View style={[styles.heroBand, { backgroundColor: theme.primaryContainer }]}>
        {cover ? <Image source={cover} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
      </View>
      <View style={styles.headerContent}>
        <View style={styles.profileControls}>
          <View style={[styles.ring, { backgroundColor: theme.background, borderColor: theme.background }]}>
            <Avatar uri={profile.avatarUrl} name={profile.name} size={84} />
          </View>
          {!profile.isMe ? (
            <View style={styles.actionsRow}>
              <PillButton label={profile.isFollowing ? 'Following' : 'Follow'} variant={profile.isFollowing ? 'secondary' : 'primary'} onPress={onFollow} />
              <IconButton icon="chatbox-outline" label="Message" backgroundColor={theme.backgroundElement} onPress={onChat} />
            </View>
          ) : null}
        </View>
        <View style={styles.profileMeta}>
          <ThemedText type="subtitle" style={styles.name} numberOfLines={2}>{profile.name}</ThemedText>
          <View style={styles.statsRow}>
            {([{ label: 'Following', value: profile.followingCount, tab: 'following' }, { label: 'Followers', value: profile.followerCount, tab: 'followers' }] as const).map((item) => (
              <Pressable accessibilityRole="button" key={item.label} onPress={() => onTab(item.tab)} style={styles.statCard}>
                <ThemedText type="smallBold" style={styles.statValue}>{item.value}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">{item.label}</ThemedText>
              </Pressable>
            ))}
          </View>
        </View>
        {profile.bio ? <ThemedText style={styles.bio}>{profile.bio}</ThemedText> : null}
        <View style={[styles.segment, { backgroundColor: theme.backgroundElement }]}>
          {TABS.map((item) => (
            <Pressable key={item.key} accessibilityRole="tab" accessibilityState={{ selected: tab === item.key }} onPress={() => onTab(item.key)} style={[styles.segmentItem, tab === item.key && { backgroundColor: theme.surfaceCard }]}>
              <ThemedText type="smallBold" themeColor={tab === item.key ? 'text' : 'textSecondary'}>{item.label}</ThemedText>
            </Pressable>
          ))}
        </View>
      </View>
    </View>
  );
}

export default function UserProfileScreen() {
  const theme = useTheme();
  const router = useRouter();
  const showToast = useToastStore((state) => state.showToast);
  const { id, tab: requestedTab } = useLocalSearchParams<{ id: string; tab?: string }>();
  const [tab, setTab] = useState<Tab>(() =>
    requestedTab === 'followers' || requestedTab === 'following'
      ? requestedTab
      : 'boards',
  );

  const profileQuery = useQuery({
    queryKey: queryKeys.profile(id),
    queryFn: () => api.getProfile(id ?? ''),
    enabled: Boolean(id),
  });

  const boardsQuery = useQuery({
    queryKey: queryKeys.userBoards(id),
    queryFn: () => api.getUserBoards(id ?? '', 50, 0),
    enabled: Boolean(id) && tab === 'boards',
  });

  const followersQuery = useQuery({
    queryKey: queryKeys.followers(id),
    queryFn: () => api.getUserFollowers(id ?? ''),
    enabled: Boolean(id) && tab === 'followers',
  });

  const followingQuery = useQuery({
    queryKey: queryKeys.following(id),
    queryFn: () => api.getUserFollowing(id ?? ''),
    enabled: Boolean(id) && tab === 'following',
  });

  const profile = profileQuery.data;

  const handleFollow = async () => {
    if (!profile) return;
    try {
      await api.toggleFollowUser(profile.id, profile.isFollowing ?? false);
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
    />
  ) : null;

  const boardItems: BoardCardModel[] = (boardsQuery.data?.items ?? []).map(toCardModel);
  const people: SearchUser[] =
    tab === 'followers'
      ? (followersQuery.data?.items ?? [])
      : (followingQuery.data?.items ?? []);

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
          <Pressable onPress={() => void profileQuery.refetch()} style={[styles.followBtn, { backgroundColor: theme.primary }]}>
            <ThemedText type="smallBold" style={{ color: theme.onPrimary }}>Try again</ThemedText>
          </Pressable>
        </View>
      ) : profile ? (
        tab === 'boards' ? (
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
            renderItem={({ item }) => <UserRow user={item} onPress={() => router.push(`/user/${item.id}`)} />}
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

  // Header
  headerWrap: { marginBottom: Spacing.three },
  heroBand: {
    height: 155,
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    marginHorizontal: -Spacing.three,
    overflow: 'hidden',
  },
  heroSpacer: { flex: 1 },
  headerContent: { marginTop: -40, gap: Spacing.two },
  profileControls: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  profileMeta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  avatarRing: { padding: 4 },
  ring: {
    width: 92,
    height: 92,
    borderRadius: 46,
    borderWidth: 3,
    padding: 3,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff',
  },
  nameBlock: { alignItems: 'center', gap: Spacing.half, marginTop: Spacing.one },
  name: { flex: 1, fontSize: 22, fontWeight: '800', letterSpacing: -0.4 },
  bio: { lineHeight: 21 },
  youBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.half,
    borderRadius: Radius.full,
    marginTop: Spacing.one,
  },
  statsRow: { flexDirection: 'row', gap: Spacing.three },
  statCard: { alignItems: 'center', justifyContent: 'center', minHeight: 48 },
  statValue: { fontSize: 16, fontWeight: '800' },
  statLabel: { fontSize: 11 },
  actionsRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  followBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.one,
    borderRadius: Radius.full,
    paddingVertical: Spacing.two + Spacing.half,
  },
  chatBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.one,
    borderRadius: Radius.full,
    paddingVertical: Spacing.two + Spacing.half,
    borderWidth: 1,
  },
  pressed: { opacity: 0.8, transform: [{ scale: 0.98 }] },
  segment: {
    flexDirection: 'row',
    marginTop: Spacing.three,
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
