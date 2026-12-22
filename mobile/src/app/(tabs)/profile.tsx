import { LoadingSection } from '@/components/ui/loading-section';
import { Ionicons } from '@/components/ui/brand-icons';
import { FlashList } from '@shopify/flash-list';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, Share, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  EXPERIENCE_THEMES,
  ONBOARDING_INTEREST_LABELS,
  type OnboardingInterest,
} from '@travel-board/shared';

import { BoardCard, type BoardCardModel } from '@/components/board-card';
import { ExperienceCard } from '@/components/experiences/experience-card';
import { Reveal } from '@/components/premium/motion';
import { ScreenHeader } from '@/components/premium/screen-header';
import { ProfileSummary } from '@/components/profile/profile-summary';
import { ThemedText } from '@/components/themed-text';
import { Chip, PillButton } from '@/components/ui/pill-button';
import { IconButton } from '@/components/ui/icon-button';
import { BottomTabInset, MaxContentWidth, Radius, Shadows, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import type { MyBoard } from '@/lib/types';
import { queryKeys } from '@/lib/query-keys';
import { hapticFeedback } from '@/lib/haptics';
import { useToastStore } from '@/lib/toast-store';

type Tab = 'boards' | 'saved';
type Filter = 'all' | 'public' | 'private' | 'collaborative' | 'completed';

const TABS: { key: Tab | 'savedPlaces'; label: string }[] = [
  { key: 'boards', label: 'My Boards' },
  { key: 'savedPlaces', label: 'Saved Places' },
  { key: 'saved', label: 'Saved Boards' },
];

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'public', label: 'Public' },
  { key: 'private', label: 'Private' },
  { key: 'collaborative', label: 'Collaborative' },
  { key: 'completed', label: 'Completed' },
];

function boardDuration(board: { startDate: string | null; endDate: string | null }) {
  if (!board.startDate || !board.endDate) return null;
  const start = new Date(board.startDate).getTime();
  const end = new Date(board.endDate).getTime();
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return null;
  const days = Math.round((end - start) / 86_400_000) + 1;
  if (days < 1 || days > 60) return null;
  return `${days} ${days === 1 ? 'day' : 'days'}`;
}

function toCard(board: MyBoard): BoardCardModel {
  const theme = board.experienceType ? EXPERIENCE_THEMES[board.experienceType] : null;
  const places = `${board.itemCount} ${board.itemCount === 1 ? 'place' : 'places'}`;
  const duration = boardDuration(board);
  return {
    id: board.id,
    coverImageUrl: board.coverImageUrl,
    title: board.title,
    destination: board.destination,
    badge:
      board.category?.name ??
      theme?.label ??
      (board.visibility === 'PRIVATE' ? 'Private' : null),
    meta: [places, duration].filter(Boolean).join(' · '),
    owner: null,
  };
}

/** Today's board whose date range contains now, with day-of-trip progress. */
function findActiveTrip(boards: MyBoard[]) {
  const dayMs = 86_400_000;
  const now = Date.now();
  const todayStart = Math.floor(now / dayMs) * dayMs;
  for (const board of boards) {
    if (!board.role || board.archivedAt || board.completedAt || !board.startDate || !board.endDate) continue;
    const start = new Date(board.startDate).getTime();
    const end = new Date(board.endDate).getTime();
    if (Number.isNaN(start) || Number.isNaN(end)) continue;
    const startDay = Math.floor(start / dayMs) * dayMs;
    const endDay = Math.floor(end / dayMs) * dayMs;
    if (todayStart >= startDay && todayStart <= endDay) {
      const day = Math.floor((todayStart - startDay) / dayMs) + 1;
      const total = (endDay - startDay) / dayMs + 1;
      return { board, day, total };
    }
  }
  return null;
}

