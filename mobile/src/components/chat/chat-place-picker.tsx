import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { UI_MESSAGES } from '@travel-board/shared';

import { ThemedText } from '@/components/themed-text';
import { AppSheet } from '@/components/ui/app-sheet';
import { Ionicons } from '@/components/ui/brand-icons';
import { EmptySection } from '@/components/ui/empty-section';
import { LoadingSection } from '@/components/ui/loading-section';
import { PillButton } from '@/components/ui/pill-button';
import { SearchField } from '@/components/ui/search-field';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import type { CatalogPlace } from '@/lib/types';

/** Search the catalog and attach one place to the chat draft. */
export function ChatPlacePickerSheet({
  onClose,
  onPick,
}: {
  onClose: () => void;
  onPick: (place: CatalogPlace) => void;
}) {
  const theme = useTheme();
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => setQuery(input.trim()), 250);
    return () => clearTimeout(timer);
  }, [input]);

  const placesQuery = useQuery({
    queryKey: ['chat', 'place-share', query],
    queryFn: ({ signal }) =>
      api.getCatalogPlaces(
        { q: query || undefined, limit: 20, providerFallback: false },
        signal,
      ),
    staleTime: 60_000,
  });
  const places = placesQuery.data?.items ?? [];

  return (
    <AppSheet
      title={UI_MESSAGES.CHAT.SHARE_PLACE}
      onClose={onClose}
      expanded
    >
      <SearchField
        value={input}
        onChangeText={setInput}
        placeholder={UI_MESSAGES.CHAT.PLACE_SEARCH}
        autoFocus
      />
      {placesQuery.isPending ? (
        <LoadingSection for="places" />
      ) : placesQuery.isError ? (
        <View style={styles.status}>
          <ThemedText
            type="small"
            accessibilityRole="alert"
            style={{ color: theme.danger }}
          >
            {UI_MESSAGES.CHAT.PLACES_FAILED}
          </ThemedText>
          <PillButton
            compact
            variant="ghost"
            label={UI_MESSAGES.COMMON.RETRY}
            onPress={() => void placesQuery.refetch()}
          />
        </View>
      ) : places.length === 0 ? (
        <EmptySection
          icon="location-outline"
          title={UI_MESSAGES.CHAT.PLACE_SEARCH_EMPTY}
        />
      ) : (
        <View>
          {places.map((place) => {
            const subtitle = [place.city?.name, place.category?.name]
              .filter(Boolean)
              .join(' · ');
            return (
              <Pressable
                key={place.id}
                accessibilityRole="button"
                accessibilityLabel={`Share ${place.name}`}
                onPress={() => onPick(place)}
                style={({ pressed }) => [
                  styles.row,
                  { borderColor: theme.borderSubtle },
                  pressed && { backgroundColor: theme.chatMuted },
                ]}
              >
                <View
                  style={[
                    styles.thumb,
                    { backgroundColor: theme.backgroundElement },
                  ]}
                >
                  {place.primaryImageUrl ? (
                    <Image
                      source={place.primaryImageUrl}
                      style={StyleSheet.absoluteFill}
                      contentFit="cover"
                      transition={120}
                    />
                  ) : (
                    <Ionicons
                      name="location-outline"
                      size={20}
                      color={theme.textSecondary}
                    />
                  )}
                </View>
                <View style={styles.copy}>
                  <ThemedText type="smallBold" numberOfLines={1}>
                    {place.name}
                  </ThemedText>
                  {subtitle ? (
                    <ThemedText
                      type="small"
                      themeColor="textSecondary"
                      numberOfLines={1}
                    >
                      {subtitle}
                    </ThemedText>
                  ) : null}
                </View>
                <Ionicons
                  name="add-circle-outline"
                  size={22}
                  color={theme.accent}
                />
              </Pressable>
            );
          })}
        </View>
      )}
    </AppSheet>
  );
}

const styles = StyleSheet.create({
  status: {
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.three,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.two,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  thumb: {
    width: 48,
    height: 48,
    borderRadius: Radius.md,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  copy: { flex: 1, minWidth: 0, gap: 2 },
});
