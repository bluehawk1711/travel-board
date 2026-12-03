import { Ionicons } from '@/components/ui/brand-icons';
import { MenuView } from '@expo/ui/community/menu';
import { Image } from 'expo-image';
import { ScrollView, StyleSheet, View, Pressable } from 'react-native';

import { IconButton } from '@/components/ui/icon-button';
import { PillButton } from '@/components/ui/pill-button';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { TYPE_META } from '@/lib/board-display';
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
  onPlace: (place: CatalogPlace) => void;
}

export function ItineraryWorkspace({
  board, selectedDay, dateRange, actions, places, placesLoading, placesFailed,
  onRetryPlaces, onBack, onDay, onMap, onMembers, onShare, onAdd, onStop, onPlace,
}: Props) {
  const theme = useTheme();
  const dayIndex = Math.max(0, board.sections.findIndex((section) => section.id === selectedDay));
  const day = board.sections[dayIndex];
  const dayTitle = day?.title ?? 'Itinerary';

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <IconButton icon="chevron-back" label="Back" size={48} onPress={onBack} />
        <ThemedText accessibilityRole="header" type="subtitle" numberOfLines={2} style={styles.dayTitle}>
          {dayTitle}
        </ThemedText>
        <View style={styles.headerSpacer} />
      </View>

      {day?.items.length ? (
        <View style={styles.grid}>
          {day.items.map((item) => (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityLabel={`${TYPE_META[item.type].label}: ${item.title}`}
              onPress={() => onStop(item)}
              style={({ pressed }) => [styles.stop, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }, pressed && styles.pressed]}
            >
              {item.imageUrl ? (
                <Image source={{ uri: item.imageUrl }} style={styles.stopImage} contentFit="cover" recyclingKey={item.id} />
              ) : (
                <View style={[styles.stopIcon, { backgroundColor: theme.backgroundElement }]}>
                  <Ionicons name={TYPE_META[item.type].icon} size={21} color={theme.primary} />
                </View>
              )}
              <View style={styles.stopCopy}>
                <ThemedText type="smallBold" numberOfLines={2}>{item.title}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                  {[TYPE_META[item.type].label, item.startTime].filter(Boolean).join(' · ')}
                </ThemedText>
              </View>
            </Pressable>
          ))}
        </View>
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

      <View style={[styles.trip, { borderColor: theme.borderSubtle }]}>
        <View style={styles.row}>
          <ThemedText accessibilityRole="header" type="title" style={styles.tripTitle}>{board.title}</ThemedText>
          <MenuView
            actions={actions.map(({ key, label, danger }) => ({ id: key, title: label, attributes: { destructive: danger } }))}
            onPressAction={({ nativeEvent }) => actions.find((action) => action.key === nativeEvent.event)?.onPress()}
          >
            <View accessible accessibilityRole="button" accessibilityLabel="Board options" style={[styles.menu, { backgroundColor: theme.backgroundElement }]}>
              <Ionicons name="ellipsis-horizontal" size={22} color={theme.text} />
            </View>
          </MenuView>
        </View>
        <View style={styles.row}>
          <View style={styles.tripInfo}>
            {board.destination ? <ThemedText type="smallBold" numberOfLines={2}>{board.destination}</ThemedText> : null}
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>{dateRange ?? 'Dates open'}</ThemedText>
          </View>
          <IconButton icon="people-outline" label="Board members" size={48} onPress={onMembers} />
          <PillButton label="Share" variant="secondary" onPress={onShare} />
        </View>
        <PillButton label={day ? 'Add places' : 'Add day'} onPress={onAdd} icon={<Ionicons name="add" size={21} color={theme.onPrimary} />} />
      </View>

      {day && (places.length > 0 || placesLoading || placesFailed) ? (
        <View style={styles.suggestions}>
          <ThemedText accessibilityRole="header" type="subtitle">Places to consider</ThemedText>
          {placesLoading ? <ThemedText type="small" themeColor="textSecondary">Finding places…</ThemedText> : null}
          {placesFailed ? <PillButton label="Retry places" variant="ghost" onPress={onRetryPlaces} /> : null}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.suggestionRow}>
            {places.map((place) => (
              <Pressable key={place.id} accessibilityRole="button" accessibilityLabel={`Add ${place.name}`} onPress={() => onPlace(place)} style={styles.suggestion}>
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
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: Spacing.three },
  stop: { width: '48.5%', minHeight: 104, borderWidth: StyleSheet.hairlineWidth, borderRadius: Radius.lg, overflow: 'hidden' },
  stopImage: { width: '100%', height: 86 },
  stopIcon: { marginTop: Spacing.three, marginLeft: Spacing.three, alignSelf: 'flex-start', padding: Spacing.two, borderRadius: Radius.md },
  stopCopy: { padding: Spacing.three, gap: Spacing.one },
  pressed: { opacity: 0.75 },
  empty: { alignItems: 'center', padding: Spacing.five, gap: Spacing.two, borderWidth: StyleSheet.hairlineWidth, borderRadius: Radius.lg },
  center: { textAlign: 'center' },
  dayBar: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  days: { gap: Spacing.two },
  day: { width: 48, height: 48, justifyContent: 'center', alignItems: 'center', borderRadius: 24 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  trip: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: Spacing.four, gap: Spacing.three },
  tripTitle: { flex: 1, fontSize: 32, lineHeight: 38 },
  tripInfo: { flex: 1 },
  menu: { minWidth: 48, minHeight: 48, justifyContent: 'center', alignItems: 'center', borderRadius: 24 },
  suggestions: { gap: Spacing.three },
  suggestionRow: { gap: Spacing.three },
  suggestion: { width: 116, gap: Spacing.one },
  suggestionImage: { width: '100%', height: 82, borderRadius: Radius.md },
});
