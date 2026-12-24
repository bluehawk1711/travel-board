import { ThemedInput } from '@/components/ui/themed-input';
import { Ionicons } from '@/components/ui/brand-icons';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';

import { ImageEditSheet } from '@/components/image-edit-sheet';
import { ThemedText } from '@/components/themed-text';
import { CalendarField } from '@/components/ui/calendar-field';
import { ClockField } from '@/components/ui/clock-field';
import { Chip, PillButton } from '@/components/ui/pill-button';
import { AppSelect } from '@/components/ui/app-select';
import { CoverCamera } from '@/components/board/cover-camera';
import { hasCamera } from '@/components/panelui/camera';
import { PlaceCoverSearch, TripMemberPicker } from '@/components/board/trip-pickers';
import { GlassSurface } from '@/components/premium/glass';
import { boardCoverPlaceholder } from '@/constants/board-cover';
import { Radius, Shadows, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, ApiError } from '@/lib/api';
import type { EditableImage } from '@/lib/image-edit';
import { prepareImageForUpload } from '@/lib/image-upload';
import { queryKeys } from '@/lib/query-keys';
import { EXPERIENCE_ACTIVITIES, EXPERIENCE_THEMES, EXPERIENCE_TYPES, MAX_TRIP_DAYS, TRIP_CURRENCIES, tripDateCount, validTripClocks, UI_MESSAGES, type ExperienceType, type TripCoverCredit } from '@travel-board/shared';
import type { SearchUser } from '@/lib/types';

export type BoardVisibility = 'PUBLIC' | 'PRIVATE';
export type BoardType = 'ITINERARY' | 'FREEFORM';