export default function ProfileScreen() {
  const theme = useTheme();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>('boards');
  const [filter, setFilter] = useState<Filter>('all');
  const toast = useToastStore((state) => state.showToast);

  const meQuery = useQuery({ queryKey: queryKeys.me(), queryFn: api.me });
  const user = meQuery.data?.user;

  const profileQuery = useQuery({
    queryKey: queryKeys.profile(user?.id ?? '', user?.id),
    queryFn: () => api.getProfile(user!.id),
    enabled: Boolean(user),
  });

  const myBoardsQuery = useQuery({
    queryKey: queryKeys.boards.mine(),
    queryFn: api.getMyBoards,
    enabled: Boolean(user),
  });

  const savedQuery = useQuery({
    queryKey: queryKeys.boards.saved(),
    queryFn: api.getSavedBoards,
    enabled: Boolean(user),
  });

  const experiencesQuery = useQuery({
    queryKey: queryKeys.experiences.feed(user?.id),
    queryFn: ({ signal }) => api.getExperiences({ authorId: user!.id, limit: 6 }, signal),
    enabled: Boolean(user),
  });

  const profile = profileQuery.data;
  const myBoards = useMemo(() => (myBoardsQuery.data ?? []).filter((board) => board.role), [myBoardsQuery.data]);
  const savedBoards = useMemo(() => savedQuery.data ?? [], [savedQuery.data]);
  const trips = useMemo(
    () => myBoards.filter((b) => b.boardType === 'ITINERARY' && (b.experienceType ?? 'TRIP') === 'TRIP'),
    [myBoards],
  );
  const activeTrip = useMemo(() => findActiveTrip(trips), [trips]);

  const visibleBoards = useMemo(() => {
    if (tab === 'saved') return savedBoards;
    return myBoards.filter((board) => {
      if (filter === 'public') return board.visibility === 'PUBLIC';
      if (filter === 'private') return board.visibility === 'PRIVATE';
      if (filter === 'collaborative') return board.role !== 'OWNER' || board.memberCount > 1;
      if (filter === 'completed') return Boolean(board.completedAt);
      return true;
    });
  }, [filter, myBoards, savedBoards, tab]);

  const cards = useMemo(() => visibleBoards.map(toCard), [visibleBoards]);

  if (!user) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
        <View style={styles.center}>
          {meQuery.isError ? <PillButton label="Retry profile" onPress={() => void meQuery.refetch()} /> : <LoadingSection for="profile" />}
        </View>
      </SafeAreaView>
    );
  }

  const handle = user.name;
  const interests = (user.onboardingInterests ?? [])
    .map((key) => ONBOARDING_INTEREST_LABELS[key as OnboardingInterest])
    .filter(Boolean);

  const stats = [
    {
      label: 'Boards',
      value: myBoards.length,
      onPress: () => {
        setTab('boards');
        setFilter('all');
      },
    },
    {
      label: 'Followers',
      value: profile?.followerCount ?? 0,
      onPress: () => router.push({ pathname: '/connections/[id]', params: { id: user.id, tab: 'followers' } } as Href),
    },
    {
      label: 'Following',
      value: profile?.followingCount ?? 0,
      onPress: () => router.push({ pathname: '/connections/[id]', params: { id: user.id, tab: 'following' } } as Href),
    },
  ];

  const emptyText =
    tab === 'saved'
      ? 'Boards you save will live here.'
      : filter === 'all'
        ? 'No boards yet — create your first plan.'
        : 'No boards match this filter.';

  const shareProfile = async () => {
    const origin = process.env.EXPO_PUBLIC_WEB_URL?.trim() || 'https://travel-board.app';
    try {
      await Share.share({ message: `${user.name} on Outscout\n${origin.replace(/\/$/, '')}/u/${user.id}` });
    } catch {
      toast('Couldn’t open sharing. Try again.', 'error');
    }
  };

  const header = (
    <View style={styles.header}>
      <Reveal>
        <ProfileSummary
          name={user.name}
          avatarUrl={user.avatarUrl}
          homeBase={user.homeBase}
          bio={user.bio}
          interests={interests}
          stats={stats}
        />
      </Reveal>

      <Reveal delay={60} style={styles.actions}>
        <PillButton label="Edit profile" onPress={() => router.push('/settings')} style={styles.flexButton} />
        <PillButton
          variant="ghost"
          label="Share profile"
          backgroundColor={theme.surfaceCard}
          textColor={theme.text}
          style={[styles.flexButton, { borderColor: theme.borderSubtle }]}
          onPress={() => void shareProfile()}
        />
      </Reveal>

      <Reveal delay={100} style={styles.experienceSection}>
        <View style={styles.experienceHeader}>
          <ThemedText type="smallBold" accessibilityRole="header">Experiences</ThemedText>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Share an experience"
            hitSlop={8}
            onPress={() => router.push('/experience/new' as Href)}
          >
            <ThemedText type="smallBold" themeColor="textSecondary">Share a tip</ThemedText>
          </Pressable>
        </View>
        {experiencesQuery.isPending ? (
          <LoadingSection for="following" compact />
        ) : experiencesQuery.isError ? (
          <PillButton compact variant="ghost" label="Retry experiences" onPress={() => void experiencesQuery.refetch()} />
        ) : (experiencesQuery.data?.items.length ?? 0) === 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Share an experience"
            onPress={() => router.push('/experience/new' as Href)}
            style={[styles.experienceEmpty, { backgroundColor: theme.backgroundElement, borderColor: theme.borderSubtle }]}
          >
            <ThemedText type="smallBold">Share one useful thing about a place.</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">Your tips appear here and on your profile.</ThemedText>
          </Pressable>
        ) : (
          <FlatList
            horizontal
            data={experiencesQuery.data?.items ?? []}
            keyExtractor={(item) => item.id}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.experienceRow}
            renderItem={({ item }) => (
              <ExperienceCard
                post={item}
                compact
                onDeleted={() => void queryClient.invalidateQueries({ queryKey: queryKeys.experiences.all() })}
              />
            )}
          />
        )}
      </Reveal>

      {activeTrip ? (
        <Reveal delay={140}>
          <Pressable
            onPress={() => router.push({ pathname: '/board/[id]', params: { id: activeTrip.board.id, entry: 'editor' } })}
            style={({ pressed }) => [
              styles.tripCard,
              { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle },
              Shadows.card,
              pressed && styles.pressed,
            ]}
          >
            <View style={styles.tripTop}>
              <View style={styles.tripLabel}>
                <View style={[styles.tripDot, { backgroundColor: theme.accent }]} />
                <ThemedText type="smallBold" style={{ color: theme.accent, letterSpacing: 0.8, fontSize: 11 }}>
                  ACTIVE TRIP
                </ThemedText>
              </View>
              <ThemedText type="small" themeColor="textSecondary">
                Day {activeTrip.day} of {activeTrip.total}
              </ThemedText>
            </View>
            <View style={styles.tripMain}>
              <View style={{ flex: 1, gap: 2 }}>
                <ThemedText type="smallBold" numberOfLines={1} style={styles.tripTitle}>
                  {activeTrip.board.title}
                </ThemedText>
                <View style={styles.tripMeta}>
                  <Ionicons name="people-outline" size={13} color={theme.textSecondary} />
                  <ThemedText type="small" themeColor="textSecondary">
                    {Math.max((activeTrip.board.memberCount ?? 1) - 1, 0)} collaborators ·{' '}
                    {activeTrip.board.destination ?? 'No destination'}
                  </ThemedText>
                </View>
              </View>
              <View style={[styles.liveRoute, { backgroundColor: theme.backgroundElement }]}>
                <Ionicons name="map-outline" size={14} color={theme.text} />
                <ThemedText type="smallBold" style={{ fontSize: 12 }}>Open board</ThemedText>
              </View>
            </View>
          </Pressable>
        </Reveal>
      ) : null}

      <Reveal delay={180} style={[styles.tabs, { borderBottomColor: theme.borderSubtle }]}>
        {TABS.map((t) => {
          const active = t.key === tab;
          const count = t.key === 'boards' ? myBoards.length : t.key === 'saved' ? savedBoards.length : null;
          return (
            <Pressable
              key={t.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => {
                if (t.key === 'savedPlaces') {
                  router.push('/saved-places' as Href);
                  return;
                }
                if (!active) hapticFeedback('selection');
                setTab(t.key);
              }}
              style={[styles.tabItem, active && { borderBottomColor: theme.text }]}
            >
              <ThemedText type="smallBold" themeColor={active ? 'text' : 'textSecondary'} numberOfLines={1}>
                {t.label}{count != null ? ` ${count}` : ''}
              </ThemedText>
            </Pressable>
          );
        })}
      </Reveal>

      {tab === 'boards' ? (
        <Reveal delay={200} style={styles.filters}>
          {FILTERS.map((item) => (
            <Chip
              key={item.key}
              label={item.label}
              active={filter === item.key}
              onPress={() => setFilter(item.key)}
            />
          ))}
        </Reveal>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top', 'left', 'right']}>
      <ScreenHeader
        variant="large"
        title={handle}
        actions={
          <>
            <IconButton icon="add" label="Create plan" onPress={() => router.push('/board/create')} size={40} />
            <IconButton icon="share-outline" label="Share profile" onPress={() => void shareProfile()} size={40} />
            <IconButton icon="settings-outline" label="Settings" onPress={() => router.push('/settings')} size={40} />
          </>
        }
      />

      <FlashList
        data={cards}
        keyExtractor={(item) => item.id}
        numColumns={2}
        ListHeaderComponent={header}
        renderItem={({ item }) => (
          <View style={styles.cell}>
            <BoardCard
              board={item}
              variant="stacked"
              onPress={() => router.push(
                tab === 'saved'
                  ? `/board/${item.id}`
                  : { pathname: '/board/[id]', params: { id: item.id, entry: 'editor' } },
              )}
            />
          </View>
        )}
        contentContainerStyle={[styles.listContent, { paddingBottom: BottomTabInset + Spacing.six }]}
        ListEmptyComponent={
          <View style={styles.empty}>
            <ThemedText type="small" themeColor="textSecondary" style={styles.emptyText}>{emptyText}</ThemedText>
            {tab === 'boards' && filter === 'all' ? (
              <PillButton compact label="Create a plan" onPress={() => router.push('/board/create')} />
            ) : null}
          </View>
        }
        showsVerticalScrollIndicator={false}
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
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  listContent: { paddingHorizontal: Spacing.three, paddingTop: 0 },
  cell: { padding: Spacing.half, flex: 1 },
  header: { marginBottom: Spacing.two, gap: Spacing.three },
  pressed: { opacity: 0.8, transform: [{ scale: 0.98 }] },
  actions: { flexDirection: 'row', gap: Spacing.two },
  flexButton: { flex: 1 },
  experienceSection: { gap: Spacing.two },
  experienceHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  experienceRow: { gap: Spacing.three, paddingRight: Spacing.four },
  experienceEmpty: { gap: Spacing.one, padding: Spacing.three, borderRadius: Radius.lg, borderWidth: StyleSheet.hairlineWidth },
  tripCard: { borderRadius: Radius.lg, borderWidth: 1, padding: Spacing.three, gap: Spacing.two },
  tripTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  tripLabel: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  tripDot: { width: 7, height: 7, borderRadius: 4 },
  tripMain: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  tripTitle: { fontSize: 14 },
  tripMeta: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  liveRoute: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two - 2,
    borderRadius: Radius.full,
  },
  tabs: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 42,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
    paddingHorizontal: 2,
  },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.one + 2 },
  empty: { alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.five },
  emptyText: { textAlign: 'center' },
});
