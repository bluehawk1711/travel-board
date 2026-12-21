import { useInfiniteQuery } from '@tanstack/react-query';
import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ExperienceCard } from '@/components/experiences/experience-card';
import { ScreenHeader } from '@/components/premium/screen-header';
import { ThemedText } from '@/components/themed-text';
import { EmptySection } from '@/components/ui/empty-section';
import { LoadingSection } from '@/components/ui/loading-section';
import { PillButton } from '@/components/ui/pill-button';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import { queryKeys } from '@/lib/query-keys';

export default function ExperiencesScreen() {
  const theme = useTheme();
  const router = useRouter();
  const [deleted, setDeleted] = useState<Set<string>>(new Set());
  const feed = useInfiniteQuery({
    queryKey: queryKeys.experiences.feed(),
    queryFn: ({ pageParam, signal }) =>
      api.getExperiences({ cursor: pageParam ?? undefined, limit: 12 }, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
  });
  const items = (feed.data?.pages.flatMap((page) => page.items) ?? []).filter(
    (post) => !deleted.has(post.id),
  );
  const refreshing = feed.isRefetching && !feed.isFetchingNextPage;

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top', 'left', 'right']}>
      <ScreenHeader
        title="Experiences"
        subtitle="Place tips from travelers"
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}
        actions={
          <PillButton
            compact
            label="Share"
            onPress={() => router.push('/experience/new' as Href)}
          />
        }
      />
      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void feed.refetch()}
            tintColor={theme.textSecondary}
          />
        }
        renderItem={({ item }) => (
          <ExperienceCard post={item} onDeleted={(id) => setDeleted((current) => new Set(current).add(id))} />
        )}
        onEndReached={() => {
          if (feed.hasNextPage && !feed.isFetchingNextPage) void feed.fetchNextPage();
        }}
        onEndReachedThreshold={0.4}
        ListHeaderComponent={
          <View style={[styles.intro, { backgroundColor: theme.backgroundElement, borderColor: theme.borderSubtle }]}>
            <ThemedText type="smallBold">One useful thing about a place.</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              Open the place, add it to a board, and keep planning without searching again.
            </ThemedText>
          </View>
        }
        ListEmptyComponent={
          feed.isPending ? (
            <LoadingSection for="experience" />
          ) : feed.isError ? (
            <View style={styles.state}>
              <ThemedText type="small" themeColor="danger" accessibilityRole="alert">
                Couldn’t load experiences. Check your connection and try again.
              </ThemedText>
              <PillButton variant="secondary" label="Retry" onPress={() => void feed.refetch()} />
            </View>
          ) : (
            <View style={styles.state}>
              <EmptySection icon="images-outline" title="No experiences yet" />
              <ThemedText type="small" themeColor="textSecondary" style={styles.centerText}>
                Share the first tip about a place you know well.
              </ThemedText>
              <PillButton label="Share your experience" onPress={() => router.push('/experience/new' as Href)} />
            </View>
          )
        }
        ListFooterComponent={
          feed.isFetchingNextPage ? (
            <View style={styles.footer}>
              <LoadingSection for="experience" compact />
            </View>
          ) : feed.isError && items.length > 0 ? (
            <View style={styles.footer}>
              <PillButton compact variant="ghost" label="Retry more" onPress={() => void feed.fetchNextPage()} />
            </View>
          ) : null
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  list: {
    paddingHorizontal: Spacing.four,
    paddingBottom: Spacing.six,
    gap: Spacing.three,
  },
  intro: {
    borderRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: Spacing.three,
    gap: Spacing.one,
    marginBottom: Spacing.one,
  },
  state: {
    paddingVertical: Spacing.six,
    gap: Spacing.three,
    alignItems: 'center',
  },
  centerText: {
    textAlign: 'center',
    maxWidth: 280,
  },
  footer: {
    paddingVertical: Spacing.three,
  },
});
