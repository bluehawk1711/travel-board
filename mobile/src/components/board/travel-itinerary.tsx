import { useMemo, useState } from 'react';
import { Image } from 'expo-image';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Linking, Pressable, Share, StyleSheet, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import Animated, { type AnimatedRef } from 'react-native-reanimated';
import {
  DEFAULT_ITINERARY_SETTINGS, ITINERARY_WARNINGS, TRAVEL_MODES, UI_MESSAGES, clockMinutes, clockTime,
  formatMinor, isDestination, itinerarySummary, orderedTripDays, tripDateAt, type ItineraryDocument,
  type ItineraryEntry, type ItineraryEntryEdit, type ItineraryGeneration, type ItineraryPlan,
  type ItinerarySettings, type ItineraryShareOptions, type TripCoverCredit,
} from '@travel-board/shared';
import { Ionicons } from '@/components/ui/brand-icons';
import { AppSheet } from '@/components/ui/app-sheet';
import { LoadingSection } from '@/components/ui/loading-section';
import { Sortable } from '@/components/panelui/sortable';
import { WeekStrip } from '@/components/panelui/week-strip';
import { calendarValue } from '@/components/ui/calendar-field';
import { Chip, PillButton } from '@/components/ui/pill-button';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, workspaceApi } from '@/lib/api';
import type { BoardDetail, BoardItem, BoardSection } from '@/lib/board-types';
import { sectionDate } from '@/lib/board-display';
import { dayAccent, dayBorder, dayTint, placeIconFor, type PlaceVisual } from '@/lib/place-visuals';
import { queryKeys } from '@/lib/query-keys';
import { TravelPhotoCredit, TripChoices, TripError, TripField, TripPanel, tripStyles } from './workspace-controls';
import { canPrintTripPdf, exportTripPdf } from '@/lib/trip-pdf';

type Editor = { kind: 'generate'; dayId?: string } | { kind: 'entry'; dayId: string; entry?: ItineraryEntry } |
  { kind: 'day'; day: BoardSection } | { kind: 'share' };

