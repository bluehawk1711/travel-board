import { ThemedInput } from '@/components/ui/themed-input';
import { Ionicons } from '@/components/ui/brand-icons';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';

import { ImageEditSheet } from '@/components/image-edit-sheet';
import { ThemedText } from '@/components/themed-text';
import { CalendarField } from '@/components/ui/calendar-field';
import { Chip } from '@/components/ui/pill-button';
import { PlaceCoverSearch, TripMemberPicker } from '@/components/board/trip-pickers';
import { GlassSurface } from '@/components/premium/glass';
import { boardCoverPlaceholder } from '@/constants/board-cover';
import { Radius, Shadows, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, ApiError } from '@/lib/api';
import type { EditableImage } from '@/lib/image-edit';
import { prepareImageForUpload } from '@/lib/image-upload';
import { queryKeys } from '@/lib/query-keys';
import { MAX_TRIP_DAYS, TRIP_CURRENCIES, tripDateCount, UI_MESSAGES, type TripCoverCredit } from '@travel-board/shared';
import type { SearchUser } from '@/lib/types';

export type BoardVisibility = 'PUBLIC' | 'PRIVATE';
export type BoardType = 'ITINERARY' | 'FREEFORM';

export interface BoardFormValues {
  title: string;
  destination?: string;
  description?: string;
  visibility: BoardVisibility;
  boardType: BoardType;
  /** Admin-curated trip theme; null clears it. */
  categoryId?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  coverImageUrl?: string;
  coverCredit?: TripCoverCredit | null;
  dayCount?: number;
  currency?: string;
  reminderDays?: number | null;
  memberIds?: string[];
  /** Edit only: archive (true) or restore (false) the trip. */
  archived?: boolean;
}

/** Uppercase field label used across the form. */
function FieldLabel({ children }: { children: string }) {
  return (
    <ThemedText type="smallBold" themeColor="textSecondary" style={styles.fieldLabel}>
      {children}
    </ThemedText>
  );
}

/** One option of a segmented control (type / visibility pickers). */
function SegOption({
  active,
  icon,
  label,
  onPress,
}: {
  active: boolean;
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.segOption,
        active && { backgroundColor: theme.surfaceCard, ...Shadows.card },
      ]}
    >
      <Ionicons name={icon} size={14} color={active ? theme.primary : theme.textSecondary} />
      <ThemedText type="smallBold" themeColor={active ? 'text' : 'textSecondary'}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

/**
 * Shared create/edit board form. `create.tsx` and `edit.tsx` differ only in the
 * initial values and submit handler, so the whole form lives here — one place
 * to change a field (AGENTS.md §4: reuse components, never copy them).
 */
