import { DRIVE_RADII, driveDistance, driveRevision, driveStatus, driveTime, type BoardDrive } from '@travel-board/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { AppSelect } from '@/components/ui/app-select';
import { LoadingSection } from '@/components/ui/loading-section';
import { Ionicons } from '@/components/ui/brand-icons';
import { PillButton } from '@/components/ui/pill-button';
import { ThemedInput } from '@/components/ui/themed-input';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import type { BoardSection } from '@/lib/board-types';

export function DriveSummary({ boardId, day, drive, busy, error, onCalculate, onSelect, onOpenPlace }: {
  boardId: string;
  day: BoardSection;
  drive?: BoardDrive;
  busy: boolean;
  error: string | null;
  onCalculate: () => void;
  onSelect: (id: string) => void;
  onOpenPlace: (id: string) => void;
}) {
  const theme = useTheme();
  const [showNearby, setShowNearby] = useState(false);
  const route = drive?.status === 'ready' ? drive : null;
  return (
    <View style={[styles.panel, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
      <View style={styles.row}>
        <ThemedText type="smallBold" style={styles.day} numberOfLines={1}>{day.title}</ThemedText>
        <PillButton compact label={route ? 'Recalculate' : 'Calculate drive'} onPress={onCalculate} disabled={busy} />
      </View>
      {busy ? <LoadingSection for="drive" /> : null}
      {error ? <ThemedText type="small" themeColor="danger" accessibilityRole="alert">{error}</ThemedText> : null}
      {drive && drive.status !== 'ready' ? <ThemedText type="small" themeColor="textSecondary">{driveStatus(drive.status)}</ThemedText> : null}
      {route ? (
        <>
          <View style={[styles.metrics, { backgroundColor: theme.backgroundElement }]}>
            {[
              ['Distance', driveDistance(route.distanceMeters)],
              ['Driving', driveTime(route.durationSeconds)],
              ['Stops', String(route.stopCount)],
            ].map(([label, value]) => (
              <View key={label} style={styles.metric}>
                <ThemedText type="small" themeColor="textSecondary">{label}</ThemedText>
                <ThemedText type="smallBold">{value}</ThemedText>
              </View>
            ))}
          </View>
          {showNearby ? <NearbyPlaces boardId={boardId} day={day} onOpenPlace={onOpenPlace} /> : (
          <ScrollView style={styles.legs} nestedScrollEnabled>
            {route.legs.map((leg) => (
              <Pressable
                key={leg.toId}
                accessibilityRole="button"
                onPress={() => onSelect(leg.toId)}
                style={[styles.leg, { borderColor: theme.borderSubtle }]}
              >
                <Ionicons name="car-outline" size={16} color={theme.info} />
                <View style={styles.day}>
                  <ThemedText type="smallBold" numberOfLines={1}>{day.items.find((item) => item.id === leg.toId)?.title}</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">{driveDistance(leg.distanceMeters)} · {driveTime(leg.durationSeconds)}</ThemedText>
                </View>
              </Pressable>
            ))}
          </ScrollView>
          )}
          <PillButton compact label={showNearby ? 'Show driving legs' : 'Find places along the drive'} variant="secondary" onPress={() => setShowNearby(!showNearby)} />
          <ThemedText type="small" themeColor="textSecondary" accessibilityRole="link" onPress={() => void Linking.openURL('https://www.openstreetmap.org/copyright')}>
            Route by OSRM · OpenStreetMap contributors
          </ThemedText>
        </>
      ) : null}
    </View>
  );
}

function NearbyPlaces({ boardId, day, onOpenPlace }: { boardId: string; day: BoardSection; onOpenPlace: (id: string) => void }) {
  const theme = useTheme();
  const [search, setSearch] = useState('');
  const [radius, setRadius] = useState<number>(5);
  const [criteria, setCriteria] = useState<{ radius: number; q: string } | null>(null);
  const query = useQuery({
    queryKey: ['board', boardId, 'drive-places', day.id, criteria, driveRevision(day.items)],
    queryFn: ({ signal }) => api.getDrivePlaces(boardId, day.id, criteria!.radius, criteria!.q, signal),
    enabled: Boolean(criteria),
    retry: false,
  });
  const searchRoute = () => {
    const q = search.trim();
    if (criteria?.q === q && criteria.radius === radius) void query.refetch();
    else setCriteria({ q, radius });
  };
  const saved = new Set(day.items.map((item) => item.placeId));
  const items = query.data?.items.filter((place) => !saved.has(place.id)) ?? [];
  return (
    <View style={styles.nearby}>
      <ThemedInput style={[styles.search, { backgroundColor: theme.backgroundElement }]} accessibilityLabel="Find a place along the drive" placeholder="Name, city or type" value={search} maxLength={120} returnKeyType="search" onChangeText={setSearch} onSubmitEditing={searchRoute} />
      <AppSelect label="Search radius" value={String(radius)}
        options={DRIVE_RADII.map((km) => ({ value: String(km), label: `${km} km` }))}
        onChange={(value) => setRadius(Number(value))} />
      <PillButton compact label="Search" disabled={query.isFetching} onPress={searchRoute} />
      {query.isFetching ? <LoadingSection for="places" /> : null}
      {query.isError ? <ThemedText type="small" themeColor="danger" accessibilityRole="alert">{query.error.message}</ThemedText> : null}
      {query.isSuccess && !items.length ? <ThemedText type="small" themeColor="textSecondary">No additional places match in the catalog.</ThemedText> : null}
      {query.data?.limited ? <ThemedText type="small" themeColor="textSecondary">Narrow your search for more specific matches.</ThemedText> : null}
      {items.length ? <ScrollView style={styles.legs} nestedScrollEnabled>
        {items.map((place) => <Pressable key={place.id} accessibilityRole="link" onPress={() => onOpenPlace(place.id)} style={[styles.leg, { borderColor: theme.borderSubtle }]}>
          <Ionicons name="location-outline" size={16} color={theme.info} />
          <View style={styles.day}>
            <ThemedText type="smallBold" numberOfLines={1}>{place.name}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">{driveDistance(place.distanceMeters)} from the route</ThemedText>
          </View>
        </Pressable>)}
      </ScrollView> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { padding: Spacing.two, gap: Spacing.two, borderWidth: 1, borderRadius: Radius.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  day: { flex: 1 },
  metrics: { flexDirection: 'row', borderRadius: Radius.md, padding: Spacing.two, gap: Spacing.one },
  metric: { flex: 1, gap: Spacing.half },
  legs: { maxHeight: 116 },
  nearby: { gap: Spacing.two },
  search: { minHeight: 40, borderRadius: Radius.md, paddingHorizontal: Spacing.two },
  leg: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.one, minHeight: 44, borderBottomWidth: StyleSheet.hairlineWidth },
});
