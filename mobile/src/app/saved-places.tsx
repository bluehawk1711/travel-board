import { Ionicons } from '@/components/ui/brand-icons';
import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenHeader } from '@/components/premium/screen-header';
import { ThemedText } from '@/components/themed-text';
import { PillButton } from '@/components/ui/pill-button';
import { LoadingSection } from '@/components/ui/loading-section';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import { useAuthStore } from '@/lib/auth-store';
import { queryKeys } from '@/lib/query-keys';

export default function SavedPlacesScreen() {
  const theme = useTheme();
  const router = useRouter();
  const queryClient = useQueryClient();
  const viewerId = useAuthStore((state) => state.user?.id);
  const places = useInfiniteQuery({
    queryKey: queryKeys.savedPlaces(),
    queryFn: ({ pageParam, signal }) =>
      api.getSavedPlaces(pageParam, 24, signal),
    initialPageParam: 0,
    getNextPageParam: (page) => page.nextOffset ?? undefined,
    enabled: Boolean(viewerId),
  });
  const remove = useMutation({
    mutationFn: (placeId: string) => api.removeSavedPlace(placeId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.savedPlaces() });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.savedPlaceIds(),
      });
    },
  });
  const rows = places.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: theme.background }]}
      edges={['top', 'left', 'right']}
    >
      <ScreenHeader title="Saved places" divider />
      {!viewerId ? (
        <View style={styles.empty}>
          <Ionicons name="bookmark-outline" size={40} color={theme.textSecondary} />
          <ThemedText type="subtitle" accessibilityRole="header">
            Sign in to keep a place shortlist
          </ThemedText>
          <PillButton
            label="Sign in"
            onPress={() => router.push('/(auth)/sign-in')}
          />
        </View>
      ) : places.isPending ? (
        <LoadingSection for="places" />
      ) : places.isError ? (
        <View style={styles.empty}>
          <ThemedText accessibilityRole="alert" themeColor="danger">
            Couldn’t load saved places.
          </ThemedText>
          <PillButton label="Try again" onPress={() => void places.refetch()} />
        </View>
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(item) => item.placeId}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="bookmark-outline" size={40} color={theme.textSecondary} />
              <ThemedText type="subtitle" accessibilityRole="header">
                No saved places yet
              </ThemedText>
              <ThemedText themeColor="textSecondary">
                Save places from the catalog to plan around them later.
              </ThemedText>
              <PillButton label="Browse places" onPress={() => router.push('/catalog')} />
            </View>
          }
          ListFooterComponent={
            places.hasNextPage ? (
              <PillButton
                label="Load more"
                variant="ghost"
                loading={places.isFetchingNextPage}
                onPress={() => void places.fetchNextPage()}
              />
            ) : null
          }
          renderItem={({ item }) => (
            <Pressable
              onPress={() =>
                router.push({ pathname: '/catalog', params: { place: item.placeId } })
              }
              style={({ pressed }) => [
                styles.card,
                {
                  backgroundColor: theme.surfaceCard,
                  borderColor: theme.borderSubtle,
                },
                pressed && styles.pressed,
              ]}
            >
              {item.snapshot.primaryImageUrl ? (
                <Image
                  source={item.snapshot.primaryImageUrl}
                  style={styles.thumb}
                  contentFit="cover"
                />
              ) : (
                <View
                  style={[styles.thumb, { backgroundColor: theme.backgroundElement }]}
                />
              )}
              <View style={styles.body}>
                <ThemedText type="smallBold" numberOfLines={2}>
                  {item.snapshot.name}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                  {item.snapshot.city.name} · {item.snapshot.category.name}
                </ThemedText>
              </View>
              <Pressable
                onPress={() => remove.mutate(item.placeId)}
                disabled={remove.isPending}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel={`Remove ${item.snapshot.name} from saved places`}
                style={styles.remove}
              >
                <Ionicons name="trash-outline" size={19} color={theme.textSecondary} />
              </Pressable>
            </Pressable>
          )}
        />
      )}
      {remove.isError ? (
        <ThemedText accessibilityRole="alert" themeColor="danger" style={styles.error}>
          Couldn’t remove that place. Try again.
        </ThemedText>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  list: { padding: Spacing.three, gap: Spacing.two },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    padding: Spacing.two,
    borderWidth: 1,
    borderRadius: Radius.lg,
  },
  pressed: { opacity: 0.85 },
  thumb: { width: 64, height: 64, borderRadius: Radius.md },
  body: { flex: 1, gap: 2 },
  remove: { padding: Spacing.two },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.three,
    padding: Spacing.five,
  },
  error: { paddingHorizontal: Spacing.three, paddingBottom: Spacing.three },
});