export function BoardForm({
  initialValues,
  submitLabel,
  onSubmit,
  saving = false,
  manageSettings = true,
  error,
}: {
  initialValues?: Partial<BoardFormValues>;
  submitLabel: string;
  onSubmit: (values: BoardFormValues) => void | Promise<void>;
  saving?: boolean;
  manageSettings?: boolean;
  error?: string | null;
}) {
  const theme = useTheme();
  const [title, setTitle] = useState(initialValues?.title ?? '');
  const [destination, setDestination] = useState(
    initialValues?.destination ?? '',
  );
  const [description, setDescription] = useState(
    initialValues?.description ?? '',
  );
  const [startDate, setStartDate] = useState(initialValues?.startDate ?? '');
  const [endDate, setEndDate] = useState(initialValues?.endDate ?? '');
  const [visibility, setVisibility] = useState<BoardVisibility>(
    initialValues?.visibility ?? 'PUBLIC',
  );
  const boardType: BoardType = initialValues?.boardType ?? 'ITINERARY';
  const [categoryId, setCategoryId] = useState<string | null>(
    initialValues?.categoryId ?? null,
  );
  const [archived, setArchived] = useState(initialValues?.archived ?? false);
  /** Only an existing board can be archived — new boards start active. */
  const canArchive = initialValues?.archived !== undefined;
  const [coverImageUrl, setCoverImageUrl] = useState<string | null>(
    initialValues?.coverImageUrl ?? null,
  );
  const [coverCredit, setCoverCredit] = useState<TripCoverCredit | null>(initialValues?.coverCredit ?? null);
  const [selectingCover, setSelectingCover] = useState(false);
  const minimumDays = Math.max(1, initialValues?.dayCount ?? 0);
  const [days, setDays] = useState(String(canArchive ? minimumDays : 7));
  const [currency, setCurrency] = useState(initialValues?.currency ?? 'INR');
  const [reminder, setReminder] = useState<number | null>(canArchive ? initialValues?.reminderDays ?? null : 3);
  const [customReminder, setCustomReminder] = useState(reminder !== null && ![1, 3, 9].includes(reminder));
  const [members, setMembers] = useState<SearchUser[]>([]);
  const datedDays = tripDateCount(startDate, endDate);
  const dayCount = datedDays ?? Number(days);
  const invalidDays = boardType === 'ITINERARY' && (!Number.isInteger(dayCount) || dayCount > MAX_TRIP_DAYS || dayCount < 1);
  const { data: categories } = useQuery({
    queryKey: queryKeys.boardCategories(),
    queryFn: ({ signal }) => api.getBoardCategories(signal),
    staleTime: 5 * 60_000,
  });
  const [localError, setLocalError] = useState<string | null>(null);
  /** Cover photo waiting for the in-app crop/rotate step (Phase 2.5). */
  const [editImage, setEditImage] = useState<EditableImage | null>(null);

  // Cover upload runs through a React Query mutation.
  const coverMutation = useMutation({
    mutationFn: (asset: { uri: string; name: string; type: string }) =>
      api.uploadImage(asset),
    onSuccess: ({ url }) => {
      setCoverImageUrl(url);
      setCoverCredit(null);
    },
    onError: (err: Error) => {
      setLocalError(
        err instanceof ApiError
          ? err.message
          : UI_MESSAGES.BOARDS.COVER_UPLOAD_FAILED,
      );
    },
  });
  const uploadingCover = coverMutation.isPending;

  const pickCover = useCallback(async () => {
    setLocalError(null);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.8,
      });
      if (result.canceled || !result.assets?.[0]) return;

      const asset = result.assets[0];
      // The in-app editor takes over the crop (no system crop on Android).
      setEditImage({
        uri: asset.uri,
        width: asset.width,
        height: asset.height,
      });
    } catch {
      setLocalError(UI_MESSAGES.BOARDS.COVER_UPLOAD_FAILED);
    }
  }, []);

  /** Uploads the cover the user settled on in the editor. */
  const uploadCover = useCallback(
    async (edited: EditableImage) => {
      setEditImage(null);
      try {
        // Scale huge camera photos down before the upload.
        const prepared = await prepareImageForUpload(edited);
        coverMutation.mutate({
          uri: prepared.uri,
          name: 'cover.jpg',
          type: 'image/jpeg',
        });
      } catch {
        setLocalError(UI_MESSAGES.BOARDS.COVER_UPLOAD_FAILED);
      }
    },
    [coverMutation],
  );

  const submit = useCallback(() => {
    if (invalidDays || selectingCover || uploadingCover) return;
    if (!title.trim()) {
      setLocalError(UI_MESSAGES.BOARDS.TITLE_REQUIRED);
      return;
    }
    setLocalError(null);
    void onSubmit({
      title: title.trim(),
      destination: destination.trim() || undefined,
      description: description.trim() || undefined,
      visibility,
      boardType,
      categoryId,
      startDate: startDate || null,
      endDate: endDate || null,
      coverImageUrl: coverImageUrl ?? undefined,
      coverCredit,
      currency,
      reminderDays: reminder,
      ...(boardType === 'ITINERARY' && dayCount <= MAX_TRIP_DAYS ? { dayCount } : {}),
      ...(!canArchive ? { memberIds: members.map((user) => user.id) } : {}),
      ...(canArchive ? { archived } : {}),
    });
  }, [
    title,
    destination,
    description,
    visibility,
    boardType,
    categoryId,
    startDate,
    endDate,
    coverImageUrl,
    coverCredit,
    currency,
    reminder,
    dayCount,
    members,
    invalidDays,
    selectingCover,
    uploadingCover,
    canArchive,
    archived,
    onSubmit,
  ]);

  const inputStyle = [
    styles.input,
    {
      backgroundColor: theme.backgroundElement,
      borderColor: theme.borderSubtle,
      color: theme.text,
    },
  ];
  const shownError = error ?? localError;

  return (
    <>
    <View style={styles.form}>
      {/* Cover hero picker */}
      <Pressable
        onPress={() => void pickCover()}
        style={({ pressed }) => [
          styles.cover,
          { backgroundColor: theme.backgroundElement, borderColor: theme.borderSubtle },
          pressed && styles.pressed,
        ]}
      >
        <Image
          source={coverImageUrl ? { uri: coverImageUrl } : boardCoverPlaceholder}
          placeholder={boardCoverPlaceholder}
          placeholderContentFit="cover"
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          transition={200}
        />
        <View style={[styles.coverScrim, { backgroundColor: theme.overlay }]} />
        <View style={styles.coverCenter}>
          <View style={[styles.coverIcon, { backgroundColor: theme.overlay }]}>
            {uploadingCover ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <Ionicons
                name={coverImageUrl ? 'image-outline' : 'camera-outline'}
                size={20}
                color="#fff"
              />
            )}
          </View>
          <ThemedText type="smallBold" style={{ color: '#fff' }}>
            {uploadingCover
              ? 'Uploading…'
              : coverImageUrl
                ? 'Change cover image'
                : 'Add cover image'}
          </ThemedText>
        </View>
      </Pressable>
      <PlaceCoverSearch onPending={setSelectingCover} onSelect={(url, credit) => { setCoverImageUrl(url); setCoverCredit(credit); }} />

      {/* Title */}
      <View style={styles.field}>
        <FieldLabel>TITLE *</FieldLabel>
        <ThemedInput
          style={[...inputStyle, styles.titleInput]}
          placeholder="e.g. Iceland Ring Road — Photo Spots"
          placeholderTextColor={theme.textSecondary}
          value={title}
          onChangeText={setTitle}
        />
      </View>

      {/* Destination */}
      <View style={styles.field}>
        <FieldLabel>DESTINATION</FieldLabel>
        <View
          style={[
            styles.inputRow,
            { backgroundColor: theme.backgroundElement, borderColor: theme.borderSubtle },
          ]}
        >
          <Ionicons name="location-outline" size={17} color={theme.textSecondary} />
          <ThemedInput
            style={[styles.inputFlex, { color: theme.text }]}
            placeholder="Where to? (optional)"
            placeholderTextColor={theme.textSecondary}
            value={destination}
            onChangeText={setDestination}
          />
        </View>
      </View>

      {/* Description */}
      <View style={styles.field}>
        <FieldLabel>DESCRIPTION</FieldLabel>
        <ThemedInput
          style={[...inputStyle, styles.textArea]}
          placeholder="What's this trip about? (optional)"
          placeholderTextColor={theme.textSecondary}
          multiline
          numberOfLines={3}
          value={description}
          onChangeText={setDescription}
        />
      </View>

      <View style={styles.field}>
        <FieldLabel>TRIP DATES</FieldLabel>
        <View style={styles.dateRow}>
          <CalendarField label="Start date" value={startDate} onChange={(value) => {
            setStartDate(value);
            if (value && endDate && endDate < value) setEndDate(value);
          }} />
          <CalendarField label="End date" value={endDate} minimum={startDate} onChange={setEndDate} />
        </View>
      </View>
      <GlassSurface style={[styles.options, { borderColor: theme.borderSubtle }]}>
        {boardType === 'ITINERARY' ? (
          <View style={styles.field}>
            <FieldLabel>NUMBER OF DAYS</FieldLabel>
            <ThemedInput accessibilityLabel="Number of days" style={inputStyle} keyboardType="number-pad" value={datedDays ? String(dayCount) : days} editable={datedDays === null} maxLength={3} onChangeText={(value) => setDays(value.replace(/\D/g, ''))} />
            {invalidDays ? <ThemedText type="small" themeColor="danger">Choose a valid number of trip days.</ThemedText> : null}
            {!invalidDays && dayCount < (initialValues?.dayCount ?? 0) && <ThemedText type="small" themeColor="textSecondary">Stops from removed days move to Unscheduled.</ThemedText>}
          </View>
        ) : null}
        {manageSettings && <View style={styles.field}>
          <FieldLabel>CURRENCY</FieldLabel>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.themeChips}>
            {[...new Set([currency, ...TRIP_CURRENCIES])].map((code) => <Chip key={code} label={code} active={currency === code} onPress={() => setCurrency(code)} />)}
          </ScrollView>
        </View>}
        <View style={styles.field}>
          <FieldLabel>REMINDER</FieldLabel>
          <View style={styles.optionRow}>
            {([null, 1, 3, 9] as const).map((value) => <Chip key={String(value)} label={value === null ? 'None' : `${value} ${value === 1 ? 'day' : 'days'}`} active={!customReminder && reminder === value} onPress={() => { setCustomReminder(false); setReminder(value); }} />)}
            <Chip label="Custom" active={customReminder} onPress={() => { setCustomReminder(true); setReminder(reminder ?? 0); }} />
          </View>
          {customReminder ? <ThemedInput accessibilityLabel="Days before trip" style={inputStyle} keyboardType="number-pad" value={String(reminder ?? 0)} maxLength={2} onChangeText={(value) => setReminder(Math.min(90, Number(value.replace(/\D/g, ''))))} /> : null}
        </View>
        {!canArchive ? <TripMemberPicker selected={members} onChange={setMembers} /> : null}
      </GlassSurface>

      {/* Trip theme — admin-curated taxonomy. */}
      {categories && categories.length > 0 ? (
        <View style={styles.field}>
          <FieldLabel>TRIP THEME</FieldLabel>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.themeChips}
          >
            <Chip
              label="No theme"
              active={categoryId === null}
              onPress={() => setCategoryId(null)}
            />
            {categories.map((category) => (
              <Chip
                key={category.id}
                label={category.name}
                active={categoryId === category.id}
                onPress={() => setCategoryId(category.id)}
              />
            ))}
          </ScrollView>
        </View>
      ) : null}

      {/* Visibility */}
      {manageSettings && <View style={styles.field}>
        <FieldLabel>VISIBILITY</FieldLabel>
        <View style={[styles.segment, { backgroundColor: theme.backgroundElement }]}>
          <SegOption
            active={visibility === 'PUBLIC'}
            icon="globe-outline"
            label="Public"
            onPress={() => setVisibility('PUBLIC')}
          />
          <SegOption
            active={visibility === 'PRIVATE'}
            icon="lock-closed-outline"
            label="Private"
            onPress={() => setVisibility('PRIVATE')}
          />
        </View>
        <ThemedText type="small" themeColor="textSecondary" style={styles.hint}>
          {visibility === 'PUBLIC'
            ? 'Anyone can discover and save this board.'
            : 'Only you and collaborators can open it.'}
        </ThemedText>
      </View>}

      {/* Archive — an archived trip keeps its days but leaves discovery. */}
      {canArchive && manageSettings ? (
        <View style={styles.field}>
          <FieldLabel>TRIP STATUS</FieldLabel>
          <View style={[styles.segment, { backgroundColor: theme.backgroundElement }]}>
            <SegOption
              active={!archived}
              icon="sunny-outline"
              label="Active"
              onPress={() => setArchived(false)}
            />
            <SegOption
              active={archived}
              icon="archive-outline"
              label="Archived"
              onPress={() => setArchived(true)}
            />
          </View>
          <ThemedText type="small" themeColor="textSecondary" style={styles.hint}>
            {archived
              ? 'Hidden from Explore and public links; you and collaborators keep access.'
              : 'Listed in Explore when the board is public.'}
          </ThemedText>
        </View>
      ) : null}

      {shownError ? (
        <ThemedText type="small" style={{ color: theme.danger }}>
          {shownError}
        </ThemedText>
      ) : null}

      <Pressable
        onPress={submit}
        disabled={saving || invalidDays || selectingCover || uploadingCover}
        style={[
          styles.primaryButton,
          { backgroundColor: theme.primary },
          !saving && Shadows.fab,
          saving && styles.disabled,
        ]}
      >
        {saving ? (
          <ActivityIndicator color={theme.onPrimary} />
        ) : (
          <>
            <Ionicons name="checkmark-circle-outline" size={17} color={theme.onPrimary} />
            <ThemedText type="smallBold" style={{ color: theme.onPrimary }}>
              {submitLabel}
            </ThemedText>
          </>
        )}
      </Pressable>
    </View>
    <ImageEditSheet
      visible={editImage != null}
      asset={editImage}
      onCancel={() => setEditImage(null)}
      onApply={(edited) => void uploadCover(edited)}
    />
    </>
  );
}

