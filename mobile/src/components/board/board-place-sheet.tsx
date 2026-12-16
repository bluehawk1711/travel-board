import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { orderedTripDays, UI_MESSAGES } from '@travel-board/shared';

import { ThemedText } from '@/components/themed-text';
import { AppSheet } from '@/components/ui/app-sheet';
import { Ionicons } from '@/components/ui/brand-icons';
import { LoadingSection } from '@/components/ui/loading-section';
import { PillButton } from '@/components/ui/pill-button';
import { SearchField } from '@/components/ui/search-field';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import { sectionDate } from '@/lib/board-display';
import type { BoardDetail, BoardSection } from '@/lib/board-types';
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
    queryFn: ({ signal }) => api.getCatalogPlaces({ q: query, destination, limit: 20, providerFallback: true }, signal),
    staleTime: 0,
    gcTime: 0,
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
              <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>{place.city.name || place.formattedAddress}</ThemedText>
              {place.attribution?.length ? <ThemedText type="small" themeColor="textSecondary">Source: {place.attribution.join(', ')}</ThemedText> : null}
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

export function BoardPlaceDaySheet({ board, place, currentDayId, pendingDayId, error, onClose, onAdd }: {
  board: BoardDetail;
  place: CatalogPlace;
  currentDayId?: string;
  pendingDayId?: string | null;
  error?: string;
  onClose: () => void;
  onAdd: (day: BoardSection | null) => void;
}) {
  const theme = useTheme();
  return (
    <AppSheet title={UI_MESSAGES.BOARDS.SELECT_DAY_TITLE} onClose={onClose}>
      <View style={styles.result}>
        {place.primaryImageUrl ? <Image source={place.primaryImageUrl} style={styles.photo} contentFit="cover" /> : null}
        <View style={styles.label}>
          <ThemedText type="smallBold">{place.name}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">{place.city.name || place.formattedAddress}</ThemedText>
        </View>
      </View>
      {error ? <ThemedText type="small" themeColor="danger" accessibilityRole="alert">{error}</ThemedText> : null}
      {orderedTripDays(board.sections).map((day, index) => {
        const date = sectionDate(board.startDate, index);
        const alreadyAdded = day.items.some((item) => item.placeId === place.id);
        const busy = pendingDayId === day.id;
        const disabled = alreadyAdded || pendingDayId !== undefined;
        return (
          <Pressable
            key={day.id}
            accessibilityRole="button"
            accessibilityLabel={UI_MESSAGES.BOARDS.MAP_ADD_TO_DAY(day.title, index + 1)}
            accessibilityState={{ disabled, busy }}
            disabled={disabled}
            onPress={() => onAdd(day)}
            style={({ pressed }) => [
              styles.result,
              { backgroundColor: pressed || currentDayId === day.id ? theme.backgroundSelected : theme.backgroundElement },
            ]}
          >
            <Ionicons name="calendar-outline" size={21} color={theme.text} />
            <View style={styles.label}>
              <ThemedText type="smallBold">{day.title}</ThemedText>
              {date ? <ThemedText type="small" themeColor="textSecondary">{date}</ThemedText> : null}
            </View>
            {alreadyAdded || busy ? (
              <ThemedText type="small" themeColor="textSecondary">{busy ? 'Adding…' : 'Already added'}</ThemedText>
            ) : (
              <Ionicons name="add" size={22} color={theme.text} />
            )}
          </Pressable>
        );
      })}
      <PillButton label={pendingDayId === null ? 'Adding…' : 'Add to Unscheduled'} variant="secondary" disabled={pendingDayId !== undefined} onPress={() => onAdd(null)} />
    </AppSheet>
  );
}

const styles = StyleSheet.create({
  result: { flexDirection: 'row', alignItems: 'center', minHeight: 48, borderRadius: Radius.lg, padding: Spacing.two, gap: Spacing.three },
  photo: { width: 48, height: 48, borderRadius: Radius.md },
  placeholder: { alignItems: 'center', justifyContent: 'center' },
  label: { flex: 1, gap: Spacing.half },
});
