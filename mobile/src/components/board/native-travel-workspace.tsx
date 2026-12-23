import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, Switch, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { hapticFeedback } from '../../lib/haptics';
import * as Location from 'expo-location';
import Animated, { useAnimatedRef } from 'react-native-reanimated';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BOARD_READ_ONLY, BRAND_COLORS, comparePosition, driveDistance, driveRevision, driveTime, isDestination, minorInput, nearbyPlaceGroup, orderedTripDays, parseMinor,
  TRAVEL_MODES, UI_MESSAGES, visitingOrder, type TravelMode, type VisitPlacement,
} from '@travel-board/shared';
import { AppSheet } from '@/components/ui/app-sheet';
import { ActionRow } from '@/components/ui/action-row';
import { Avatar } from '@/components/avatar';
import { BoardComments } from '@/components/board-comments';
import { IconButton } from '@/components/ui/icon-button';
import { Ionicons } from '@/components/ui/brand-icons';
import { LoadingSection } from '@/components/ui/loading-section';
import { EmptySection } from '@/components/ui/empty-section';
import { Sortable } from '@/components/panelui/sortable';
import { PillButton } from '@/components/ui/pill-button';
import { AddToBoardModal } from '@/components/board/add-place-to-board';
import { PlaceMap } from '@/components/place-map';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, asPlaceResult } from '@/lib/api';
import { formatRange, sectionDate } from '@/lib/board-display';
import { dayAccent, dayBorder, dayTint, placeIconFor } from '@/lib/place-visuals';
import type { BoardDetail, BoardItem, BoardSection } from '@/lib/board-types';
import type { CatalogPlace } from '@/lib/types';
import type { MapRegion } from '@/lib/map-config';
import { queryKeys } from '@/lib/query-keys';
import { TravelBudget } from './travel-budget';
import { TravelItinerary } from './travel-itinerary';
import { TravelPhotoCredit, TripChoices, TripError, TripField, TripPanel, tripStyles } from './workspace-controls';

const tabs = [
  { id: 'board', label: 'Board', icon: 'grid-outline' },
  { id: 'itinerary', label: 'Itinerary', icon: 'calendar-outline' },
  { id: 'budget', label: 'Budget', icon: 'wallet-outline' },
  { id: 'map', label: 'Map', icon: 'map-outline' },
  { id: 'updates', label: 'Updates', icon: 'notifications-outline' },
] as const;

export type TravelTab = (typeof tabs)[number]['id'];