const styles = StyleSheet.create({
  options: { padding: Spacing.three, gap: Spacing.three, borderWidth: StyleSheet.hairlineWidth },
  optionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  form: { gap: Spacing.four },
  field: { gap: Spacing.one + Spacing.half },
  fieldLabel: { letterSpacing: 0.6, fontSize: 10 },

  cover: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: Radius.xl,
    borderWidth: 1,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverScrim: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, opacity: 0.35 },
  coverCenter: { alignItems: 'center', gap: Spacing.one + Spacing.half },
  coverIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.85, transform: [{ scale: 0.99 }] },

  input: {
    borderWidth: 1,
    borderRadius: Radius.md + 2,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + Spacing.half,
    fontSize: 15,
  },
  titleInput: { fontSize: 17, fontWeight: '700' },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderWidth: 1,
    borderRadius: Radius.md + 2,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + Spacing.half,
  },
  inputFlex: { flex: 1, fontSize: 15, padding: 0 },
  textArea: { minHeight: 80, textAlignVertical: 'top', fontSize: 15 },

  segment: {
    flexDirection: 'row',
    gap: Spacing.half,
    padding: Spacing.half + 1,
    borderRadius: Radius.full,
  },
  segOption: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.one,
    paddingVertical: Spacing.two,
    borderRadius: Radius.full,
  },
  hint: { fontSize: 11, marginTop: -Spacing.one },

  dateRow: { flexDirection: 'row', gap: Spacing.two },
  themeChips: { gap: Spacing.two, paddingRight: Spacing.two },
  dateInput: { flex: 1 },

  primaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.one,
    borderRadius: Radius.full,
    paddingVertical: Spacing.three + Spacing.half,
    marginTop: Spacing.one,
  },
  disabled: { opacity: 0.5 },
});