export interface BoardFormValues {
  title: string;
  destination?: string;
  description?: string;
  visibility: BoardVisibility;
  boardType: BoardType;
  experienceType: ExperienceType;
  activityPreferences: string[];
  /** Admin-curated trip theme; null clears it. */
  categoryId?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  startTime?: string | null;
  endTime?: string | null;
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
  lockExperience = false,
  coverPlaceholder = boardCoverPlaceholder,
  titlePlaceholder = 'Give your plan a name',
  showCoverPreview = true,
  planLocation,
  initialMembers,
  onDraftChange,
  error,
}: {
  initialValues?: Partial<BoardFormValues>;
  submitLabel: string;
  onSubmit: (values: BoardFormValues) => void | Promise<void>;
  saving?: boolean;
  manageSettings?: boolean;
  /** Hide the plan-type picker when a staged create flow already asked. */
  lockExperience?: boolean;
  coverPlaceholder?: number;
  titlePlaceholder?: string;
  showCoverPreview?: boolean;
  planLocation?: string;
  initialMembers?: SearchUser[];
  onDraftChange?: (values: BoardFormValues, members: SearchUser[]) => void;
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
  const [startTime, setStartTime] = useState(initialValues?.startTime ?? '');
  const [endTime, setEndTime] = useState(initialValues?.endTime ?? '');
  const [visibility, setVisibility] = useState<BoardVisibility>(
    initialValues?.visibility ?? 'PUBLIC',
  );
  const boardType: BoardType = initialValues?.boardType ?? 'ITINERARY';
  const [experienceType, setExperienceType] = useState<ExperienceType>(initialValues?.experienceType ?? 'TRIP');
  const [activityPreferences, setActivityPreferences] = useState<string[]>(initialValues?.activityPreferences ?? []);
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
  const [days, setDays] = useState(String(initialValues?.dayCount ?? (canArchive ? minimumDays : 7)));
  const [currency, setCurrency] = useState(initialValues?.currency ?? 'INR');
  const [reminder, setReminder] = useState<number | null>(initialValues?.reminderDays === undefined ? canArchive ? null : 3 : initialValues.reminderDays);
  const [customReminder, setCustomReminder] = useState(reminder !== null && ![1, 3, 9].includes(reminder));
  const [members, setMembers] = useState<SearchUser[]>(initialMembers ?? []);
  const datedDays = tripDateCount(startDate, endDate);
  const dayCount = datedDays ?? Number(days);
  const invalidDays = boardType === 'ITINERARY' && (!Number.isInteger(dayCount) || dayCount > MAX_TRIP_DAYS || dayCount < 1);
  const invalidClocks = !validTripClocks(startDate, endDate, startTime, endTime);
  const { data: categories } = useQuery({
    queryKey: queryKeys.boardCategories(),
    queryFn: ({ signal }) => api.getBoardCategories(signal),
    staleTime: 5 * 60_000,
  });
  const [localError, setLocalError] = useState<string | null>(null);
  /** Cover photo waiting for the in-app crop/rotate step (Phase 2.5). */
  const [editImage, setEditImage] = useState<EditableImage | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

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

  const values = useMemo<BoardFormValues>(() => ({
      title,
      destination: planLocation ?? destination,
      description,
      visibility,
      boardType,
      experienceType,
      activityPreferences,
      categoryId,
      startDate: startDate || null,
      endDate: endDate || null,
      startTime: startTime || null,
      endTime: endTime || null,
      coverImageUrl: coverImageUrl ?? undefined,
      coverCredit,
      currency,
      reminderDays: reminder,
      ...(boardType === 'ITINERARY' && !invalidDays ? { dayCount } : {}),
      ...(!canArchive ? { memberIds: members.map((user) => user.id) } : {}),
      ...(canArchive ? { archived } : {}),
    }), [
    title,
    destination,
    description,
    visibility,
    boardType,
    experienceType,
    activityPreferences,
    categoryId,
    startDate,
    endDate,
    startTime,
    endTime,
    planLocation,
    coverImageUrl,
    coverCredit,
    currency,
    reminder,
    dayCount,
    members,
    invalidDays,
    canArchive,
    archived,
  ]);

  useEffect(() => { onDraftChange?.(values, members); }, [members, onDraftChange, values]);

  const submit = () => {
    if (invalidDays || invalidClocks || selectingCover || uploadingCover) return;
    if (!title.trim()) {
      setLocalError(UI_MESSAGES.BOARDS.TITLE_REQUIRED);
      return;
    }
    setLocalError(null);
    void onSubmit({
      ...values,
      title: values.title.trim(),
      destination: values.destination?.trim() || (canArchive ? '' : undefined),
      description: values.description?.trim() || (canArchive ? '' : undefined),
    });
  };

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
      {/* Title */}
      <View style={styles.field}>
        <FieldLabel>TITLE *</FieldLabel>
        <ThemedInput
          style={[...inputStyle, styles.titleInput]}
          placeholder={titlePlaceholder}
          placeholderTextColor={theme.textSecondary}
          value={title}
          onChangeText={setTitle}
        />
      </View>

      {/* Destination */}
      {planLocation === undefined ? <View style={styles.field}>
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
      </View> : null}

      <View style={styles.field}>
        <FieldLabel>TRIP DATES</FieldLabel>
        <View style={styles.dateRow}>
          <CalendarField label="Start date" value={startDate} onChange={(value) => {
            setStartDate(value);
            if (!value) setStartTime('');
            if (value && endDate && endDate < value) setEndDate(value);
          }} />
          <CalendarField label="End date" value={endDate} minimum={startDate} onChange={(value) => {
            setEndDate(value);
            if (!value) setEndTime('');
          }} />
        </View>
        {invalidClocks ? <ThemedText type="small" themeColor="danger" accessibilityRole="alert">{UI_MESSAGES.BOARDS.INVALID_TRIP_CLOCKS}</ThemedText> : null}
      </View>

      <View style={styles.field}>
        <ThemedText type="smallBold">Cover photo</ThemedText>
        <View style={styles.coverActions}>
          {showCoverPreview && coverImageUrl ? <Image source={coverImageUrl} placeholder={coverPlaceholder}
            contentFit="cover" style={styles.coverPreview} /> : null}
          {uploadingCover ? <ActivityIndicator color={theme.primary} /> : null}
          <PillButton compact variant="secondary" label="Choose photo" disabled={uploadingCover || selectingCover} onPress={() => void pickCover()} />
          {hasCamera ? <PillButton compact variant="ghost" label="Take photo" disabled={uploadingCover || selectingCover} onPress={() => setCameraOpen(true)} /> : null}
        </View>
        <PlaceCoverSearch onPending={setSelectingCover} onSelect={(url, credit) => { setCoverImageUrl(url); setCoverCredit(credit); }} />
      </View>

      {/* Visibility */}
      {manageSettings && <View style={styles.field}>
        <AppSelect label="Visibility" value={visibility} onChange={setVisibility}
          options={[{ value: 'PRIVATE', label: 'Private' }, { value: 'PUBLIC', label: 'Public' }]} />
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

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: moreOpen }}
        onPress={() => setMoreOpen((open) => !open)}
        style={[styles.moreToggle, { borderColor: theme.borderSubtle, backgroundColor: theme.backgroundElement }]}
      >
        <ThemedText type="smallBold">{moreOpen ? 'Hide extra options' : 'More options'}</ThemedText>
        <Ionicons name={moreOpen ? 'chevron-up' : 'chevron-down'} size={16} color={theme.textSecondary} />
      </Pressable>

      {moreOpen ? <GlassSurface style={[styles.options, { borderColor: theme.borderSubtle }]}>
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
        {!lockExperience && <View style={styles.field}>
          <AppSelect label="Experience" value={experienceType}
            options={EXPERIENCE_TYPES.map((type) => ({ value: type, label: EXPERIENCE_THEMES[type].label }))}
            onChange={(type) => { setExperienceType(type); setActivityPreferences([]); }} />
          <View style={styles.optionRow}>
            {[...new Set([...EXPERIENCE_ACTIVITIES[experienceType], ...activityPreferences])].map((activity) => (
              <Chip key={activity} label={activity} active={activityPreferences.includes(activity)} onPress={() => setActivityPreferences((current) => current.includes(activity) ? current.filter((item) => item !== activity) : current.length < 30 ? [...current, activity] : current)} />
            ))}
          </View>
        </View>}
        {startDate ? <ClockField label="Start time" value={startTime} onChange={setStartTime} /> : null}
        {endDate ? <ClockField label="End time" value={endTime} onChange={setEndTime} /> : null}
        {boardType === 'ITINERARY' && datedDays === null ? (
          <View style={styles.field}>
            <FieldLabel>NUMBER OF DAYS</FieldLabel>
            <ThemedInput accessibilityLabel="Number of days" style={inputStyle} keyboardType="number-pad" value={days} maxLength={3} onChangeText={(value) => setDays(value.replace(/\D/g, ''))} />
            {invalidDays ? <ThemedText type="small" themeColor="danger">Choose a valid number of trip days.</ThemedText> : null}
            {!invalidDays && dayCount < (initialValues?.dayCount ?? 0) && <ThemedText type="small" themeColor="textSecondary">Stops from removed days move to Unscheduled.</ThemedText>}
          </View>
        ) : null}
        {manageSettings && <AppSelect label="Currency" value={currency} onChange={setCurrency}
          options={[...new Set([currency, ...TRIP_CURRENCIES])].map((value) => ({ value, label: value }))} />}
        <View style={styles.field}>
          <AppSelect label="Reminder" value={customReminder ? 'custom' : String(reminder ?? 'none')}
            options={[{ value: 'none', label: 'None' }, { value: '1', label: '1 day before' }, { value: '3', label: '3 days before' }, { value: '9', label: '9 days before' }, { value: 'custom', label: 'Custom' }]}
            onChange={(value) => { setCustomReminder(value === 'custom'); setReminder(value === 'custom' ? reminder ?? 0 : value === 'none' ? null : Number(value)); }} />
          {customReminder ? <ThemedInput accessibilityLabel="Days before trip" style={inputStyle} keyboardType="number-pad" value={String(reminder ?? 0)} maxLength={2} onChangeText={(value) => setReminder(Math.min(90, Number(value.replace(/\D/g, ''))))} /> : null}
        </View>
        {categories && categories.length > 0 ? (
          <AppSelect label="Board category" value={categoryId ?? ''} onChange={(value) => setCategoryId(value || null)}
            options={[{ value: '', label: 'No category' }, ...categories.map((category) => ({ value: category.id, label: category.name }))]} />
        ) : null}
        {!canArchive ? <TripMemberPicker selected={members} onChange={setMembers} /> : null}
      </GlassSurface> : null}

      {shownError ? (
        <ThemedText type="small" style={{ color: theme.danger }}>
          {shownError}
        </ThemedText>
      ) : null}

      <PillButton
        label={submitLabel}
        onPress={submit}
        disabled={saving || invalidDays || invalidClocks || selectingCover || uploadingCover}
        loading={saving}
        icon={<Ionicons name="arrow-forward" size={18} color={theme.onPrimary} />}
      />
    </View>
    <ImageEditSheet
      visible={editImage != null}
      asset={editImage}
      onCancel={() => setEditImage(null)}
      onApply={(edited) => void uploadCover(edited)}
    />
    {cameraOpen ? <CoverCamera onClose={() => setCameraOpen(false)} onCapture={(asset) => {
      setCameraOpen(false);
      setEditImage(asset);
    }} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  coverActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  moreToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.three,
  },
  coverPreview: { width: 58, height: 40, borderRadius: 8 },
  options: { padding: Spacing.three, gap: Spacing.three, borderWidth: StyleSheet.hairlineWidth },
  optionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  form: { gap: Spacing.four },
  field: { gap: Spacing.one + Spacing.half },
  fieldLabel: { letterSpacing: 0.6, fontSize: 10 },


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

});
