import { LoadingSection } from '@/components/ui/loading-section';
import { useInfiniteQuery } from '@tanstack/react-query';
import { FlashList } from '@shopify/flash-list';
import { useRouter } from 'expo-router';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BoardCard, type BoardCardModel } from '@/components/board-card';
import { ScreenHeader } from '@/components/premium/screen-header';
import { PillButton } from '@/components/ui/pill-button';
import { ThemedText } from '@/components/themed-text';
import { BottomTabInset, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import { queryKeys } from '@/lib/query-keys';
import type { FeedItem } from '@/lib/types';

const PAGE_SIZE = 20;

function toCardModel(item: FeedItem): BoardCardModel {
  return {
    id: item.id,
    coverImageUrl: item.coverImageUrl,
    title: item.title,
    destination: item.destination,
    badge:
      item.category?.name ??
      (item.boardType === 'ITINERARY' ? 'Itinerary' : null),
    meta: `${item.itemCount} ${item.itemCount === 1 ? 'item' : 'items'} · ♥ ${item.likeCount} · ★ ${item.saveCount}`,
  };
}

export default function FollowingScreen() {
  const theme = useTheme();
  const router = useRouter();

  const query = useInfiniteQuery({
    queryKey: queryKeys.followingFeed(),
    queryFn: ({ pageParam }) =>
      api.getFollowingFeed(PAGE_SIZE, (pageParam as number) ?? 0),
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) =>
      lastPage.hasMore ? allPages.length * PAGE_SIZE : undefined,
  });

  const cards = (query.data?.pages.flatMap((page) => page.items) ?? []).map(
    toCardModel,
  );

  return (
    <SafeAreaView
      style={[styles.screen, { backgroundColor: theme.background }]}
      edges={['top', 'left', 'right']}
    >
      {/* Secondary destination (hidden dock tab) — premium back bar. */}
      <ScreenHeader title="Following" />

      {query.isError ? (
        <View style={styles.center}>
          <ThemedText themeColor="textSecondary" style={styles.centerText}>
            Couldn&apos;t load your feed.
          </ThemedText>
          <PillButton
            label="Retry"
            onPress={() => query.refetch()}
            variant="secondary"
          />
        </View>
      ) : (
        <FlashList
          data={cards}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <View style={styles.cell}>
              <BoardCard
                board={item}
                onPress={() => router.push(`/board/${item.id}`)}
              />
            </View>
          )}
          numColumns={2}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: BottomTabInset + Spacing.four },
          ]}
          onEndReached={() => {
            if (query.hasNextPage && !query.isFetchingNextPage) {
              query.fetchNextPage();
            }
          }}
          onEndReachedThreshold={0.5}
          refreshing={query.isRefetching}
          onRefresh={() => query.refetch()}
          ListEmptyComponent={
            query.isLoading ? null : (
              <ThemedText themeColor="textSecondary" style={styles.centerText}>
                Follow someone to see their boards here.
              </ThemedText>
            )
          }
          ListFooterComponent={
            query.isFetchingNextPage ? (
              <ActivityIndicator style={styles.footer} color={theme.textSecondary} />
            ) : null
          }
        />
      )}

      {query.isLoading && (
        <View style={styles.center}>
          <LoadingSection for="following" />
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  listContent: {
    paddingHorizontal: Spacing.two,
    paddingTop: Spacing.two,
  },
  cell: {
    padding: Spacing.one + Spacing.half,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.four,
    gap: Spacing.three,
  },
  centerText: { textAlign: 'center' },
  footer: { paddingVertical: Spacing.three },
});
