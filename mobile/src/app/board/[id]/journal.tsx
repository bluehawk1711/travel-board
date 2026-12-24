import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { canEditBoard, JOURNAL_MOODS, JOURNAL_PHOTO_LIMIT, journalMetadata, type JournalMetadata } from '@travel-board/shared';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenHeader } from '@/components/premium/screen-header';
import { ThemedText } from '@/components/themed-text';
import { AppSelect } from '@/components/ui/app-select';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { LoadingSection } from '@/components/ui/loading-section';
import { Chip, PillButton } from '@/components/ui/pill-button';
import { ThemedInput } from '@/components/ui/themed-input';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import { sectionDate, sectionDateValue } from '@/lib/board-display';
import { itemMetadata, type BoardItem, type BoardSection } from '@/lib/board-types';
import { prepareImageForUpload } from '@/lib/image-upload';
import { queryKeys } from '@/lib/query-keys';

interface Draft { entry?: BoardItem; stopId?: string }

export default function JournalScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { id, day } = useLocalSearchParams<{ id: string; day?: string }>();
  const [selectedDay, setSelectedDay] = useState(day);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [gallery, setGallery] = useState(false);
  const boardQuery = useQuery({
    queryKey: queryKeys.board(id),
    queryFn: () => api.getBoard(id),
    enabled: Boolean(id),
  });
  const board = boardQuery.data;
  const dayIndex = Math.max(0, board?.sections.findIndex((section) => section.id === selectedDay) ?? 0);
  const activeDay = board?.sections[dayIndex];
  const canEdit = canEditBoard(board);
  const entries = activeDay?.items.flatMap((entry) => {
    const metadata = itemMetadata(entry, 'JOURNAL');
    return metadata ? [{ entry, metadata }] : [];
  }) ?? [];

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.screen, { backgroundColor: theme.background }]}>
      <ScreenHeader title="Trip journal" divider />
      <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {boardQuery.isPending ? <LoadingSection for="board" /> : null}
          {boardQuery.isError ? <PillButton label="Retry journal" variant="ghost" onPress={() => void boardQuery.refetch()} /> : null}
          {board && activeDay ? (
            <>
              <ThemedText type="subtitle" accessibilityRole="header">{board.title}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">Entries and photos follow this board’s visibility.</ThemedText>
              <AppSelect label="Journal day" value={activeDay.id}
                options={board.sections.map((section) => ({ value: section.id, label: section.title }))}
                onChange={(sectionId) => { setDraft(null); setSelectedDay(sectionId); }} />
              <View style={styles.row}>
                <Chip label="Timeline" active={!gallery} onPress={() => setGallery(false)} />
                <Chip label="Photos" active={gallery} onPress={() => { setDraft(null); setGallery(true); }} />
              </View>
              {gallery ? (
                <View style={styles.photos}>
                  {entries.flatMap(({ entry, metadata }) => metadata.photos.map((url) => <Image key={`${entry.id}:${url}`} source={url} accessibilityLabel={entry.title} style={styles.photo} contentFit="cover" />))}
                  {entries.every(({ metadata }) => !metadata.photos.length) ? <ThemedText type="small" themeColor="textSecondary">There are no photos for this day.</ThemedText> : null}
                </View>
              ) : (
                <>
                  <View style={styles.dayHeader}>
                    <View style={styles.dayName}>
                      <ThemedText type="subtitle">{activeDay.title}</ThemedText>
                      <ThemedText type="small" themeColor="textSecondary">{sectionDate(board.startDate, dayIndex) ?? ''}</ThemedText>
                    </View>
                    {canEdit ? <PillButton compact label="Add entry" onPress={() => setDraft({})} /> : null}
                  </View>
                  {draft && canEdit ? (
                    <EntryEditor key={`${activeDay.id}:${draft.entry?.id ?? draft.stopId ?? 'new'}`} boardId={board.id} day={activeDay} date={sectionDateValue(board.startDate, dayIndex)} draft={draft} onClose={() => setDraft(null)} />
                  ) : null}
                  {entries.length === 0 && !draft ? <ThemedText type="small" themeColor="textSecondary">This day has no journal entries.</ThemedText> : null}
                  {entries.map(({ entry, metadata }) => {
                    const stop = activeDay.items.find((item) => item.id === metadata.stopId);
                    return (
                      <View key={entry.id} style={[styles.entry, { borderColor: theme.borderSubtle, backgroundColor: theme.surfaceCard }]}>
                        {metadata.photos.length ? (
                          <View style={styles.photos}>
                            {metadata.photos.map((url) => <Image key={url} source={url} accessibilityLabel={entry.title} style={styles.photo} contentFit="cover" />)}
                          </View>
                        ) : null}
                        <ThemedText type="subtitle">{entry.title}</ThemedText>
                        {entry.description ? <ThemedText>{entry.description}</ThemedText> : null}
                        <ThemedText type="small" themeColor="textSecondary">{[metadata.mood, metadata.weather, ...metadata.tags].filter(Boolean).join(' · ')}</ThemedText>
                        <View style={styles.row}>
                          {stop ? <PillButton compact label={stop.title} variant="ghost" onPress={() => router.push({ pathname: '/board/[id]/map', params: { id, day: activeDay.id, focus: stop.id } })} /> : null}
                          {canEdit ? <PillButton compact label="Edit entry" variant="secondary" onPress={() => setDraft({ entry })} /> : null}
                        </View>
                      </View>
                    );
                  })}
                  {canEdit ? activeDay.items
                    .filter((item) => item.lat !== null && item.lng !== null && !entries.some(({ metadata }) => metadata.stopId === item.id))
                    .map((item) => (
                      <View key={item.id} style={[styles.dayHeader, styles.entry, { borderColor: theme.borderSubtle }]}>
                        <ThemedText type="smallBold" style={styles.dayName}>{item.title}</ThemedText>
                        <PillButton compact label="Write about stop" variant="secondary" onPress={() => setDraft({ stopId: item.id })} />
                      </View>
                    )) : null}
                </>
              )}
            </>
          ) : board ? <ThemedText type="small" themeColor="textSecondary">Add a day to the board to start the journal.</ThemedText> : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function EntryEditor({ boardId, day, date, draft, onClose }: {
  boardId: string; day: BoardSection; date: string | null; draft: Draft; onClose: () => void;
}) {
  const theme = useTheme();
  const client = useQueryClient();
  const { entry } = draft;
  const metadata = entry ? itemMetadata(entry, 'JOURNAL') : null;
  const [title, setTitle] = useState(entry?.title ?? '');
  const [body, setBody] = useState(entry?.description ?? '');
  const [mood, setMood] = useState<JournalMetadata['mood']>(metadata?.mood ?? null);
  const [weather, setWeather] = useState(metadata?.weather ?? '');
  const [tags, setTags] = useState(metadata?.tags.join(', ') ?? '');
  const [photos, setPhotos] = useState(metadata?.photos ?? []);
  const [picks, setPicks] = useState<ImagePicker.ImagePickerAsset[]>([]);
  const [pickError, setPickError] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const save = useMutation({
    mutationFn: async (remove: boolean) => {
      if (remove && entry) { await api.deleteItem(boardId, day.id, entry.id); return; }
      const images = [...photos];
      for (const pick of picks) {
        const prepared = await prepareImageForUpload(pick);
        const resized = prepared.uri !== pick.uri;
        const { url } = await api.uploadImage({
          uri: prepared.uri,
          type: resized ? 'image/jpeg' : pick.mimeType ?? 'image/jpeg',
          name: resized ? 'journal.jpg' : pick.fileName ?? 'journal.jpg',
        });
        images.push(url);
      }
      const values = {
        title: title.trim(),
        description: body.trim(),
        imageUrl: images[0] ?? null,
        metadata: journalMetadata({ mood, weather, tags, photos: images, stopId: metadata?.stopId ?? draft.stopId ?? null }),
      };
      if (entry) await api.updateItem(boardId, day.id, entry.id, values);
      else await api.createItem(boardId, day.id, {
        ...values,
        type: 'NOTE',
        date: date ?? undefined,
        position: Math.max(-1, ...day.items.map((item) => item.position)) + 1,
      });
    },
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: queryKeys.board(boardId) });
      onClose();
    },
  });
  const remaining = JOURNAL_PHOTO_LIMIT - photos.length;
  const input = [styles.input, { borderColor: theme.borderSubtle, backgroundColor: theme.backgroundElement }];
  const pickPhotos = async () => {
    setPickError(null);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: remaining > 1, selectionLimit: remaining, quality: 0.85 });
      if (!result.canceled) setPicks(result.assets.slice(0, remaining));
    } catch {
      setPickError('Could not open the photo library.');
    }
  };
  return (
    <View style={[styles.entry, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
      <ThemedText type="smallBold">{entry ? 'Edit journal entry' : 'New journal entry'}</ThemedText>
      <ThemedInput style={input} accessibilityLabel="Title" placeholder="Title" maxLength={200} value={title} onChangeText={setTitle} />
      <ThemedInput style={[input, styles.body]} accessibilityLabel="What happened?" placeholder="What happened?" multiline maxLength={2000} value={body} onChangeText={setBody} />
      <AppSelect label="Mood" value={mood ?? 'none'}
        options={[{ value: 'none', label: 'No mood' }, ...JOURNAL_MOODS.map((value) => ({ value, label: value }))]}
        onChange={(value) => setMood(value === 'none' ? null : value)} />
      <ThemedInput style={input} accessibilityLabel="Observed weather" placeholder="Observed weather" maxLength={80} value={weather} onChangeText={setWeather} />
      <ThemedInput style={input} accessibilityLabel="Tags, separated by commas" placeholder="Tags, separated by commas" maxLength={240} value={tags} onChangeText={setTags} />
      {photos.length ? (
        <View style={styles.photos}>
          {photos.map((url, index) => <View key={url} style={styles.photoControl}>
            <Image source={url} style={styles.photo} contentFit="cover" />
            <PillButton compact label={`Remove photo ${index + 1}`} variant="ghost" disabled={save.isPending} onPress={() => setPhotos(photos.filter((photo) => photo !== url))} />
          </View>)}
        </View>
      ) : null}
      {remaining > 0 ? <PillButton compact label={picks.length ? `${picks.length} new photos selected` : 'Choose photos'} variant="secondary" disabled={save.isPending} onPress={() => void pickPhotos()} /> : null}
      {pickError || save.isError ? <ThemedText type="small" themeColor="danger" accessibilityRole="alert">{pickError ?? save.error?.message}</ThemedText> : null}
      <View style={styles.row}>
        <PillButton compact label="Save entry" loading={save.isPending} disabled={!title.trim()} onPress={() => save.mutate(false)} />
        <PillButton compact label="Cancel" variant="ghost" disabled={save.isPending} onPress={onClose} />
        {entry ? <PillButton compact label="Delete entry" variant="ghost" disabled={save.isPending} onPress={() => setDeleteOpen(true)} /> : null}
      </View>
      <ConfirmDialog
        visible={deleteOpen}
        title="Delete journal entry?"
        message={entry ? `“${entry.title}” will be removed from this day.` : undefined}
        confirmLabel="Delete"
        destructive
        loading={save.isPending}
        onConfirm={() => { setDeleteOpen(false); save.mutate(true); }}
        onClose={() => setDeleteOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: Spacing.four, paddingBottom: Spacing.six, gap: Spacing.three },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.two },
  dayHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  dayName: { flex: 1 },
  entry: { padding: Spacing.three, gap: Spacing.two, borderWidth: StyleSheet.hairlineWidth, borderRadius: Radius.lg },
  photos: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  photo: { width: '48%', minWidth: 90, aspectRatio: 4 / 3, borderRadius: Radius.md },
  photoControl: { gap: Spacing.one, flexBasis: '48%' },
  input: { minHeight: 48, borderRadius: Radius.md, borderWidth: StyleSheet.hairlineWidth, padding: Spacing.two },
  body: { minHeight: 112, textAlignVertical: 'top' },
});