export function TravelVisitDetails({ board, item, editable, close, saved, showMap, showPlace, remove, move }: {
  board: BoardDetail; item: BoardItem; editable: boolean; close: () => void; saved: () => void;
  showMap: () => void; showPlace?: () => void; remove: () => void; move: (item: BoardItem, placement: VisitPlacement) => Promise<boolean>;
}) {
  const theme = useTheme();
  const client = useQueryClient();
  const [title, setTitle] = useState(item.title);
  const initialDay = board.sections.find((section) => section.id === item.sectionId)?.isUnscheduled ? '' : item.sectionId;
  const [day, setDay] = useState(initialDay);
  const [time, setTime] = useState(item.startTime ?? '');
  const [duration, setDuration] = useState(item.visit?.durationMinutes?.toString() ?? '');
  const [notes, setNotes] = useState(item.visit?.notes ?? '');
  const [locked, setLocked] = useState(Boolean(item.visit?.arrivalLocked));
  const [visited, setVisited] = useState(item.visit?.status === 'visited');
  const [credit, setCredit] = useState(false);
  const currency = board.currency ?? 'INR';
  const [cost, setCost] = useState(item.visit?.estimatedCostMinor == null ? '' : minorInput(item.visit.estimatedCostMinor, currency));
  const estimate = cost.trim() ? parseMinor(cost, currency) : null;
  const invalid = !title.trim() || Boolean(time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) ||
    Boolean(cost.trim() && estimate === null) || Boolean(duration && (!/^\d+$/.test(duration) || Number(duration) < 5 || Number(duration) > 1440));
  const commit = useMutation({
    mutationFn: async () => {
      await api.updateItem(board.id, item.sectionId, item.id, { title: title.trim(), startTime: time || null, visit: {
        status: visited ? 'visited' : 'planned', notes: notes.trim() || null, arrivalLocked: Boolean(locked && time),
        durationMinutes: duration ? Number(duration) : null, estimatedCostMinor: estimate,
      } });
      if (initialDay !== day) return move(item, { sectionId: day || null });
      return true;
    },
    onSuccess: (moved) => {
      void client.invalidateQueries({ queryKey: queryKeys.board(board.id) });
      if (moved) saved();
    },
  });
  const current = board.sections.find((section) => section.id === item.sectionId);
  const visits = current?.items.filter(isDestination).sort(comparePosition) ?? [];
  const index = visits.findIndex((stop) => stop.id === item.id);
  const changeOrder = (direction: number) => void move(item, {
    sectionId: current?.isUnscheduled ? null : item.sectionId, beforeId: visits[index + direction]?.id,
  }).then((moved) => { if (moved) saved(); });
  if (credit && item.visit?.photoCredit) return <TravelPhotoCredit credit={item.visit.photoCredit} close={() => setCredit(false)} />;
  return <AppSheet expanded title={item.title} onClose={close}>
    {item.imageUrl && <Image source={item.imageUrl} style={styles.detailImage} contentFit="cover" />}
    <ThemedText type="small" themeColor="textSecondary">{[item.visit?.city, item.visit?.country, item.placeCategory].filter(Boolean).join(' · ') || current?.title}</ThemedText>
    {item.description && <ThemedText type="small">{item.description}</ThemedText>}
    {item.visit?.openingHours && <ThemedText type="small">Opening hours · {item.visit.openingHours}</ThemedText>}
    {item.visit?.providerAttribution && <ThemedText type="small" themeColor="textSecondary">Place data: {item.visit.providerAttribution}</ThemedText>}
    <View style={tripStyles.wrap}>
      {item.lat != null && item.lng != null && <PillButton compact variant="secondary" label="Show on map" onPress={showMap} />}
      {item.placeId && showPlace && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(item.placeId) && (
        <PillButton compact variant="secondary" label="Place details" onPress={showPlace} />
      )}
      {item.visit?.photoCredit && <PillButton compact variant="ghost" label="Photo credit" onPress={() => setCredit(true)} />}
    </View>
    {editable && <>
      <TripField label="Visit name" value={title} onChangeText={setTitle} maxLength={200} />
      <TripChoices label="Assigned day" value={day} onChange={setDay}
        options={[{ value: '', label: 'Unscheduled' }, ...orderedTripDays(board.sections).map((section) => ({ value: section.id, label: section.title }))]} />
      <TripField label="Arrival time (HH:MM)" value={time} onChangeText={setTime} maxLength={5} />
      <TripField label="Duration (min)" value={duration} onChangeText={setDuration} keyboardType="number-pad" maxLength={4} />
      <TripField label={'Estimated cost (' + currency + ')'} value={cost} onChangeText={setCost} keyboardType="decimal-pad" />
      <TripField label="Visit notes" multiline value={notes} onChangeText={setNotes} maxLength={2000} />
      <View style={tripStyles.split}><ThemedText type="small">Lock arrival time</ThemedText><Switch accessibilityLabel="Lock arrival time" value={locked} onValueChange={setLocked} trackColor={{ true: theme.primary }} /></View>
      <View style={tripStyles.split}><ThemedText type="small">Visited</ThemedText><Switch accessibilityLabel="Visited" value={visited} onValueChange={setVisited} trackColor={{ true: theme.primary }} /></View>
      <TripError>{commit.error?.message}</TripError>
      <PillButton label="Save visit" loading={commit.isPending} disabled={invalid} onPress={() => commit.mutate()} />
      <View style={tripStyles.wrap}>
        <PillButton compact variant="ghost" label="Move earlier" disabled={index <= 0 || commit.isPending} onPress={() => changeOrder(-1)} />
        <PillButton compact variant="ghost" label="Move later" disabled={index < 0 || index >= visits.length - 1 || commit.isPending} onPress={() => changeOrder(2)} />
        <PillButton compact variant="ghost" label="Remove visit" disabled={commit.isPending} onPress={remove} />
      </View>
    </>}
  </AppSheet>;
}