const readable = (value: string) => value[0].toUpperCase() + value.slice(1);
const validClock = (value: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
const supportedEntries = ['activity', 'meal', 'break', 'stay'] as const;

function nativeSourcePlan(board: BoardDetail): ItineraryPlan {
  return { warnings: [], unscheduled: [], days: orderedTripDays(board.sections).map((day, index) => ({
    id: day.id, title: day.title, date: tripDateAt(board.startDate, index), notes: day.notes ?? null,
    accommodation: day.accommodation ?? null, spendingMinor: null,
    entries: day.items.filter(isDestination).map((item) => ({
      id: item.id, title: item.title, itemId: item.id, startTime: item.startTime, imageUrl: item.imageUrl,
      kind: 'visit', durationMinutes: item.visit?.durationMinutes ?? null, photoCredit: item.visit?.photoCredit,
    })),
  })) };
}

function NativeTimeline({ plan, compact = false, onDay, onGenerate, onEntry, onItem, onReorderDays, onReorderItems, scrollRef, accentForDay, entryIcons }: {
  plan: ItineraryPlan;
  compact?: boolean;
  onDay?: (dayId: string) => void;
  onGenerate?: (dayId: string) => void;
  onEntry?: (dayId: string, entry?: ItineraryEntry) => void;
  onItem?: (id: string) => void;
  onReorderDays?: (ids: string[]) => void;
  onReorderItems?: (dayId: string, ids: string[]) => void;
  scrollRef?: AnimatedRef<Animated.ScrollView>;
  accentForDay?: (dayId: string, index: number) => string;
  entryIcons?: Record<string, PlaceVisual>;
}) {
  const theme = useTheme();
  const [credit, setCredit] = useState<TripCoverCredit>();
  const canReorderDays = Boolean(onReorderDays) && !compact && plan.days.length > 1;

  const renderEntry = (day: ItineraryPlan['days'][number], entry: ItineraryEntry, sortable: boolean, index: number, accent: string, pictureId?: string) => {
    const open = onEntry ? () => onEntry(day.id, entry) : entry.itemId && onItem ? () => onItem(entry.itemId!) : undefined;
    const look = (entry.itemId ? entryIcons?.[entry.itemId] : undefined) ?? placeIconFor({ type: entry.kind === 'meal' ? 'RESTAURANT' : 'PLACE', title: entry.title });
    const body = (
      <>
        {compact && <ThemedText type="smallBold" style={styles.time}>{entry.startTime ?? '—'}</ThemedText>}
        {!compact && (
          <View style={[styles.entryNumber, { backgroundColor: accent }]}>
            <ThemedText style={styles.entryNumberText}>{index + 1}</ThemedText>
          </View>
        )}
        {!compact && entry.imageUrl && <Image source={entry.imageUrl} style={styles.thumbnail} contentFit="cover" recyclingKey={entry.id} />}
        <View style={tripStyles.grow}>
          <ThemedText type="smallBold">{entry.title}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">{[!compact ? entry.startTime : null, readable(entry.kind),
            entry.durationMinutes ? entry.durationMinutes + ' min' : '',
            entry.startTime && entry.durationMinutes && clockMinutes(entry.startTime) + entry.durationMinutes < 1440
              ? 'Ends ' + clockTime(clockMinutes(entry.startTime) + entry.durationMinutes) : '',
            entry.locked ? 'Locked' : ''].filter(Boolean).join(' · ')}</ThemedText>
          {!compact && entry.notes && <ThemedText type="small">{entry.notes}</ThemedText>}
        </View>
        {!compact && (
          <View style={[styles.entryIcon, { backgroundColor: `${look.color}1A` }]}>
            <MaterialCommunityIcons name={look.icon} size={17} color={look.color} />
          </View>
        )}
        {!compact && entry.photoCredit && entry.id !== pictureId && (
          <PillButton compact variant="ghost" label="Photo credit" onPress={() => setCredit(entry.photoCredit ?? undefined)} />
        )}
      </>
    );
    if (sortable && entry.itemId) {
      return (
        <Sortable.Item key={entry.id} id={entry.itemId}>
          <View style={[styles.timelineItem, { borderColor: dayBorder(accent), backgroundColor: theme.surfaceCard }]}>
            <Sortable.Handle accessibilityLabel={`Reorder ${entry.title}`} style={styles.dragHandle}>
              <Ionicons name="reorder-three-outline" size={18} color={theme.textSecondary} />
            </Sortable.Handle>
            <Pressable disabled={!open} accessibilityRole={open ? 'button' : undefined} onPress={open} style={styles.timelinePress}>
              {body}
            </Pressable>
          </View>
        </Sortable.Item>
      );
    }
    if (compact) {
      return (
        <Pressable key={entry.id} disabled={!open} accessibilityRole={open ? 'button' : undefined} onPress={open}
          style={[styles.timelineRow, { borderColor: theme.borderSubtle }]}>
          {body}
        </Pressable>
      );
    }
    return (
      <Pressable key={entry.id} disabled={!open} accessibilityRole={open ? 'button' : undefined} onPress={open}
        style={[styles.timelineRow, { borderColor: dayBorder(accent), backgroundColor: theme.surfaceCard }]}>
        {body}
      </Pressable>
    );
  };

  const renderDay = (day: ItineraryPlan['days'][number], dayIndex: number) => {
    const picture = !compact ? day.entries.find((entry) => entry.imageUrl) : undefined;
    const sortableEntries = Boolean(onReorderItems) && !compact && day.entries.length > 1 && day.entries.every((entry) => Boolean(entry.itemId));
    const accent = accentForDay?.(day.id, dayIndex) ?? dayAccent(null, dayIndex, day.id);
    const card = compact ? (
      <TripPanel>
        <View style={tripStyles.split}>
          <View style={tripStyles.grow}>
            <ThemedText type="smallBold">{day.title}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">{day.date ? sectionDate(day.date, 0) : 'Date open'}</ThemedText>
          </View>
        </View>
        {day.entries.length === 0 && <ThemedText type="small" themeColor="textSecondary">No places for this day yet.</ThemedText>}
        <View style={styles.entryList}>
          {day.entries.map((entry, entryIndex) => renderEntry(day, entry, false, entryIndex, accent, picture?.id))}
        </View>
      </TripPanel>
    ) : (
      <View style={[styles.dayCard, { backgroundColor: dayTint(accent), borderColor: dayBorder(accent) }]}>
        <View style={tripStyles.split}>
          <View style={[tripStyles.row, tripStyles.grow]}>
            {canReorderDays ? (
              <Sortable.Handle accessibilityLabel={`Reorder ${day.title}`} style={styles.dragHandle}>
                <Ionicons name="reorder-three-outline" size={22} color={theme.textSecondary} />
              </Sortable.Handle>
            ) : null}
            <View style={[styles.dayBadge, { backgroundColor: accent }]}>
              <ThemedText style={styles.dayBadgeText}>{dayIndex + 1}</ThemedText>
            </View>
            <View style={tripStyles.grow}>
              <ThemedText type="smallBold" numberOfLines={1}>{day.title}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                {[day.date ? sectionDate(day.date, 0) : 'Date open', `${day.entries.length} ${day.entries.length === 1 ? 'place' : 'places'}`].join(' · ')}
              </ThemedText>
            </View>
          </View>
          {onDay && <PillButton compact variant="ghost" label="Edit day" onPress={() => onDay(day.id)} />}
        </View>
        {picture?.imageUrl && <View>
          <Image source={picture.imageUrl} style={styles.featuredPhoto} contentFit="cover" recyclingKey={picture.id} />
          {picture.photoCredit && <View style={styles.photoCredit}><PillButton compact variant="secondary" label="Photo credit" onPress={() => setCredit(picture.photoCredit ?? undefined)} /></View>}
        </View>}
        {day.accommodation && <ThemedText type="small" themeColor="textSecondary">Stay · {day.accommodation}</ThemedText>}
        {day.spendingMinor != null && day.spendingCurrency && <ThemedText type="small" themeColor="textSecondary">{formatMinor(day.spendingMinor, day.spendingCurrency)} planned</ThemedText>}
        {day.notes && <ThemedText type="small">{day.notes}</ThemedText>}
        {day.entries.length === 0 && <ThemedText type="small" themeColor="textSecondary">No places for this day yet.</ThemedText>}
        {sortableEntries ? (
          <Sortable value={day.entries.map((entry) => entry.itemId!)} scrollRef={scrollRef} gap={Spacing.two}
            onReorder={(ids) => onReorderItems?.(day.id, ids)}>
            {day.entries.map((entry, entryIndex) => renderEntry(day, entry, true, entryIndex, accent, picture?.id))}
          </Sortable>
        ) : day.entries.length > 0 ? (
          <View style={styles.entryList}>
            {day.entries.map((entry, entryIndex) => renderEntry(day, entry, false, entryIndex, accent, picture?.id))}
          </View>
        ) : null}
        {(onGenerate || onEntry) && <View style={tripStyles.wrap}>
          {onGenerate && <PillButton compact variant="secondary" label="Generate day" onPress={() => onGenerate(day.id)} />}
          {onEntry && <PillButton compact variant="secondary" label="Add activity" onPress={() => onEntry(day.id)} />}
        </View>}
      </View>
    );
    if (onReorderDays && !compact) {
      return <Sortable.Item key={day.id} id={day.id}>{card}</Sortable.Item>;
    }
    return <View key={day.id}>{card}</View>;
  };

  return <View style={tripStyles.stack}>
    {plan.days.length === 0 && <TripPanel><ThemedText type="small">Add a trip day and assign destinations to start an itinerary.</ThemedText></TripPanel>}
    {onReorderDays && !compact && plan.days.length > 0 ? (
      <Sortable value={plan.days.map((day) => day.id)} scrollRef={scrollRef} gap={Spacing.three}
        onReorder={(ids) => onReorderDays(ids)}>
        {plan.days.map(renderDay)}
      </Sortable>
    ) : plan.days.map(renderDay)}
    {plan.warnings.length > 0 && <TripPanel><ThemedText type="smallBold">Check these visits</ThemedText>
      {plan.warnings.map((warning, index) => <ThemedText key={index} type="small" themeColor="textSecondary">{warning.title} · {ITINERARY_WARNINGS[warning.code]}</ThemedText>)}
    </TripPanel>}
    {plan.unscheduled.length > 0 && <TripPanel><ThemedText type="smallBold">Unscheduled</ThemedText>
      {plan.unscheduled.map((stop) => <ThemedText key={stop.id} type="small" themeColor="textSecondary">{stop.title}</ThemedText>)}
    </TripPanel>}
    {credit && <TravelPhotoCredit credit={credit} close={() => setCredit(undefined)} />}
  </View>;
}

