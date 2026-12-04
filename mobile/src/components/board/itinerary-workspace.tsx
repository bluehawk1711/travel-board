import { LoadingSection } from '@/components/ui/loading-section';
import { Ionicons } from '@/components/ui/brand-icons';
import { Image } from 'expo-image';
import { useCallback, useState } from 'react';
import { Linking, ScrollView, StyleSheet, View, Pressable } from 'react-native';

import { IconButton } from '@/components/ui/icon-button';
import { AnchoredMenu } from '@/components/ui/anchored-menu';
import { PillButton } from '@/components/ui/pill-button';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { GlassSurface } from '@/components/premium/glass';
import { SortableStopGrid } from '@/components/board/sortable-stop-grid';
import { boardCoverPlaceholder } from '@/constants/board-cover';
import { sectionDate } from '@/lib/board-display';
import type { BoardDetail, BoardItem } from '@/lib/board-types';
import type { CatalogPlace } from '@/lib/types';

interface WorkspaceAction {
  key: string;
  label: string;
  onPress: () => void;
  danger?: boolean;
}

interface Props {
  board: BoardDetail;
  selectedDay: string | null;
  dateRange: string | null;
  actions: WorkspaceAction[];
  places: CatalogPlace[];
  placesLoading: boolean;
  placesFailed: boolean;
  onRetryPlaces: () => void;
  onBack: () => void;
  onDay: (id: string) => void;
  onMap: () => void;
  onMembers: () => void;
  onShare: () => void;
  onAdd: () => void;
  onStop: (item: BoardItem) => void;
  onReorder?: (day: string, ids: string[]) => void;
  onPlace: (place: CatalogPlace) => void;
}

