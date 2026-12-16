import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, Switch, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { hapticFeedback } from '../../lib/haptics';
import * as Location from 'expo-location';
import Animated, { useAnimatedRef } from 'react-native-reanimated';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BOARD_READ_ONLY, comparePosition, driveDistance, driveRevision, driveTime, isDestination, minorInput, nearbyPlaceGroup, orderedTripDays, parseMinor,
  TRAVEL_MODES, UI_MESSAGES, visitingOrder, type TravelMode, type VisitPlacement,
} from '@travel-board/shared';
import { AppSheet } from '@/components/ui/app-sheet';
import { Avatar } from '@/components/avatar';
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
import type { BoardDetail, BoardItem } from '@/lib/board-types';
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
] as const;

export type TravelTab = (typeof tabs)[number]['id'];

export function TravelVisitDetails({ board, item, editable, close, saved, showMap, remove, move }: {
  board: BoardDetail; item: BoardItem; editable: boolean; close: () => void; saved: () => void;
  showMap: () => void; remove: () => void; move: (item: BoardItem, placement: VisitPlacement) => Promise<boolean>;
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

type Traveler = { id: string; name: string; avatarUrl: string | null };
interface WorkspaceProps {
  board: BoardDetail;
  editable: boolean;
  tab: TravelTab;
  setTab: (tab: TravelTab) => void;
  focusedId: string | null;
  travelers: Traveler[];
  renderCanvas: () => ReactNode;
  onBack: () => void;
  onDetails: () => void;
  onMembers: () => void;
  onShare: () => void;
  onChat: () => void;
  onAdd: (dayId?: string) => void;
  onRecommend: (place: CatalogPlace) => void;
  onAddDay: () => void;
  onReorder: (sectionId: string, ids: string[]) => void;
  onLegacy: () => void;
  onOpen: (item: BoardItem) => void;
  onFullMap: () => void;
  onOptions: () => void;
  onCopy: () => void;
  copying: boolean;
}

export function NativeTravelWorkspace({
  board, editable, tab, setTab, focusedId, travelers, renderCanvas, onBack, onDetails, onMembers, onShare,
  onChat, onAdd, onRecommend, onAddDay, onReorder, onLegacy, onOpen, onFullMap, onOptions, onCopy, copying,
}: WorkspaceProps) {
  const [full, setFull] = useState(false);
  const [touchingCanvas, setTouchingCanvas] = useState(false);
  const [canvasPlaces, setCanvasPlaces] = useState(false);
  const [savePlace, setSavePlace] = useState<CatalogPlace>();
  const [nearbyCategory, setNearbyCategory] = useState('All nearby');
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
  const active = theme.primary;
  return <Animated.ScrollView ref={scroll} style={styles.scroll} contentContainerStyle={styles.scrollContent} scrollEventThrottle={16}
    stickyHeaderIndices={full ? [] : [1]} scrollEnabled={!full && !touchingCanvas} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
    <View style={styles.heroWrap}>
      {!full && <>
        <View style={tripStyles.split}>
          <IconButton icon="chevron-back" label="Go back" onPress={onBack} />
          <View style={tripStyles.row}>
            {editable && <IconButton icon="create-outline" label="Edit trip" onPress={onDetails} />}
            {board.role && <IconButton icon="chatbubble-outline" label="Trip chat" onPress={onChat} />}
            <IconButton icon="share-outline" label="Share trip" onPress={onShare} />
            <IconButton icon="ellipsis-horizontal" label="Trip options" onPress={onOptions} />
          </View>
        </View>
        <View style={tripStyles.split}>
          <View style={styles.identity}>
            <ThemedText type="title" numberOfLines={2}>{board.title}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>
              {[board.destination, formatRange(board.startDate, board.endDate)].filter(Boolean).join(' · ') || 'Dates open'}
            </ThemedText>
            {board.startTime || board.endTime ? (
              <ThemedText type="small" themeColor="textSecondary">
                {[board.startTime && `Starts ${board.startTime}`, board.endTime && `Ends ${board.endTime}`].filter(Boolean).join(' · ')}
              </ThemedText>
            ) : null}
          </View>
          {board.role ? <Pressable style={tripStyles.row} accessibilityRole="button" accessibilityLabel={`Manage ${board.memberCount} travelers`} onPress={onMembers}>
            {travelers.slice(0, 2).map((person) => <Avatar key={person.id} uri={person.avatarUrl} name={person.name} size={26} />)}
          </Pressable> : null}
        </View>
        {board.completedAt && <TripPanel>
          <ThemedText type="small">{BOARD_READ_ONLY}</ThemedText>
          <PillButton compact variant="secondary" label="Duplicate board" loading={copying} onPress={onCopy} />
        </TripPanel>}
      </>}
    </View>
    <View style={[styles.sticky, { backgroundColor: theme.background }]}>
      {!full && <View style={[styles.tabbar, { borderColor: theme.borderSubtle }]}>{tabs.map((entry) => <Pressable key={entry.id}
        accessibilityRole="tab" accessibilityState={{ selected: tab === entry.id }} onPress={() => { setTab(entry.id); hapticFeedback('selection'); }}
        style={[styles.tab, { borderBottomColor: tab === entry.id ? active : 'transparent' }]}>
        <Ionicons name={entry.icon} size={16} color={tab === entry.id ? theme.primaryDark : theme.textSecondary} />
        <ThemedText type="smallBold" numberOfLines={1} themeColor={tab === entry.id ? 'primaryDark' : 'textSecondary'}>{entry.label}</ThemedText>
      </Pressable>)}</View>}
    </View>
    {tab === 'board' && <View style={tripStyles.stack}>
      <View style={tripStyles.split}>
        <View style={[tripStyles.row, tripStyles.grow]}>{full && <IconButton icon="chevron-back" label="Back to trip" onPress={() => setFull(false)} />}<ThemedText type="subtitle" numberOfLines={1} style={tripStyles.grow}>{full ? board.title : 'Board canvas'}</ThemedText></View>
        {full && items.length > 0 && <IconButton icon="list-outline" label="Show canvas destinations" onPress={() => setCanvasPlaces(true)} />}
        <IconButton icon={full ? 'contract-outline' : 'expand-outline'} label={full ? 'Close fullscreen canvas' : 'Open fullscreen canvas'} onPress={() => { scroll.current?.scrollTo({ y: 0, animated: false }); setFull(!full); }} />
      </View>
      <View style={[styles.canvas, { borderColor: theme.borderSubtle, height: full ? Math.max(350, height - 90) : 368 }]}
        onTouchStart={() => setTouchingCanvas(true)} onTouchEnd={() => setTouchingCanvas(false)} onTouchCancel={() => setTouchingCanvas(false)}>
        {renderCanvas()}
      </View>
      {!full && <>
        {editable && <View style={tripStyles.wrap}>
          <PillButton label="Add destination" onPress={() => onAdd()} />
          <PillButton variant="ghost" label="Add day" onPress={onAddDay} />
        </View>}
        <TripPanel><View style={tripStyles.split}><ThemedText type="subtitle">Visiting order</ThemedText>
          {editable && order.length > 0 && <ThemedText type="small" themeColor="textSecondary">Drag a handle</ThemedText>}
        </View>
          {board.sections.map((section, index) => {
            const visits = section.items.filter(isDestination).sort(comparePosition);
            return <View key={section.id} style={tripStyles.field}>
              <View style={tripStyles.split}>
                <ThemedText type="smallBold">{section.title}{!section.isUnscheduled && board.startDate ? ' · ' + sectionDate(board.startDate, index) : ''}</ThemedText>
                {editable && <IconButton size={38} icon="add" label={'Add a place to ' + section.title} onPress={() => onAdd(section.isUnscheduled ? undefined : section.id)} />}
              </View>
              {section.isUnscheduled && section.notes && <ThemedText type="small" themeColor="textSecondary">{section.notes}</ThemedText>}
              {!visits.length && <ThemedText type="small" themeColor="textSecondary">No destinations here yet.</ThemedText>}
              <Sortable value={visits.map((item) => item.id)} disabled={!editable} scrollRef={scroll}
                onReorder={(ids) => {
                  const places = new Set(ids);
                  let cursor = 0;
                  const ordered = [...section.items].sort(comparePosition).map((item) => places.has(item.id) ? ids[cursor++]! : item.id);
                  hapticFeedback('medium');
                  onReorder(section.id, ordered);
                }}>
              {visits.map((item) => <Sortable.Item key={item.id} id={item.id} style={[styles.visitRow, { borderColor: theme.borderSubtle, backgroundColor: theme.surfaceCard }]}>
                {editable && visits.length > 1 ? <Sortable.Handle accessibilityLabel={`Reorder ${item.title}`} /> : null}
                <Pressable accessibilityRole="button" onPress={() => onOpen(item)} style={styles.visitPress}>
                <ThemedText type="smallBold" style={styles.visitNumber}>{numbers.get(item.id) ?? '–'}</ThemedText>
                {item.imageUrl && <Image source={item.imageUrl} style={styles.thumbnail} recyclingKey={item.id} contentFit="cover" />}
                <View style={tripStyles.grow}><ThemedText type="smallBold">{item.title}</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">{[item.startTime, item.visit?.durationMinutes ? item.visit.durationMinutes + ' min' : item.placeCategory].filter(Boolean).join(' · ')}</ThemedText></View>
                <Ionicons name="chevron-forward" size={17} color={theme.textSecondary} />
                </Pressable>
              </Sortable.Item>)}
              </Sortable>
            </View>;
          })}
          {board.sections.length === 0 && <EmptySection icon="map-outline" title="No stops yet" description="Add a day to build your visiting order." action={editable ? 'Add day' : undefined} onAction={onAddDay} />}
        </TripPanel>
        {editable && (suggestions.length > 0 || recommendations.isFetching || recommendations.isError) && <View style={tripStyles.stack}>
          <ThemedText type="subtitle">Discover more nearby</ThemedText>
          {groups.length > 1 && <TripChoices label="Nearby categories" value={activeGroup} onChange={setNearbyCategory}
            options={['All nearby', ...groups].map((value) => ({ value, label: value }))} />}
          {recommendations.isFetching && <LoadingSection for="places" />}
          {recommendations.isError && <PillButton compact variant="ghost" label="Retry nearby places" onPress={() => void recommendations.refetch()} />}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={tripStyles.row}>
            {suggestions.map((place) => <View key={place.id} style={[styles.suggestion, { backgroundColor: theme.backgroundElement }]}>
              {place.primaryImageUrl && <Image style={styles.suggestionImage} source={place.primaryImageUrl} contentFit="cover" recyclingKey={place.id} />}
              <ThemedText type="smallBold" numberOfLines={1}>{place.name}</ThemedText>
              <ThemedText type="small" numberOfLines={1} themeColor="textSecondary">{place.city.name} · {place.category.name}</ThemedText>
              <View style={tripStyles.split}><IconButton icon="bookmark-outline" size={40} label={'Save ' + place.name} onPress={() => setSavePlace(place)} />
                <IconButton icon="add" size={40} label={'Add ' + place.name} onPress={() => onRecommend(place)} /></View>
            </View>)}
          </ScrollView>
        </View>}
      </>}
    </View>}
    {tab === 'itinerary' && <TravelItinerary board={board} edit={editable} onItem={onOpen} onLegacy={onLegacy} />}
    {tab === 'budget' && <TravelBudget board={board} editable={editable} />}
    {tab === 'map' && <NativeMap key={focusedId ?? 'map'} board={board} initialPlaceId={focusedId} open={onOpen} openFull={onFullMap} />}
    {canvasPlaces && <AppSheet title="Canvas destinations" onClose={() => setCanvasPlaces(false)}>
      {items.map((item) => <PillButton key={item.id} label={(numbers.get(item.id) ?? '–') + '  ' + item.title} variant="ghost" onPress={() => { setCanvasPlaces(false); onOpen(item); }} />)}
    </AppSheet>}
    {savePlace && <AddToBoardModal visible place={asPlaceResult(savePlace)} onClose={() => setSavePlace(undefined)} />}
  </Animated.ScrollView>;
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: Spacing.three, paddingBottom: Spacing.six, gap: Spacing.three },
  heroWrap: { gap: Spacing.two },
  identity: { flex: 1, minWidth: 0, gap: Spacing.one },
  visitPress: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 50 },
  sticky: { paddingVertical: Spacing.one },
  tabbar: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth, gap: Spacing.half },
  tab: { flex: 1, minHeight: 48, justifyContent: 'center', alignItems: 'center', gap: 2, borderBottomWidth: 2 },
  canvas: { borderRadius: Radius.xl, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  detailImage: { height: 170, borderRadius: Radius.lg },
  thumbnail: { width: 43, height: 43, borderRadius: Radius.md },
  visitRow: { minHeight: 48, paddingVertical: Spacing.one, flexDirection: 'row', alignItems: 'center', gap: Spacing.two, borderBottomWidth: StyleSheet.hairlineWidth },
  visitNumber: { width: 21, textAlign: 'center', fontVariant: ['tabular-nums'] },
  map: { height: 330, borderRadius: Radius.xl, overflow: 'hidden' },
  mapEmpty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.three },
  suggestion: { width: 147, padding: Spacing.two, gap: Spacing.one, borderRadius: Radius.lg, overflow: 'hidden' },
  suggestionImage: { height: 88, borderRadius: Radius.md },
});