function ScheduleSheet({ document, boardId, dayId, close, saved }: {
  document: ItineraryDocument; boardId: string; dayId?: string; close: () => void; saved: (document: ItineraryDocument) => void;
}) {
  const [settings, setSettings] = useState({ ...DEFAULT_ITINERARY_SETTINGS, ...document.settings });
  const [replaceManual, setReplaceManual] = useState(false);
  const [preview, setPreview] = useState<{ plan: ItineraryPlan; request: ItineraryGeneration }>();
  const requestPreview = useMutation({ mutationFn: (request: ItineraryGeneration) => workspaceApi.preview(boardId, request),
    onSuccess: (plan, request) => setPreview({ plan, request }) });
  const apply = useMutation({ mutationFn: (request: ItineraryGeneration) => workspaceApi.generate(boardId, request), onSuccess: saved });
  const busy = requestPreview.isPending || apply.isPending;
  function change<K extends keyof ItinerarySettings>(key: K, value: ItinerarySettings[K]) {
    setSettings((current) => ({ ...current, [key]: value }));
    setPreview(undefined);
  }
  return <AppSheet expanded title="Generate itinerary" onClose={() => { if (!busy) close(); }}>
    <TripChoices label="Travel pace" value={settings.pace} options={(['relaxed', 'balanced', 'packed'] as const).map((value) => ({ value, label: readable(value) }))} onChange={(value) => change('pace', value)} />
    <TripChoices label="Transport" value={settings.travelMode} options={TRAVEL_MODES.map((value) => ({ value, label: readable(value) }))} onChange={(value) => change('travelMode', value)} />
    <View style={tripStyles.row}>
      <View style={tripStyles.grow}><TripField label="Daily start (HH:MM)" value={settings.startTime} onChangeText={(value) => change('startTime', value)} maxLength={5} /></View>
      <View style={tripStyles.grow}><TripField label="Daily end (HH:MM)" value={settings.endTime} onChangeText={(value) => change('endTime', value)} maxLength={5} /></View>
    </View>
    <View style={tripStyles.wrap}>{([
      ['respectOrder', 'Respect visiting order'], ['includeBreaks', 'Meal and rest breaks'], ['includeTravel', 'Measured travel time'],
      ['includeExpenses', 'Spending estimate'], ['includeAccommodation', 'Accommodation'], ['scheduleUnassigned', 'Assign unscheduled places'],
    ] as const).map(([key, label]) => <Chip key={key} label={label} active={Boolean(settings[key])} onPress={() => change(key, !settings[key])} />)}
      {document.plan && <Chip label="Replace manual edits" active={replaceManual} onPress={() => { setReplaceManual(!replaceManual); setPreview(undefined); }} />}
    </View>
    <TripError>{(requestPreview.error || apply.error)?.message}</TripError>
    {preview && <NativeTimeline plan={preview.plan} compact />}
    <PillButton label="Preview schedule" loading={requestPreview.isPending} disabled={busy || !validClock(settings.startTime) || !validClock(settings.endTime) || settings.endTime <= settings.startTime}
      variant={preview ? 'secondary' : 'primary'} onPress={() => requestPreview.mutate({
        settings, dayId, replaceManual, revision: document.revision, sourceRevision: document.sourceRevision,
      })} />
    {preview && <PillButton label="Apply itinerary" loading={apply.isPending} disabled={busy} onPress={() => apply.mutate(preview.request)} />}
  </AppSheet>;
}