export function ItineraryWorkspace({
  board, selectedDay, dateRange, actions, places, placesLoading, placesFailed,
  onRetryPlaces, onBack, onDay, onMap, onMembers, onShare, onAdd, onStop, onPlace, onReorder,
}: Props) {
  const theme = useTheme();
  const [dragging, setDragging] = useState(false);
  const dayIndex = Math.max(0, board.sections.findIndex((section) => section.id === selectedDay));
  const day = board.sections[dayIndex];
  const dayId = day?.id;
  const reorderDay = useCallback((ids: string[]) => {
    if (dayId) onReorder?.(dayId, ids);
  }, [dayId, onReorder]);
  const coverCredit = board.coverCredit;
  const dayTitle = day?.title ?? 'Itinerary';
  const displayDate = day ? sectionDate(board.startDate, dayIndex) : null;

  return (
    <ScrollView scrollEnabled={!dragging} style={styles.scroll} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <IconButton icon="chevron-back" label="Back" size={48} onPress={onBack} />
        <View style={styles.dayTitle}>
          <ThemedText accessibilityRole="header" type="subtitle" numberOfLines={2} style={styles.center}>{dayTitle}</ThemedText>
          {displayDate ? <ThemedText type="small" themeColor="textSecondary" style={styles.center}>{displayDate}</ThemedText> : null}
        </View>
        <View style={styles.headerSpacer} />
      </View>

      {day?.items.length ? (
        <SortableStopGrid items={day.items} onOpen={onStop} onDrag={setDragging} onReorder={onReorder ? reorderDay : undefined} />
      ) : (
        <View style={[styles.empty, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
          <Ionicons name="footsteps-outline" color={theme.primary} size={23} />
          <ThemedText type="smallBold">{day ? 'No stops yet' : 'Start with a day'}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
            {day ? 'Add a place, a note, or something you want to remember.' : 'Create a day to start planning this trip.'}
          </ThemedText>
        </View>
      )}

      <View style={styles.dayBar}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.days}>
          {board.sections.map((section, index) => (
            <Pressable
              key={section.id}
              accessibilityRole="tab"
              accessibilityLabel={section.title}
              accessibilityState={{ selected: index === dayIndex }}
              onPress={() => onDay(section.id)}
              style={[styles.day, { backgroundColor: index === dayIndex ? theme.primaryContainer : theme.backgroundElement }]}
            >
              <ThemedText type="smallBold">{index + 1}</ThemedText>
            </Pressable>
          ))}
        </ScrollView>
        <PillButton label="View map" variant="ghost" onPress={onMap} icon={<Ionicons name="map-outline" size={17} color={theme.text} />} />
      </View>

      <GlassSurface style={[styles.trip, { borderColor: theme.borderSubtle }]}>
        <Image source={board.coverImageUrl ?? boardCoverPlaceholder} style={StyleSheet.absoluteFill} blurRadius={24} contentFit="cover" />
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: theme.surfaceCard + 'E8' }]} />
        <View style={styles.row}>
          <ThemedText accessibilityRole="header" type="title" style={styles.tripTitle}>{board.title}</ThemedText>
          <AnchoredMenu label="Board options" actions={actions} />
        </View>
        <View style={styles.row}>
          <View style={styles.tripInfo}>
            {board.destination ? <ThemedText type="smallBold" numberOfLines={2}>{board.destination}</ThemedText> : null}
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>{dateRange ?? 'Dates open'}</ThemedText>
          </View>
          <IconButton icon="people-outline" label="Board members" size={48} onPress={onMembers} />
          <PillButton label="Share" variant="secondary" onPress={onShare} />
        </View>
        {coverCredit ? (
          <View style={styles.credit}>
            <ThemedText type="small" themeColor="textSecondary">Cover photo</ThemedText>
            <ThemedText type="small" accessibilityRole="link" onPress={() => void Linking.openURL(coverCredit.sourceUrl)} style={styles.creditLink}>{coverCredit.attribution}</ThemedText>
            <ThemedText type="small" accessibilityRole="link" onPress={() => void Linking.openURL(coverCredit.licenseUrl)} style={styles.creditLink}>License</ThemedText>
          </View>
        ) : null}
        <PillButton label={day ? 'Add places' : 'Add day'} onPress={onAdd} icon={<Ionicons name="add" size={21} color={theme.onPrimary} />} />
      </GlassSurface>

      {day && (places.length > 0 || placesLoading || placesFailed) ? (
        <View style={styles.suggestions}>
          <ThemedText accessibilityRole="header" type="subtitle">Places to consider</ThemedText>
          {placesLoading ? <LoadingSection for="places" /> : null}
          {placesFailed ? <PillButton label="Retry places" variant="ghost" onPress={onRetryPlaces} /> : null}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.suggestionRow}>
            {places.map((place) => (
              <Pressable key={place.id} accessibilityRole="button" accessibilityLabel={`Choose a day for ${place.name}`} onPress={() => onPlace(place)} style={styles.suggestion}>
                {place.primaryImageUrl ? (
                  <Image source={{ uri: place.primaryImageUrl }} style={[styles.suggestionImage, { backgroundColor: theme.backgroundElement }]} contentFit="cover" recyclingKey={place.id} />
                ) : (
                  <View style={[styles.suggestionImage, styles.menu, { backgroundColor: theme.backgroundElement }]}>
                    <Ionicons name="location-outline" size={22} color={theme.primary} />
                  </View>
                )}
                <ThemedText type="smallBold" numberOfLines={2}>{place.name}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>{place.city.name}</ThemedText>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: Spacing.four, paddingTop: Spacing.two, paddingBottom: Spacing.six, gap: Spacing.four },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  dayTitle: { flex: 1, textAlign: 'center' },
  headerSpacer: { width: 48 },
  empty: { alignItems: 'center', padding: Spacing.five, gap: Spacing.two, borderWidth: StyleSheet.hairlineWidth, borderRadius: Radius.lg },
  center: { textAlign: 'center' },
  dayBar: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  days: { gap: Spacing.two },
  day: { width: 48, height: 48, justifyContent: 'center', alignItems: 'center', borderRadius: 24 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  trip: { borderWidth: StyleSheet.hairlineWidth, padding: Spacing.three, gap: Spacing.three },
  tripTitle: { flex: 1, fontSize: 32, lineHeight: 38 },
  tripInfo: { flex: 1 },
  credit: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Spacing.two },
  creditLink: { textDecorationLine: 'underline' },
  menu: { minWidth: 48, minHeight: 48, justifyContent: 'center', alignItems: 'center', borderRadius: 24 },
  suggestions: { gap: Spacing.three },
  suggestionRow: { gap: Spacing.three },
  suggestion: { width: 116, gap: Spacing.one },
  suggestionImage: { width: '100%', height: 82, borderRadius: Radius.md },
});