function NativeMap({ board, initialPlaceId, open, openFull }: {
  board: BoardDetail; initialPlaceId: string | null; open: (item: BoardItem) => void; openFull: () => void;
}) {
  const theme = useTheme();
  const [mode, setMode] = useState<TravelMode>('driving');
  const [focused, setFocused] = useState(initialPlaceId);
  const [filter, setFilter] = useState(() => {
    const match = board.sections.find((section) => section.items.some((stop) => stop.id === initialPlaceId));
    return match?.id ?? orderedTripDays(board.sections)[0]?.id ?? '';
  });
  const [fitToken, setFitToken] = useState(0);
  const [showPlaces, setShowPlaces] = useState(true);
  const [userRegion, setUserRegion] = useState<MapRegion>();
  const locate = useMutation({
    mutationFn: async () => {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) throw new Error(UI_MESSAGES.BOARDS.LOCATION_PERMISSION_NEEDED);
      const { coords } = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      return { latitude: coords.latitude, longitude: coords.longitude, latitudeDelta: 0.05, longitudeDelta: 0.05 };
    },
    onSuccess: (point) => { setFocused(null); setUserRegion(point); },
  });
  const dates = orderedTripDays(board.sections);
  const section = board.sections.find((day) => day.id === filter);
  const display = useMemo(() => {
    const sequence = visitingOrder(board.sections);
    const numbers = new Map(sequence.map(({ item, number }) => [item.id, number]));
    return board.sections.filter((section) => !filter || section.id === filter)
      .flatMap((section) => section.items.filter(isDestination)).flatMap((item) => item.lat == null || item.lng == null ? [] : [{
        item, placeId: item.id, name: item.title, lat: item.lat, lng: item.lng, rating: null, sequence: numbers.get(item.id),
      }]);
  }, [board.sections, filter]);
  const order = display.filter((point) => point.sequence);
  const line: [number, number][] = order.map((point) => [point.lng, point.lat]);
  const route = useQuery({
    queryKey: ['board-route', board.id, filter, mode, driveRevision(section?.items ?? [])],
    queryFn: ({ signal }) => api.getBoardDrive(board.id, filter, signal, mode),
    enabled: Boolean(section && !section.isUnscheduled && order.length > 1), retry: false, staleTime: 120_000,
  });
  const measured = route.data?.status === 'ready' ? route.data : null;
  const stop = display.find((point) => point.placeId === focused)?.item;
  const region = useMemo(() => display.length === 1 ? { latitude: display[0].lat, longitude: display[0].lng, latitudeDelta: 0.12, longitudeDelta: 0.12 } : null, [display]);
  return <View style={tripStyles.stack}>
    <View style={tripStyles.split}><ThemedText type="subtitle">Trip map</ThemedText><PillButton compact variant="ghost" label="Full map" onPress={openFull} /></View>
    <TripChoices label="Day" value={filter} onChange={(value) => { setFilter(value); setUserRegion(undefined); setFocused(null); }}
      options={[{ value: '', label: 'All days' }, ...dates.map((day) => ({ value: day.id, label: day.title })),
        ...board.sections.filter((section) => section.isUnscheduled).map((day) => ({ value: day.id, label: 'Unscheduled' }))]} />
    <TripChoices label="Travel mode" value={mode} options={TRAVEL_MODES.map((value) => ({ value, label: value[0].toUpperCase() + value.slice(1) }))} onChange={setMode} />
    <View style={[styles.map, { backgroundColor: theme.backgroundElement }]}>
      {display.length || userRegion ? <PlaceMap places={display} selectedId={focused} region={userRegion ?? region} fitPlaces={!userRegion} fitToken={fitToken}
        onSelect={(id) => { setUserRegion(undefined); setFocused(id); }} driveLine={measured?.coordinates ?? (line.length > 1 ? line : undefined)} schematic={!measured} />
        : <View style={styles.mapEmpty}><ThemedText type="small">Add a destination with a location to see it here.</ThemedText></View>}
    </View>
    <View style={tripStyles.wrap}><PillButton compact variant="secondary" label="Fit places" disabled={!display.length} onPress={() => { setUserRegion(undefined); setFocused(null); setFitToken(fitToken + 1); }} />
      <PillButton compact variant="ghost" label="Current location" loading={locate.isPending} onPress={() => locate.mutate()} /></View>
    {locate.isError && <TripError>{locate.error.message}</TripError>}
    <View style={tripStyles.row}>
      <ThemedText type="small" themeColor="textSecondary" style={tripStyles.grow}>{measured ? driveDistance(measured.distanceMeters) + ' · ' + driveTime(measured.durationSeconds)
        : route.isFetching ? 'Checking route…' : line.length > 1 ? 'Schematic connections · travel time unconfirmed' : line.length + ' scheduled stops'}</ThemedText>
    </View>
    {stop && <TripPanel><View style={tripStyles.row}>
      {stop.imageUrl && <Image source={stop.imageUrl} style={styles.thumbnail} contentFit="cover" />}
      <View style={tripStyles.grow}><ThemedText type="smallBold">{stop.title}</ThemedText><ThemedText type="small" themeColor="textSecondary">{stop.visit?.city ?? stop.placeCategory}</ThemedText></View>
      <PillButton compact variant="secondary" label="Visit details" onPress={() => open(stop)} />
    </View></TripPanel>}
    {display.length > 0 && <TripPanel><View style={tripStyles.split}><ThemedText type="smallBold">Mapped destinations</ThemedText>
      <PillButton compact variant="ghost" label={showPlaces ? 'Collapse' : 'Expand'} onPress={() => setShowPlaces(!showPlaces)} /></View>
      {showPlaces && display.map((point) => <Pressable key={point.placeId} accessibilityRole="button"
      onPress={() => { setUserRegion(undefined); setFocused(point.placeId); }} style={styles.visitRow}>
      <ThemedText type="smallBold">{point.sequence ?? '–'}</ThemedText><ThemedText type="small">{point.name}</ThemedText>
    </Pressable>)}</TripPanel>}
  </View>;
}