function ActivitySheet({ entry, dayId, plan, save, remove, close, pending, error }: {
  entry?: ItineraryEntry; dayId: string; plan: ItineraryPlan; close: () => void;
  save: (entry: ItineraryEntryEdit) => void; remove: () => void; pending: boolean; error?: string;
}) {
  const [title, setTitle] = useState(entry?.title ?? '');
  const [day, setDay] = useState(dayId);
  const [kind, setKind] = useState<ItineraryEntryEdit['kind']>(entry?.kind ?? 'activity');
  const [time, setTime] = useState(entry?.startTime ?? '');
  const [duration, setDuration] = useState(entry?.durationMinutes?.toString() ?? '');
  const [notes, setNotes] = useState(entry?.notes ?? '');
  const invalid = !title.trim() || Boolean(time && !validClock(time)) || Boolean(duration && (!/^\d+$/.test(duration) || Number(duration) < 1 || Number(duration) > 1440));
  function shift(minutes: number) {
    const at = validClock(time) ? clockMinutes(time) : 540;
    setTime(clockTime(Math.min(1439, Math.max(0, at + minutes))));
  }
  return <AppSheet expanded title={entry ? 'Edit activity' : 'Add activity'} onClose={() => { if (!pending) close(); }}>
    <TripField label="Activity name" value={title} onChangeText={setTitle} maxLength={200} />
    <TripChoices label="Activity type" value={kind} options={[...new Set([kind, ...supportedEntries])].map((value) => ({ value, label: readable(value) }))} onChange={setKind} />
    <TripChoices label="Trip day" value={day} options={plan.days.map((day) => ({ value: day.id, label: day.title }))} onChange={setDay} />
    <TripField label="Start time (HH:MM)" value={time} onChangeText={setTime} maxLength={5} />
    <View style={tripStyles.wrap}><PillButton compact variant="ghost" label="15 min earlier" onPress={() => shift(-15)} /><PillButton compact variant="ghost" label="15 min later" onPress={() => shift(15)} /></View>
    <TripField label="Duration (min)" keyboardType="number-pad" value={duration} onChangeText={setDuration} maxLength={4} />
    <TripField label="Notes" multiline value={notes} onChangeText={setNotes} maxLength={2000} />
    <TripError>{error}</TripError>
    <PillButton label="Save activity" loading={pending} disabled={invalid} onPress={() => save({
      id: entry?.id, dayId: day, title: title.trim(), kind, startTime: time || null, durationMinutes: duration ? Number(duration) : null, notes: notes.trim() || null,
    })} />
    {entry && <PillButton label="Remove activity" variant="ghost" disabled={pending} onPress={remove} />}
  </AppSheet>;
}

