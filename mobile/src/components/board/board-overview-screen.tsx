import { useMutation, useQuery } from '@tanstack/react-query';
import { useIsFocused } from '@react-navigation/native';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Svg, { Circle, Line, Rect, Text as SvgText } from 'react-native-svg';
import { SafeAreaView } from 'react-native-safe-area-context';
import { formatMinor, overviewPreview, tripStatus, type BoardOverview, type TripCoverCredit } from '@travel-board/shared';
import { Countdown } from '@/components/panelui/countdown';
import { Avatar } from '@/components/avatar';
import { BoardShareSheet } from '@/components/board/board-share-sheet';
import { TravelPhotoCredit, TripPanel, tripStyles } from '@/components/board/workspace-controls';
import { PlacePhotoCard, PhotoShade } from '@/components/discovery/place-photo-card';
import { ScreenHeader } from '@/components/premium/screen-header';
import { ThemedText } from '@/components/themed-text';
import { EmptySection } from '@/components/ui/empty-section';
import { IconButton } from '@/components/ui/icon-button';
import { LoadingSection } from '@/components/ui/loading-section';
import { PillButton } from '@/components/ui/pill-button';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import { useAuthStore } from '@/lib/auth-store';

export function BoardOverviewScreen({ id }: { id: string }) {
  const theme = useTheme();
  const router = useRouter();
  const viewer = useAuthStore((state) => state.user);
  const focused = useIsFocused();
  const [credit, setCredit] = useState<TripCoverCredit | null>(null);
  const [sharing, setSharing] = useState(false);
  const query = useQuery({
    queryKey: ['board-overview', id, viewer?.id ?? 'anonymous'],
    queryFn: () => api.getBoardOverview(id),
    enabled: Boolean(id) && focused,
    staleTime: 0,
    refetchInterval: focused ? 30_000 : false,
    refetchOnMount: 'always',
  });
  const board = query.data;
  const copy = useMutation({
    mutationFn: () => api.copyBoard(id),
    onSuccess: (created) => router.push({ pathname: '/board/[id]', params: { id: created.id, entry: 'editor' } }),
  });
  const open = (workspace: 'board' | 'itinerary' | 'budget' | 'map' = 'board') =>
    router.push({ pathname: '/board/[id]', params: { id, entry: 'editor', workspace } });
  const date = (value: string | null) => value ? new Date(value.slice(0, 10) + 'T12:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  return <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={[styles.screen, { backgroundColor: theme.background }]}>
    <ScreenHeader title="Plan overview" actions={board ? <IconButton icon="share-outline" label="Share board" onPress={() => setSharing(true)} /> : undefined} />
    {query.isPending ? <LoadingSection for="board" style={styles.content} /> : query.isError ? <EmptySection icon="map-outline"
      title="Board unavailable" description={query.error.message} action="Try again" onAction={() => void query.refetch()} /> : board ? (
      <ScrollView contentContainerStyle={styles.content}>
        <View style={[styles.hero, { backgroundColor: theme.backgroundElement }]}>
          {board.coverImageUrl ? <Image source={board.coverImageUrl} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
          <PhotoShade top={false} />
          <View style={styles.heroText}>
            <ThemedText type="small" style={styles.onImage}>{board.completedAt ? 'Completed' : tripStatus(board.startDate, board.endDate)} · {board.visibility === 'PRIVATE' ? 'Private' : 'Public'}</ThemedText>
            <ThemedText type="title" style={styles.onImage}>{board.title}</ThemedText>
            {board.destination ? <ThemedText style={styles.onImage}>{board.destination}</ThemedText> : null}
          </View>
          {board.coverCredit ? <IconButton style={styles.credit} icon="information-circle-outline" label="Cover photo credit" color="#fff" backgroundColor="#0008" onPress={() => setCredit(board.coverCredit)} /> : null}
        </View>
        <ThemedText type="small" themeColor="textSecondary">{board.startDate ? `${date(board.startDate)}${board.startTime ? ` · ${board.startTime}` : ''}${board.endDate ? ` — ${date(board.endDate)}${board.endTime ? ` · ${board.endTime}` : ''}` : ''}` : 'Dates to be decided'}</ThemedText>
        <PillButton label={board.role ? 'Open board' : 'View board'} onPress={() => open()} />
        {board.startDate && !board.completedAt ? <PlanCountdown key={board.startDate + board.startTime} start={board.startDate + 'T' + (board.startTime ?? '00:00') + ':00'} /> : null}
        {viewer && (!board.role || board.completedAt) ? <PillButton variant="secondary" label={board.role ? 'Duplicate board' : 'Use this plan'} loading={copy.isPending} onPress={() => copy.mutate()} /> : null}
        {copy.error ? <ThemedText themeColor="danger" accessibilityRole="alert">{copy.error.message}</ThemedText> : null}
        {board.description ? <ThemedText>{board.description}</ThemedText> : null}
        <View style={styles.statistics}>
          <ThemedText type="smallBold">{board.days.length} days</ThemedText>
          <ThemedText type="smallBold">{board.placeCount} places</ThemedText>
          <ThemedText type="smallBold">{board.memberCount} travelers</ThemedText>
        </View>
        {board.travelers.length ? <View style={tripStyles.wrap}>{board.travelers.map((traveler) => <Avatar key={traveler.id} name={traveler.name} uri={traveler.avatarUrl} size={36} />)}</View> : null}
        {board.announcement ? <TripPanel><ThemedText type="smallBold">{board.announcement.title}</ThemedText><ThemedText type="small">{board.announcement.content}</ThemedText></TripPanel> : null}
        {board.budget ? <TripPanel>
          <ThemedText type="smallBold">Budget</ThemedText>
          <ThemedText type="subtitle">{board.budget.limitMinor === null ? 'Budget to be decided' : formatMinor(board.budget.limitMinor, board.budget.currency)}</ThemedText>
          <PillButton variant="ghost" label="Manage budget" onPress={() => open('budget')} />
        </TripPanel> : null}
        {board.checklist && board.checklist.total > 0 ? <ThemedText type="small">{board.checklist.completed} of {board.checklist.total} checklist tasks complete</ThemedText> : null}
        <TripPanel><ThemedText type="smallBold">Itinerary</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">{board.scheduledCount} scheduled places{board.itineraryRevision ? ` · Saved itinerary revision ${board.itineraryRevision}` : ''}</ThemedText>
          {board.days.slice(0, 7).map((day) => <View key={day.id} style={tripStyles.split}><ThemedText type="small">{day.title}</ThemedText><ThemedText type="small" themeColor="textSecondary">{day.places} places</ThemedText></View>)}
          <PillButton variant="secondary" label="View itinerary" onPress={() => open('itinerary')} />
        </TripPanel>
        {board.places.length ? <>
          <ThemedText type="subtitle">Places in your plan</ThemedText>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photos}>
            {board.places.map((place) => <View key={place.id} style={styles.preview}>
              <PlacePhotoCard title={place.title} image={place.imageUrl} tall onPress={() => open()} />
              {place.photoCredit ? <IconButton icon="information-circle-outline" label={`Photo credit for ${place.title}`} onPress={() => setCredit(place.photoCredit)} /> : null}
            </View>)}
          </ScrollView>
          <TripPanel><ThemedText type="smallBold">Board preview</ThemedText><OverviewSketch places={board.places} mode="canvas" /></TripPanel>
          {board.places.some((place) => place.lat !== null && place.lng !== null) ? <TripPanel>
            <ThemedText type="smallBold">Map preview</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">Schematic connections</ThemedText>
            <OverviewSketch places={board.places} mode="map" />
          </TripPanel> : null}
          <PillButton variant="secondary" label="View map" onPress={() => open('map')} />
        </> : <EmptySection icon="location-outline" title="Your plan starts here" description="Open the board to add your first place." />}
      </ScrollView>
    ) : null}
    {credit ? <TravelPhotoCredit credit={credit} close={() => setCredit(null)} /> : null}
    {sharing && board ? <BoardShareSheet id={id} title={board.title} onClose={() => setSharing(false)} /> : null}
  </SafeAreaView>;
}

function PlanCountdown({ start }: { start: string }) {
  const [past, setPast] = useState(() => Date.now() >= new Date(start).getTime());
  return past ? null : <Countdown to={new Date(start).getTime()} size="sm" variant="inline" units={['days', 'hours', 'minutes']} onComplete={() => setPast(true)} />;
}

function OverviewSketch({ places, mode }: { places: BoardOverview['places']; mode: 'canvas' | 'map' }) {
  const theme = useTheme();
  const points = overviewPreview(places, mode);
  const scheduled = points.filter((point) => point.sequence !== null);
  return <Svg viewBox="0 0 280 160" width="100%" height={160} accessibilityLabel={`${mode === 'map' ? 'Schematic geographic' : 'Canvas'} preview of ${points.length} places`}>
    <Rect x={0} y={0} width={280} height={160} rx={12} fill={theme.backgroundElement} />
    {scheduled.slice(1).map((point, index) => point.sequence === scheduled[index].sequence! + 1 ? <Line key={point.id} x1={scheduled[index].x} y1={scheduled[index].y} x2={point.x} y2={point.y} stroke={theme.textSecondary} strokeDasharray={mode === 'map' ? '4 4' : undefined} /> : null)}
    {points.map((point) => <Circle key={point.id} cx={point.x} cy={point.y} r={13} fill={point.sequence ? theme.primary : theme.backgroundSelected} stroke={theme.borderSubtle} />)}
    {points.map((point) => <SvgText key={point.id} x={point.x} y={point.y + 4} textAnchor="middle" fontSize={11} fill={point.sequence ? theme.onPrimary : theme.text}>{point.sequence ?? '·'}</SvgText>)}
  </Svg>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.three, paddingBottom: Spacing.six },
  hero: { height: 250, borderRadius: 24, overflow: 'hidden', justifyContent: 'flex-end' },
  heroText: { padding: Spacing.four, gap: 6 },
  onImage: { color: '#fff' },
  credit: { position: 'absolute', top: 8, right: 8 },
  statistics: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: Spacing.two },
  preview: { gap: Spacing.one },
  photos: { gap: Spacing.three },
});