interface WorkspaceProps {
  board: BoardDetail;
  editable: boolean;
  tab: TravelTab;
  setTab: (tab: TravelTab) => void;
  travelers?: { id: string; name: string; avatarUrl?: string | null }[];
  focusedId: string | null;
  renderCanvas: () => ReactNode;
  onBack: () => void;
  onMembers: () => void;
  onShare: () => void;
  onEditDetails: () => void;
  onAdd: (dayId?: string) => void;
  onRecommend: (place: CatalogPlace) => void;
  onAddDay: () => void;
  onReorderDays: (ids: string[]) => void;
  onReorder: (sectionId: string, ids: string[]) => void;
  onOpen: (item: BoardItem) => void;
  onItemMenu: (item: BoardItem) => void;
  onRenameDay: (section: BoardSection) => void;
  onDeleteDay: (section: BoardSection) => void;
  onColorDay: (section: BoardSection) => void;
  onDuplicateDay: (section: BoardSection) => void;
  onAnnouncements: () => void;
  onFullMap: () => void;
  onOptions: () => void;
  onCopy: () => void;
  copying: boolean;
}

export function NativeTravelWorkspace({
  board, editable, tab, setTab, travelers = [], focusedId, renderCanvas, onBack, onMembers, onShare, onEditDetails,
  onAdd, onRecommend, onAddDay, onReorderDays, onReorder, onOpen, onItemMenu, onRenameDay, onDeleteDay, onColorDay, onDuplicateDay,
  onAnnouncements, onFullMap, onOptions, onCopy, copying,
}: WorkspaceProps) {
  const [full, setFull] = useState(false);
  const [touchingCanvas, setTouchingCanvas] = useState(false);
  const [canvasPlaces, setCanvasPlaces] = useState(false);
  const [savePlace, setSavePlace] = useState<CatalogPlace>();
  const [nearbyCategory, setNearbyCategory] = useState('All nearby');
  const [dayMenu, setDayMenu] = useState<BoardSection | null>(null);
  const scroll = useAnimatedRef<Animated.ScrollView>();
  const theme = useTheme();
  const { height } = useWindowDimensions();
  const order = visitingOrder(board.sections);
  const numbers = new Map(order.map(({ item, number }) => [item.id, number]));
  const items = board.sections.flatMap((section) => section.items.filter(isDestination));
  const first = items.find((item) => item.lat != null && item.lng != null);
  const destination = board.destination?.split(/[,/&→]| and /i)[0].trim().slice(0, 120);
  const recommendations = useQuery({
    queryKey: ['catalog', 'near-trip', destination, first?.lat, first?.lng],
    queryFn: async ({ signal }) => {
      const page = await api.getCatalogPlaces(first?.lat != null && first.lng != null
        ? { q: destination, lat: first.lat, lng: first.lng, radius: 25_000, limit: 20, providerFallback: true }
        : { q: destination, limit: 20, providerFallback: true }, signal);
      return first ? page.items : page.items.filter((place) =>
        [place.city.name, place.region?.name, place.country?.name].some((label) => label?.toLowerCase() === destination?.toLowerCase()));
    },
    enabled: editable && tab === 'board' && Boolean(first || destination), staleTime: 0, gcTime: 0,
  });
  const nearby = recommendations.data?.filter((place) => !items.some((stop) => stop.placeId === place.id)) ?? [];
  const groups = [...new Set(nearby.map((place) => nearbyPlaceGroup(place.category.slug)))];
  const activeGroup = groups.some((group) => group === nearbyCategory) ? nearbyCategory : 'All nearby';
  const suggestions = nearby.filter((place) => activeGroup === 'All nearby' || nearbyPlaceGroup(place.category.slug) === activeGroup).slice(0, 8);
  useEffect(() => {
    if (!full) return;
    const handler = BackHandler.addEventListener('hardwareBackPress', () => { setFull(false); return true; });
    return () => handler.remove();
  }, [full]);
  const dateRange = formatRange(board.startDate, board.endDate);
  const dateLine = dateRange
    ? [board.destination, dateRange].filter(Boolean).join(' · ')
    : board.destination
      ? `${board.destination} · ${editable ? '+ Add date' : 'Dates open'}`
      : editable ? '+ Add date' : 'Dates open';

  /** Persist a day's place order while keeping non-place stops in their positions. */
  const reorderVisits = (sectionId: string, visitIds: string[]) => {
    const section = board.sections.find((entry) => entry.id === sectionId);
    if (!section) return;
    const visitSet = new Set(visitIds);
    let cursor = 0;
    const ordered = [...section.items]
      .sort(comparePosition)
      .map((item) => (visitSet.has(item.id) ? visitIds[cursor++]! : item.id));
    hapticFeedback('medium');
    onReorder(sectionId, ordered);
  };

  /** Reorder the itinerary's trip days without moving the unscheduled section. */
  const reorderTripDays = (planDayIds: string[]) => {
    const daySet = new Set(planDayIds);
    let cursor = 0;
    const ordered = board.sections.map((section) =>
      daySet.has(section.id) ? planDayIds[cursor++]! : section.id,
    );
    hapticFeedback('medium');
    onReorderDays(ordered);
  };

  const changeTab = (next: TravelTab) => {
    if (next === tab) return;
    hapticFeedback('selection');
    scroll.current?.scrollTo({ y: 0, animated: false });
    setTab(next);
  };

  const header = !full ? (
    <View style={[styles.header, { backgroundColor: theme.background, borderColor: theme.borderSubtle }]}>
      <View style={styles.topRow}>
        <IconButton icon="chevron-back" label="Go back" onPress={onBack} />
        <View style={styles.topActions}>
          <PillButton compact variant="secondary" label="Share"
            leadingIcon={<Ionicons name="share-outline" size={16} color={theme.text} />}
            onPress={onShare} />
          <IconButton icon="ellipsis-horizontal" label="Board menu" onPress={onOptions}
            backgroundColor={theme.backgroundElement} />
        </View>
      </View>
      <View style={styles.titleRow}>
        <View style={styles.identity}>
          <ThemedText type="subtitle" numberOfLines={1} style={styles.boardTitle}>{board.title}</ThemedText>
          <Pressable
            onPress={onEditDetails}
            disabled={!editable}
            accessibilityRole="button"
            accessibilityLabel={dateRange ? 'Edit trip dates' : 'Add date'}
            hitSlop={6}
          >
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>{dateLine}</ThemedText>
          </Pressable>
        </View>
        {board.role ? (
          <View style={styles.peopleRow}>
            {travelers.length > 0 ? (
              <View style={styles.avatarStack}>
                {travelers.slice(0, 3).map((person, index) => (
                  <View key={person.id} style={index > 0 ? styles.avatarOverlap : undefined}>
                    <Avatar uri={person.avatarUrl} name={person.name} size={30} />
                  </View>
                ))}
              </View>
            ) : null}
            <PillButton compact label="Invite" onPress={onMembers}
              backgroundColor={theme.text} textColor={theme.background} />
          </View>
        ) : null}
      </View>
      <View style={[styles.tabbar, { borderColor: theme.borderSubtle }]}>
        {tabs.map((entry) => {
          const active = tab === entry.id;
          return (
            <Pressable key={entry.id}
              accessibilityRole="tab"
              accessibilityLabel={entry.label}
              accessibilityState={{ selected: active }}
              onPress={() => changeTab(entry.id)}
              style={styles.tab}>
              <View style={[styles.tabDot, { backgroundColor: active ? theme.accent : theme.backgroundSelected }]} />
              <ThemedText type="smallBold" numberOfLines={1} themeColor={active ? 'text' : 'textSecondary'}>{entry.label}</ThemedText>
              <View style={[styles.tabUnderline, { backgroundColor: active ? theme.accent : 'transparent' }]} />
            </Pressable>
          );
        })}
      </View>
    </View>
  ) : null;

  return <View style={styles.root}>
    {header}
    <Animated.ScrollView ref={scroll} style={styles.scroll} contentContainerStyle={[styles.scrollContent, full && styles.fullContent]}
      scrollEnabled={!touchingCanvas} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
      {board.completedAt && !full && <TripPanel>
        <ThemedText type="small">{BOARD_READ_ONLY}</ThemedText>
        <PillButton compact variant="secondary" label="Duplicate board" loading={copying} onPress={onCopy} />
      </TripPanel>}
      {tab === 'board' && <View style={tripStyles.stack}>
        <View style={tripStyles.split}>
          <View style={[tripStyles.row, tripStyles.grow]}>
            {full && <IconButton icon="chevron-back" label="Back to trip" onPress={() => setFull(false)} />}
            <ThemedText type="subtitle" numberOfLines={1} style={tripStyles.grow}>{full ? board.title : 'Trip canvas'}</ThemedText>
          </View>
          {full && items.length > 0 && <PillButton compact variant="secondary" label="Destinations" onPress={() => setCanvasPlaces(true)} />}
          <PillButton compact variant="ghost" label={full ? 'Exit full screen' : 'Full screen'}
            leadingIcon={<Ionicons name={full ? 'contract-outline' : 'expand-outline'} size={16} color={theme.text} />}
            onPress={() => { scroll.current?.scrollTo({ y: 0, animated: false }); setFull(!full); }} />
        </View>
        <View style={[styles.canvas, { borderColor: theme.borderSubtle, backgroundColor: theme.backgroundElement, height: full ? Math.max(350, height - 90) : 368 }]}
          onTouchStart={() => setTouchingCanvas(true)} onTouchEnd={() => setTouchingCanvas(false)} onTouchCancel={() => setTouchingCanvas(false)}>
          {renderCanvas()}
        </View>
        {!full && <>
          {board.sections.length === 0 ? (
            !editable ? <EmptySection icon="map-outline" title="No stops yet" description="Add a day to start building your plan." /> : null
          ) : (
            <Sortable
              value={board.sections.map((section) => section.id)}
              disabled={!editable || board.sections.length < 2}
              scrollRef={scroll}
              gap={Spacing.three}
              onReorder={(ids) => {
                hapticFeedback('medium');
                onReorderDays(ids);
              }}
            >
              {board.sections.map((section, index) => {
                const visits = section.items.filter(isDestination).sort(comparePosition);
                const visitIds = visits.map((item) => item.id);
                const date = !section.isUnscheduled ? sectionDate(board.startDate, index) : null;
                const accent = dayAccent(section.color, index);
                const meta = [
                  date,
                  `${visits.length} ${visits.length === 1 ? 'place' : 'places'}`,
                ].filter(Boolean).join(' · ');
                return (
                  <Sortable.Item key={section.id} id={section.id}>
                    <View style={[styles.dayCard, { backgroundColor: dayTint(accent), borderColor: dayBorder(accent) }]}>
                      <View style={styles.dayHeader}>
                        {editable && board.sections.length > 1 ? (
                          <Sortable.Handle accessibilityLabel={`Reorder ${section.title}`} style={styles.dayHandle}>
                            <Ionicons name="reorder-three-outline" size={22} color={theme.textSecondary} />
                          </Sortable.Handle>
                        ) : null}
                        <View style={[styles.dayBadge, { backgroundColor: accent }]}>
                          <ThemedText style={styles.dayBadgeText}>{section.isUnscheduled ? '·' : index + 1}</ThemedText>
                        </View>
                        <View style={tripStyles.grow}>
                          <ThemedText type="smallBold" numberOfLines={1}>{section.title}</ThemedText>
                          <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>{meta}</ThemedText>
                        </View>
                        {editable ? (
                          <IconButton icon="ellipsis-vertical" label={`Options for ${section.title}`} size={36}
                            onPress={() => setDayMenu(section)} />
                        ) : null}
                      </View>
                      {section.isUnscheduled && section.notes ? (
                        <ThemedText type="small" themeColor="textSecondary">{section.notes}</ThemedText>
                      ) : null}
                      {visits.length === 0 ? (
                        !editable ? <ThemedText type="small" themeColor="textSecondary">No places here yet.</ThemedText> : null
                      ) : (
                        <Sortable
                          value={visitIds}
                          disabled={!editable || visits.length < 2}
                          scrollRef={scroll}
                          gap={Spacing.two}
                          onReorder={(ids) => reorderVisits(section.id, ids)}
                        >
                          {visits.map((item) => {
                            const look = placeIconFor(item);
                            return (
                              <Sortable.Item key={item.id} id={item.id}>
                                <View style={[styles.placeCard, { backgroundColor: theme.surfaceCard, borderColor: dayBorder(accent) }]}>
                                  {editable && visits.length > 1 ? (
                                    <Sortable.Handle accessibilityLabel={`Reorder ${item.title}`} style={styles.placeHandle}>
                                      <Ionicons name="reorder-three-outline" size={18} color={theme.textSecondary} />
                                    </Sortable.Handle>
                                  ) : null}
                                  <Pressable accessibilityRole="button" accessibilityLabel={`Open ${item.title}`}
                                    onPress={() => onOpen(item)} style={styles.placePress}>
                                    <View style={[styles.placeNumber, { backgroundColor: accent }]}>
                                      <ThemedText style={styles.placeNumberText}>{numbers.get(item.id) ?? '–'}</ThemedText>
                                    </View>
                                    <View style={tripStyles.grow}>
                                      <ThemedText type="smallBold" numberOfLines={1}>{item.title}</ThemedText>
                                      <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                                        {[item.startTime, item.visit?.durationMinutes ? item.visit.durationMinutes + ' min' : item.visit?.city].filter(Boolean).join(' · ') || item.placeCategory || 'Place'}
                                      </ThemedText>
                                    </View>
                                    <View style={[styles.typeIcon, { backgroundColor: `${look.color}1A` }]}>
                                      <MaterialCommunityIcons name={look.icon} size={18} color={look.color} />
                                    </View>
                                  </Pressable>
                                  {editable ? (
                                    <IconButton icon="ellipsis-horizontal" label={`Options for ${item.title}`} size={32}
                                      onPress={() => onItemMenu(item)} />
                                  ) : null}
                                </View>
                              </Sortable.Item>
                            );
                          })}
                        </Sortable>
                      )}
                      {editable ? (
                        <PillButton compact variant="secondary" label="Add a place"
                          leadingIcon={<Ionicons name="location-outline" size={15} color={theme.text} />}
                          style={[styles.addPlaceButton, { backgroundColor: theme.surfaceCard, borderColor: dayBorder(accent) }]}
                          onPress={() => onAdd(section.isUnscheduled ? undefined : section.id)} />
                      ) : null}
                    </View>
                  </Sortable.Item>
                );
              })}
            </Sortable>
          )}
          {editable ? (
            <View style={styles.addListRow}>
              <PillButton label="Add list" leadingIcon={<Ionicons name="add" size={18} color={BRAND_COLORS.charcoal} />}
                backgroundColor={theme.accent} textColor={BRAND_COLORS.charcoal} onPress={onAddDay} />
            </View>
          ) : null}
          {editable && board.sections.length > 1 && (
            <ThemedText type="small" themeColor="textSecondary">Hold the grip icon and drag to reorder days or places.</ThemedText>
          )}
          {editable && (suggestions.length > 0 || recommendations.isFetching || recommendations.isError) && <View style={tripStyles.stack}>
            <View>
              <ThemedText type="subtitle">Suggested places</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">Near your trip. Add one to a day or save it for later.</ThemedText>
            </View>
            {groups.length > 1 && <TripChoices label="Category" value={activeGroup} onChange={setNearbyCategory}
              options={['All nearby', ...groups].map((value) => ({ value, label: value }))} />}
            {recommendations.isFetching && <LoadingSection for="places" />}
            {recommendations.isError && <PillButton compact variant="ghost" label="Try again" onPress={() => void recommendations.refetch()} />}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={tripStyles.row}>
              {suggestions.map((place) => (
                <View key={place.id} style={[styles.suggestion, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
                  {place.primaryImageUrl && <Image style={styles.suggestionImage} source={place.primaryImageUrl} contentFit="cover" recyclingKey={place.id} />}
                  <ThemedText type="smallBold" numberOfLines={1}>{place.name}</ThemedText>
                  <ThemedText type="small" numberOfLines={1} themeColor="textSecondary">{place.city.name} · {place.category.name}</ThemedText>
                  <View style={[tripStyles.row, styles.suggestionActions]}>
                    <PillButton compact label="Add" style={tripStyles.grow} onPress={() => onRecommend(place)} />
                    <PillButton compact variant="secondary" label="Save" onPress={() => setSavePlace(place)} />
                  </View>
                </View>
              ))}
            </ScrollView>
          </View>}
        </>}
      </View>}
      {tab === 'itinerary' && (
        <TravelItinerary
          board={board}
          edit={editable}
          onItem={onOpen}
          scrollRef={scroll}
          onReorderDays={editable ? reorderTripDays : undefined}
          onReorderItems={editable ? reorderVisits : undefined}
        />
      )}
      {tab === 'budget' && <TravelBudget board={board} editable={editable} />}
      {tab === 'map' && <NativeMap key={focusedId ?? 'map'} board={board} initialPlaceId={focusedId} open={onOpen} openFull={onFullMap} />}
      {tab === 'updates' && <View style={tripStyles.stack}>
        <View style={tripStyles.split}>
          <ThemedText type="subtitle">Updates</ThemedText>
          {board.role ? (
            <PillButton compact variant="secondary" label="Announcements"
              leadingIcon={<Ionicons name="megaphone-outline" size={16} color={theme.text} />}
              onPress={onAnnouncements} />
          ) : null}
        </View>
        <BoardComments boardId={board.id} />
      </View>}
    </Animated.ScrollView>
    {dayMenu && <AppSheet title={dayMenu.title} onClose={() => setDayMenu(null)}>
      <View style={styles.menuRows}>
        <ActionRow icon="create-outline" label="Rename day" description="Change the day name"
          onPress={() => { const target = dayMenu; setDayMenu(null); onRenameDay(target); }} />
        <ActionRow icon="color-palette-outline" label="Day colour" description="Pick a colour for this day"
          onPress={() => { const target = dayMenu; setDayMenu(null); onColorDay(target); }} />
        <ActionRow icon="copy-outline" label="Duplicate day" description="Copy this day with its places"
          onPress={() => { const target = dayMenu; setDayMenu(null); onDuplicateDay(target); }} />
        <ActionRow icon="trash-outline" label="Delete day" description="Remove this day and its places" danger
          onPress={() => { const target = dayMenu; setDayMenu(null); onDeleteDay(target); }} />
      </View>
    </AppSheet>}
    {canvasPlaces && <AppSheet title="Canvas destinations" onClose={() => setCanvasPlaces(false)}>
      {items.map((item) => <PillButton key={item.id} label={(numbers.get(item.id) ?? '–') + '  ' + item.title} variant="ghost" onPress={() => { setCanvasPlaces(false); onOpen(item); }} />)}
    </AppSheet>}
    {savePlace && <AddToBoardModal visible place={asPlaceResult(savePlace)} onClose={() => setSavePlace(undefined)} />}
  </View>;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { paddingHorizontal: Spacing.three, paddingBottom: Spacing.one, gap: Spacing.two, borderBottomWidth: StyleSheet.hairlineWidth },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  topActions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  identity: { flex: 1, minWidth: 0, gap: 2 },
  boardTitle: { fontSize: 22, lineHeight: 27, fontWeight: '800', letterSpacing: -0.4 },
  peopleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  avatarStack: { flexDirection: 'row', alignItems: 'center' },
  avatarOverlap: { marginLeft: -10, borderRadius: 15, borderWidth: 2, borderColor: 'transparent' },
  tabbar: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth, gap: Spacing.half },
  tab: { flex: 1, minHeight: 50, alignItems: 'center', justifyContent: 'center', gap: 4, paddingTop: 4 },
  tabDot: { width: 9, height: 9, borderRadius: 3 },
  tabUnderline: { position: 'absolute', left: 8, right: 8, bottom: 0, height: 2, borderRadius: 1 },
  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: Spacing.three, paddingTop: Spacing.three, paddingBottom: Spacing.six, gap: Spacing.three },
  fullContent: { paddingBottom: Spacing.three },
  visitPress: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 50 },
  canvas: { borderRadius: Radius.xl, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  detailImage: { height: 170, borderRadius: Radius.lg },
  thumbnail: { width: 43, height: 43, borderRadius: Radius.md },
  dayCard: { borderWidth: 1, borderRadius: Radius.xl, padding: Spacing.three, gap: Spacing.two },
  dayHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  dayHandle: { paddingHorizontal: 3, paddingVertical: 6 },
  dayBadge: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  dayBadgeText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  placeCard: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one, borderWidth: 1, borderRadius: Radius.lg, paddingLeft: Spacing.one, paddingRight: Spacing.half, paddingVertical: Spacing.one },
  placeHandle: { paddingHorizontal: 2, paddingVertical: 8 },
  placePress: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 48, paddingVertical: 2 },
  placeNumber: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  placeNumberText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },
  typeIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  addPlaceButton: { borderWidth: 1, alignSelf: 'stretch' },
  addListRow: { flexDirection: 'row' },
  visitRow: { minHeight: 48, paddingVertical: Spacing.one, flexDirection: 'row', alignItems: 'center', gap: Spacing.two, borderTopWidth: StyleSheet.hairlineWidth },
  menuRows: { gap: Spacing.two },
  map: { height: 330, borderRadius: Radius.xl, overflow: 'hidden' },
  mapEmpty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.three },
  suggestion: { width: 176, padding: Spacing.two, gap: Spacing.one, borderRadius: Radius.lg, borderWidth: StyleSheet.hairlineWidth },
  suggestionImage: { height: 88, borderRadius: Radius.md },
  suggestionActions: { marginTop: 'auto', paddingTop: Spacing.one },
});