function DayDetailsSheet({ board, day, close, saved }: { board: BoardDetail; day: BoardSection; close: () => void; saved: () => void }) {
  const [title, setTitle] = useState(day.title);
  const [stay, setStay] = useState(day.accommodation ?? '');
  const [notes, setNotes] = useState(day.notes ?? '');
  const update = useMutation({
    mutationFn: () => api.updateSection(board.id, day.id, { title: title.trim(), accommodation: stay.trim() || null, notes: notes.trim() || null }),
    onSuccess: saved,
  });
  return <AppSheet expanded title="Day details" onClose={close}>
    <TripField label="Day name" value={title} onChangeText={setTitle} maxLength={120} />
    <TripField label="Accommodation" value={stay} onChangeText={setStay} maxLength={600} />
    <TripField label="Notes" multiline value={notes} onChangeText={setNotes} maxLength={3000} />
    <TripError>{update.error?.message}</TripError>
    <PillButton label="Save day" loading={update.isPending} disabled={!title.trim()} onPress={() => update.mutate()} />
  </AppSheet>;
}

function PresentItinerary({ board, close }: { board: BoardDetail; close: () => void }) {
  const printingAvailable = canPrintTripPdf();
  const [options, setOptions] = useState<ItineraryShareOptions>({ notes: false, travelers: false, budget: false, map: false });
  const [link, setLink] = useState('');
  const [copied, setCopied] = useState(false);
  const owner = board.role === 'OWNER';
  const canPublish = owner && board.visibility === 'PUBLIC' && !board.archivedAt;
  const presentation = useQuery({ queryKey: ['board', board.id, 'presentation'], queryFn: () => workspaceApi.presentation(board.id) });
  const publication = useQuery({ queryKey: ['board', board.id, 'publication'], queryFn: () => workspaceApi.publication(board.id), enabled: owner });
  const publish = useMutation({ mutationFn: () => workspaceApi.publish(board.id, options), onSuccess: ({ token }) => {
    const origin = process.env.EXPO_PUBLIC_WEB_URL?.trim() || 'https://travel-board.app';
    setLink(new URL('/itineraries/' + token, origin).href);
    setCopied(false);
    void publication.refetch();
  } });
  const revoke = useMutation({ mutationFn: () => workspaceApi.revoke(board.id), onSuccess: () => { setLink(''); void publication.refetch(); } });
  const send = useMutation({ mutationFn: async (kind: 'share' | 'copy' | 'pdf') => {
    if (!presentation.data) return;
    if (kind === 'pdf') await exportTripPdf(presentation.data);
    else if (kind === 'copy') { await Clipboard.setStringAsync(itinerarySummary(presentation.data)); setCopied(true); }
    else await Share.share({ title: board.title, message: itinerarySummary(presentation.data) });
  } });
  return <AppSheet expanded title="Itinerary presentation" onClose={close}>
    {presentation.isLoading && <LoadingSection for="board" />}
    <TripError>{(presentation.error || send.error || publish.error || revoke.error)?.message}</TripError>
    {presentation.data && <>
      {presentation.data.coverImageUrl && <Image source={presentation.data.coverImageUrl} style={styles.presentationPhoto} contentFit="cover" />}
      <ThemedText type="subtitle">{presentation.data.title}</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">{presentation.data.days.length} days · {presentation.data.entries.length} activities</ThemedText>
      <PillButton label="Export PDF" loading={send.isPending && send.variables === 'pdf'} disabled={send.isPending || !printingAvailable} onPress={() => send.mutate('pdf')} />
      {!printingAvailable && <ThemedText type="small" themeColor="textSecondary">{UI_MESSAGES.BOARDS.PDF_REQUIRES_UPDATE}</ThemedText>}
      <View style={tripStyles.wrap}>
        <PillButton variant="secondary" label="Share summary" onPress={() => send.mutate('share')} disabled={send.isPending} />
        <PillButton variant="secondary" label={copied ? 'Summary copied' : 'Copy summary'} onPress={() => send.mutate('copy')} disabled={send.isPending} />
      </View>
      <NativeTimeline compact plan={{
        warnings: [], unscheduled: [], days: presentation.data.days.map((day, index) => ({
          ...day, id: String(index), entries: presentation.data!.entries.filter(({ day }) => day === index).map(({ entry }, order) => ({ ...entry, id: String(order), itemId: null })),
        })),
      }} />
    </>}
    {canPublish && <TripPanel><ThemedText type="smallBold">Public link</ThemedText>
      <View style={tripStyles.wrap}>{([
        ['notes', 'Notes'], ['travelers', 'Travelers'], ['budget', 'Budget'], ['map', 'Map'],
      ] as const).map(([key, label]) => <Chip key={key} label={label} active={options[key]} onPress={() => setOptions({ ...options, [key]: !options[key] })} />)}</View>
      <PillButton label={link || publication.data?.publishedAt ? 'Replace link' : 'Publish itinerary'} loading={publish.isPending} onPress={() => publish.mutate()} />
      {link && <View style={tripStyles.wrap}>
        <PillButton compact variant="secondary" label="Share link" onPress={() => void Share.share({ title: board.title, message: link, url: link })} />
        <PillButton compact variant="ghost" label="Open presentation" onPress={() => void Linking.openURL(link)} />
      </View>}
      {(link || publication.data?.publishedAt) && <PillButton variant="ghost" label="Revoke link" loading={revoke.isPending} onPress={() => revoke.mutate()} />}
    </TripPanel>}
  </AppSheet>;
}

