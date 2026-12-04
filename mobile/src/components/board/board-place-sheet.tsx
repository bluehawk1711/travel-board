import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { UI_MESSAGES } from '@travel-board/shared';

import { ThemedText } from '@/components/themed-text';
import { AppSheet } from '@/components/ui/app-sheet';
import { Ionicons } from '@/components/ui/brand-icons';
import { LoadingSection } from '@/components/ui/loading-section';
import { PillButton } from '@/components/ui/pill-button';
import { SearchField } from '@/components/ui/search-field';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import type { CatalogPlace } from '@/lib/types';

export function BoardPlaceSheet({
  day,
  destination,
  pendingPlaceId,
  error,
  onClose,
  onAdd,
  onNewItem,
}: {
  day: string;
  destination?: string;
  pendingPlaceId?: string;
  error?: string;
  onClose: () => void;
  onAdd: (place: CatalogPlace) => void;
  onNewItem: () => void;
}) {
  const theme = useTheme();
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');
  const search = input.trim().slice(0, 120);
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search), 250);
    return () => clearTimeout(timer);
  }, [search]);
  const places = useQuery({
    queryKey: ['catalog', 'board-place-picker', destination, query],
    queryFn: ({ signal }) => api.getCatalogPlaces({ q: query, destination, limit: 20 }, signal),
    staleTime: 60_000,
  });
  const loading = search !== query || places.isPending;
  return (
    <AppSheet title="Add places" onClose={onClose}>
      <ThemedText type="small" themeColor="textSecondary">{day}</ThemedText>
      <SearchField placeholder="Search places" value={input} onChangeText={setInput} />
      {error ? <ThemedText type="small" themeColor="danger" accessibilityRole="alert">{error}</ThemedText> : null}
      <PillButton variant="ghost" label="Add manually or add another item" disabled={Boolean(pendingPlaceId)} onPress={onNewItem} />
      {loading ? <LoadingSection for="places" /> : places.isError ? (
        <PillButton variant="ghost" label={UI_MESSAGES.COMMON.RETRY} onPress={() => void places.refetch()} />
      ) : places.data?.items.length ? (
        places.data.items.map((place) => (
          <Pressable
            key={place.id}
            accessibilityRole="button"
            accessibilityLabel={`Add ${place.name}`}
            accessibilityState={{ disabled: Boolean(pendingPlaceId), busy: pendingPlaceId === place.id }}
            disabled={Boolean(pendingPlaceId)}
            onPress={() => onAdd(place)}
            style={({ pressed }) => [styles.result, { backgroundColor: pressed ? theme.backgroundSelected : theme.backgroundElement }]}
          >
            {place.primaryImageUrl ? (
              <Image source={place.primaryImageUrl} contentFit="cover" style={styles.photo} recyclingKey={place.id} />
            ) : (
              <View style={[styles.photo, styles.placeholder, { backgroundColor: theme.surfaceCard }]}>
                <Ionicons name="location-outline" size={20} color={theme.textSecondary} />
              </View>
            )}
            <View style={styles.label}>
              <ThemedText type="smallBold" numberOfLines={2}>{place.name}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>{place.city.name}</ThemedText>
            </View>
            {pendingPlaceId === place.id ? (
              <ThemedText type="small" themeColor="textSecondary">Adding…</ThemedText>
            ) : (
              <Ionicons name="add" size={22} color={theme.text} />
            )}
          </Pressable>
        ))
      ) : <ThemedText type="small" themeColor="textSecondary">No places found.</ThemedText>}
    </AppSheet>
  );
}

const styles = StyleSheet.create({
  result: { flexDirection: 'row', alignItems: 'center', borderRadius: Radius.lg, padding: Spacing.two, gap: Spacing.three },
  photo: { width: 48, height: 48, borderRadius: Radius.md },
  placeholder: { alignItems: 'center', justifyContent: 'center' },
  label: { flex: 1, gap: Spacing.half },
});