export function TravelItinerary({ board, edit, onItem, onReorderDays, onReorderItems, scrollRef }: {
  board: BoardDetail;
  edit: boolean;
  onItem: (item: BoardItem) => void;
  onReorderDays?: (ids: string[]) => void;
  onReorderItems?: (sectionId: string, ids: string[]) => void;
  scrollRef?: AnimatedRef<Animated.ScrollView>;
}) {
  const client = useQueryClient();
  const key = queryKeys.boardItinerary(board.id);
  const document = useQuery({ queryKey: key, queryFn: () => workspaceApi.itinerary(board.id), enabled: Boolean(board.role) });
  const [editor, setEditor] = useState<Editor>();
  const [chosenDay, setChosenDay] = useState('');
  const [compact, setCompact] = useState(false);
  const current = document.data;
  const plan = current?.plan ?? nativeSourcePlan(board);
  const dayId = plan.days.some((day) => day.id === chosenDay) ? chosenDay : '';
  const dated = new Map(plan.days.flatMap((day) => day.date ? [[day.date.slice(0, 10), day] as const] : []));
  const firstDate = dated.keys().next().value;
  const selectedDate = plan.days.find((day) => day.id === dayId)?.date?.slice(0, 10);
  const displayed = dayId ? { ...plan, days: plan.days.filter((day) => day.id === dayId), warnings: plan.warnings.filter((warning) => warning.dayId === dayId) } : plan;
  const close = () => setEditor(undefined);
  const refresh = () => { close(); void client.invalidateQueries({ queryKey: queryKeys.board(board.id) }); };
  const saved = (value: ItineraryDocument) => { client.setQueryData(key, value); refresh(); };
  const entryIcons = useMemo(() => {
    const map: Record<string, PlaceVisual> = {};
    for (const section of board.sections) for (const item of section.items) map[item.id] = placeIconFor(item);
    return map;
  }, [board.sections]);
  const canReorder = edit && !current?.plan && (
    (Boolean(onReorderDays) && plan.days.length > 1) ||
    (Boolean(onReorderItems) && plan.days.some((day) =>
      day.entries.length > 1 && day.entries.every((entry) => Boolean(entry.itemId)),
    ))
  );
  const update = useMutation({
    mutationFn: (data: { entry?: ItineraryEntryEdit; removeId?: string }) => workspaceApi.editItinerary(board.id, { revision: current?.revision ?? 0, ...data }),
    onSuccess: saved, onError: () => { void document.refetch(); },
  });
  return <View style={tripStyles.stack}>
    <View style={tripStyles.split}><ThemedText type="subtitle">Your itinerary</ThemedText>
      {board.role && <PillButton compact variant="ghost" label="Presentation" onPress={() => setEditor({ kind: 'share' })} />}
    </View>
    {edit && (
      <View style={tripStyles.wrap}>
        {current && plan.days.length > 0 && <PillButton compact label="Generate itinerary" onPress={() => setEditor({ kind: 'generate' })} />}
        {canReorder && (
          <ThemedText type="small" themeColor="textSecondary">Hold the grip icon and drag to reorder days or places.</ThemedText>
        )}
      </View>
    )}
    {plan.days.length > 0 && <>
      {firstDate && dated.size === plan.days.length ? (
        <View style={tripStyles.stack}>
          <View style={tripStyles.split}>
            <ThemedText type="smallBold">Trip days</ThemedText>
            {dayId ? <PillButton compact variant="ghost" label="Show all days" onPress={() => setChosenDay('')} /> : null}
          </View>
          <WeekStrip
            scroll
            start={new Date(firstDate + 'T12:00:00')}
            length={plan.days.length}
            value={selectedDate ? new Date(selectedDate + 'T12:00:00') : null}
            disabled={(date) => !dated.has(calendarValue(date))}
            marks={(date) => {
              const day = dated.get(calendarValue(date));
              return day?.entries.length ? { dots: ['primary'] } : undefined;
            }}
            onValueChange={(date) => setChosenDay(dated.get(calendarValue(date))?.id ?? '')}
          />
        </View>
      ) : <TripChoices label="Trip days" value={dayId} onChange={setChosenDay} options={[{ value: '', label: 'All days' }, ...plan.days.map((day, index) => ({ value: day.id, label: 'Day ' + (index + 1) }))]} />}
      <TripChoices label="Itinerary detail" value={compact ? 'compact' : 'detailed'} onChange={(value) => setCompact(value === 'compact')}
        options={[{ value: 'compact', label: 'Compact' }, { value: 'detailed', label: 'Detailed' }]} />
    </>}
    {board.role && document.isPending && <LoadingSection for="board" />}
    {document.isError && <PillButton compact variant="ghost" label="Retry itinerary" onPress={() => void document.refetch()} />}
    {current?.outdated && <TripPanel><ThemedText type="small">The board changed after this schedule was saved.</ThemedText>
      {edit && <PillButton compact variant="secondary" label="Preview a refresh" onPress={() => setEditor({ kind: 'generate' })} />}
    </TripPanel>}
    <NativeTimeline plan={displayed} compact={compact} onGenerate={edit && current ? (dayId) => setEditor({ kind: 'generate', dayId }) : undefined}
      onDay={edit ? (id) => { const day = board.sections.find((section) => section.id === id); if (day) setEditor({ kind: 'day', day }); } : undefined}
      onEntry={edit && current?.plan ? (dayId, entry) => { update.reset(); setEditor({ kind: 'entry', dayId, entry }); } : undefined}
      onItem={(id) => { const item = board.sections.flatMap((section) => section.items).find((candidate) => id === candidate.id); if (item) onItem(item); }}
      onReorderDays={dayId ? undefined : edit && !current?.plan ? onReorderDays : undefined}
      onReorderItems={edit && !current?.plan ? onReorderItems : undefined}
      accentForDay={(dayId, index) => dayAccent(board.sections.find((section) => section.id === dayId)?.color, index, dayId)}
      entryIcons={entryIcons}
      scrollRef={scrollRef} />
    {editor?.kind === 'generate' && current && <ScheduleSheet document={current} boardId={board.id} dayId={editor.dayId} close={close} saved={saved} />}
    {editor?.kind === 'day' && <DayDetailsSheet board={board} day={editor.day} close={close} saved={refresh} />}
    {editor?.kind === 'entry' && <ActivitySheet key={editor.entry?.id ?? editor.dayId} entry={editor.entry} dayId={editor.dayId} plan={plan}
      close={close} pending={update.isPending} error={update.error?.message} save={(entry) => update.mutate({ entry })}
      remove={() => { if (editor.entry) update.mutate({ removeId: editor.entry.id }); }} />}
    {editor?.kind === 'share' && <PresentItinerary board={board} close={close} />}
  </View>;
}

const styles = StyleSheet.create({
  dayCard: { borderWidth: 1, borderRadius: Radius.xl, padding: Spacing.three, gap: Spacing.two },
  dayBadge: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  dayBadgeText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  entryList: { gap: Spacing.two },
  entryNumber: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  entryNumberText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },
  entryIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  timelineRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 51, paddingHorizontal: Spacing.one, paddingVertical: Spacing.two, borderWidth: 1, borderRadius: Radius.lg },
  timelineItem: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one, borderWidth: 1, borderRadius: Radius.lg, paddingLeft: Spacing.one, paddingRight: Spacing.half },
  timelinePress: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 51, paddingVertical: Spacing.two },
  dragHandle: { paddingHorizontal: 3, paddingVertical: 8 },
  time: { minWidth: 42, fontVariant: ['tabular-nums'] },
  thumbnail: { width: 50, height: 45, borderRadius: Radius.md },
  featuredPhoto: { height: 128, borderRadius: Radius.lg },
  photoCredit: { position: 'absolute', bottom: 8, right: 8 },
  presentationPhoto: { height: 185, borderRadius: Radius.xl },
});
