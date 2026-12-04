import { ThemedInput } from '@/components/ui/themed-input';
import { Ionicons } from '@/components/ui/brand-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  type TextInput,
  View,
} from 'react-native';

import { FadeInScale } from '@/components/premium/motion';
import { ImageEditSheet } from '@/components/image-edit-sheet';
import { ThemedText } from '@/components/themed-text';
import { LoadingSection } from '@/components/ui/loading-section';
import { Chip, PillButton } from '@/components/ui/pill-button';
import { Radius, Shadows, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, ApiError, placePhotoUrl } from '@/lib/api';
import { track } from '@/lib/analytics';
import type { EditableImage } from '@/lib/image-edit';
import { prepareImageForUpload } from '@/lib/image-upload';
import { queryKeys } from '@/lib/query-keys';
import type {
  BoardItem,
  BoardItemType,
  ChecklistEntry,
  ItemMetadata,
} from '@/lib/board-types';
import type { CatalogPlace, PlaceResult } from '@/lib/types';
import { boardPlaceMetadata, UI_MESSAGES } from '@travel-board/shared';

/** Types that map to a Google Places result (show the search field). */
const PLACE_TYPES: BoardItemType[] = [
  'PLACE',
  'RESTAURANT',
  'HOTEL',
  'ACTIVITY',
];

const TYPE_LABELS: Record<BoardItemType, string> = {
  PLACE: 'Place',
  IMAGE: 'Image',
  NOTE: 'Note',
  LINK: 'Link',
  RESTAURANT: 'Food',
  HOTEL: 'Stay',
  ACTIVITY: 'Activity',
  RESERVATION: 'Booking',
  EXPENSE: 'Expense',
  CHECKLIST: 'Checklist',
};

const CLOCK_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Title placeholder copy per block so the field reads naturally. */
const TITLE_HINTS: Partial<Record<BoardItemType, string>> = {
  RESERVATION: 'Flight, hotel or rental — e.g. TP1234 LIS → CDG',
  EXPENSE: 'What was it for? e.g. Tram tickets',
  CHECKLIST: 'Checklist title — e.g. Before we fly',
};

const PRICE_LABELS: Record<string, string> = {
  PRICE_LEVEL_INEXPENSIVE: '$',
  PRICE_LEVEL_MODERATE: '$$',
  PRICE_LEVEL_EXPENSIVE: '$$$',
  PRICE_LEVEL_VERY_EXPENSIVE: '$$$$',
};

/** `$`-level label for a Google price enum, or null when unknown. */
function priceLabel(priceLevel: string | null | undefined): string | null {
  return priceLevel ? (PRICE_LABELS[priceLevel] ?? null) : null;
}

/** 'YYYY-MM-DD' → local Date for the native picker (no UTC day-shift). */
function parseDateInput(value: string): Date {
  const [y, m, d] = value.split('-').map(Number);
  return y && m && d ? new Date(y, m - 1, d) : new Date();
}

/** Local Date → 'YYYY-MM-DD', the format the API accepts. */
function toInputDate(value: Date): string {
  const mm = String(value.getMonth() + 1).padStart(2, '0');
  const dd = String(value.getDate()).padStart(2, '0');
  return `${value.getFullYear()}-${mm}-${dd}`;
}

/** 'HH:mm' → local Date for the native time picker. */
function parseTimeInput(value: string): Date {
  const [hours, minutes] = value.split(':').map(Number);
  const date = new Date();
  date.setHours(hours || 0, minutes || 0, 0, 0);
  return date;
}

/** Local Date → 'HH:mm', the format the itinerary timeline accepts. */
function toInputTime(value: Date): string {
  const hours = String(value.getHours()).padStart(2, '0');
  const minutes = String(value.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

export interface ItemFormPayload {
  type: BoardItemType;
  title: string;
  description?: string;
  imageUrl?: string;
  url?: string;
  placeId?: string;
  placeCategory?: string;
  lat?: number;
  lng?: number;
  date?: string;
  startTime?: string;
  metadata?: ItemMetadata;
}

/**
 * Create/edit an item — one modal for both modes (pass `item` to edit), so the
 * type picker, Places search and image upload exist in exactly one place
 * (AGENTS.md §4).
 */
export function ItemFormModal({
  visible,
  onClose,
  onSaved,
  boardId,
  sectionId,
  item,
  showDate = false,
  fixedDate,
  sectionTitle,
  tripCurrency = 'INR',
  initialType = 'PLACE',
  initialPlace,
  canvasPoint,
}: {
  visible: boolean;
  onClose: () => void;
  /** Receives the created/updated row so the caller can patch its cache. */
  onSaved: (saved: BoardItem) => void;
  boardId: string;
  sectionId: string;
  /** Present → edit mode. */
  item?: BoardItem | null;
  /** Show the per-item date field (ITINERARY boards only). */
  showDate?: boolean;
  fixedDate?: string | null;
  sectionTitle?: string;
  tripCurrency?: string;
  /** Type preselected for a create — the canvas add menu opens on Place or Note. */
  initialType?: BoardItemType;
  initialPlace?: CatalogPlace;
  /** Where the card lands on the canvas (create only, FREEFORM boards). */
  canvasPoint?: { x: number; y: number } | null;
}) {
  const theme = useTheme();
  const isEdit = !!item;

  const [type, setType] = useState<BoardItemType>('PLACE');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [url, setUrl] = useState('');
  const [date, setDate] = useState('');
  const [startTime, setStartTime] = useState('');
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showTimePicker, setShowTimePicker] = useState(false);
  // Reservation block
  const [provider, setProvider] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [fromPlace, setFromPlace] = useState('');
  const [toPlace, setToPlace] = useState('');
  // Expense block
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState(tripCurrency);
  const [category, setCategory] = useState('');
  // Checklist block
  const [checklist, setChecklist] = useState<ChecklistEntry[]>([]);
  const [checklistDraft, setChecklistDraft] = useState('');
  const checklistSeq = useRef(0);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [placeId, setPlaceId] = useState<string | null>(null);
  const [placeCategory, setPlaceCategory] = useState<string | null>(null);
  const [address, setAddress] = useState('');
  const [tags, setTags] = useState('');
  const [savedOpen, setSavedOpen] = useState(false);
  const [sourceId, setSourceId] = useState(boardId);
  const [savedFilter, setSavedFilter] = useState('');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(
    null,
  );
  const [query, setQuery] = useState('');
  const [submittedPlaceQuery, setSubmittedPlaceQuery] = useState('');
  const [selectedPlace, setSelectedPlace] = useState<PlaceResult | null>(null);
  /** A stop added without a Google Places match (features.md: manual entry). */
  const [manualPlace, setManualPlace] = useState(false);
  const [manualLat, setManualLat] = useState('');
  const [manualLng, setManualLng] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [addedCount, setAddedCount] = useState(0);
  /** Photo waiting for the in-app crop/rotate step (Phase 2.5). */
  const [editImage, setEditImage] = useState<EditableImage | null>(null);
  const titleRef = useRef<TextInput>(null);
  const myBoards = useQuery({
    queryKey: queryKeys.boards.mine(),
    queryFn: () => api.getMyBoards(),
    enabled: visible && savedOpen,
  });
  const sourceBoard = useQuery({
    queryKey: queryKeys.board(sourceId),
    queryFn: () => api.getBoard(sourceId),
    enabled: visible && savedOpen,
  });
  const savedStops = sourceBoard.data?.sections.flatMap((section) => section.items).filter((stop) => (
    PLACE_TYPES.includes(stop.type) && stop.title.toLowerCase().includes(savedFilter.trim().toLowerCase())
  )) ?? [];

  // Places search goes through React Query: identical searches are deduped and
  // reused for a day (Places calls are billed — AGENTS.md §6).
  const placesQuery = useQuery({
    queryKey: queryKeys.placeSearch(submittedPlaceQuery),
    queryFn: () => api.searchPlaces(submittedPlaceQuery),
    enabled: submittedPlaceQuery.length > 0,
    staleTime: 24 * 60 * 60 * 1000,
  });
  // One cached GET /places/details call powers the selected place's card.
  const detailsQuery = useQuery({
    queryKey: queryKeys.placeDetails(selectedPlace?.placeId ?? null),
    queryFn: () => api.getPlaceDetails(selectedPlace!.placeId),
    enabled: selectedPlace != null && !selectedPlace.catalogPlace,
    staleTime: 24 * 60 * 60 * 1000,
  });
  const details = detailsQuery.data;
  const cardPhoto = selectedPlace?.photoName ?? details?.photos[0] ?? null;
  const cardImageUrl = selectedPlace?.catalogPlace?.primaryImageUrl ?? (cardPhoto ? placePhotoUrl(cardPhoto) : null);

  const results = placesQuery.data ?? [];
  const searching = placesQuery.isFetching;
  const placesMessage =
    !searching && submittedPlaceQuery.length > 0 && results.length === 0
      ? UI_MESSAGES.BOARDS.PLACES_NO_MATCH
      : null;

  /**
   * Clear the fields for the next stop after "Save & add another". The type,
   * day and date survive because a run of stops is usually one kind of thing
   * on one day.
   */
  const resetForNextStop = () => {
    setTitle('');
    setDescription('');
    setUrl('');
    setImageUrl(null);
    setPlaceId(null);
    setPlaceCategory(null);
    setAddress('');
    setTags('');
    setSavedOpen(false);
    setCoords(null);
    setSelectedPlace(null);
    setManualPlace(false);
    setManualLat('');
    setManualLng('');
    setQuery('');
    setSubmittedPlaceQuery('');
    setError(null);
    setShowDatePicker(false);
    // Block fields reset too; type/day/date/time survive an "add another" run
    // because a day's bookings and expenses are usually entered together.
    setProvider('');
    setConfirmation('');
    setFromPlace('');
    setToPlace('');
    setAmount('');
    setCategory('');
    setChecklist([]);
    setChecklistDraft('');
    titleRef.current?.focus();
  };

  // Writes run through React Query mutations.
  const saveMutation = useMutation({
    mutationFn: (args: {
      itemId: string | null;
      sectionId: string;
      body: Parameters<typeof api.createItem>[2];
      addAnother?: boolean;
    }) =>
      args.itemId
        ? api.updateItem(boardId, args.sectionId, args.itemId, args.body)
        : api.createItem(boardId, args.sectionId, args.body),
    onSuccess: (saved, variables) => {
      onSaved(saved);
      if (variables.addAnother && !variables.itemId) {
        setAddedCount((count) => count + 1);
        resetForNextStop();
        return;
      }
      onClose();
    },
    onError: (err: Error) => {
      setError(
        err instanceof ApiError ? err.message : UI_MESSAGES.BOARDS.SAVE_ITEM_FAILED,
      );
    },
  });
  const saving = saveMutation.isPending;

  const uploadMutation = useMutation({
    mutationFn: (asset: { uri: string; name: string; type: string }) =>
      api.uploadImage(asset),
    onSuccess: ({ url }) => {
      setImageUrl(url);
    },
    onError: (err: Error) => {
      setError(
        err instanceof ApiError
          ? err.message
          : UI_MESSAGES.BOARDS.IMAGE_UPLOAD_FAILED,
      );
    },
  });

  // Reset/populate the fields each time the modal opens. Adjusting state
  // during render (instead of a synchronous setState effect) avoids the
  // cascading-render warning while keeping the reset atomic per open.
  const openKey = visible ? (item?.id ?? 'new') : null;
  const [prevOpenKey, setPrevOpenKey] = useState<string | null>(null);
  if (openKey !== prevOpenKey) {
    setPrevOpenKey(openKey);
    if (visible) {
      setError(null);
      setAddedCount(0);
      setShowDatePicker(false);
      setShowTimePicker(false);
      setSelectedPlace(null);
      setSavedOpen(false);
      setSourceId(boardId);
      setSavedFilter('');
      setQuery('');
      setSubmittedPlaceQuery('');
      setManualPlace(Boolean(item && !item.placeId && PLACE_TYPES.includes(item.type)));
      setManualLat(item?.lat == null ? '' : String(item.lat));
      setManualLng(item?.lng == null ? '' : String(item.lng));
      if (item) {
        setType(item.type);
        setTitle(item.title);
        setDescription(item.description ?? '');
        setUrl(item.url ?? '');
        setDate(item.date ? item.date.slice(0, 10) : '');
        setStartTime(item.startTime ?? '');
        setImageUrl(item.imageUrl);
        setPlaceId(item.placeId);
        setPlaceCategory(item.placeCategory ?? null);
        setAddress(item.metadata?.kind === 'PLACE_DETAILS' ? item.metadata.address ?? '' : '');
        setTags(item.metadata?.kind === 'PLACE_DETAILS' ? item.metadata.tags.join(', ') : '');
        setCoords(
          item.lat != null && item.lng != null
            ? { lat: item.lat, lng: item.lng }
            : null,
        );
        setProvider(
          item.metadata?.kind === 'RESERVATION'
            ? (item.metadata.provider ?? '')
            : '',
        );
        setConfirmation(
          item.metadata?.kind === 'RESERVATION'
            ? (item.metadata.confirmation ?? '')
            : '',
        );
        setFromPlace(
          item.metadata?.kind === 'RESERVATION'
            ? (item.metadata.from ?? '')
            : '',
        );
        setToPlace(
          item.metadata?.kind === 'RESERVATION'
            ? (item.metadata.to ?? '')
            : '',
        );
        setAmount(
          item.metadata?.kind === 'EXPENSE' && item.metadata.amount != null
            ? String(item.metadata.amount)
            : '',
        );
        setCurrency(
          item.metadata?.kind === 'EXPENSE' ? item.metadata.currency : tripCurrency,
        );
        setCategory(
          item.metadata?.kind === 'EXPENSE'
            ? (item.metadata.category ?? '')
            : '',
        );
        setChecklist(
          item.metadata?.kind === 'CHECKLIST' ? item.metadata.items : [],
        );
        setChecklistDraft('');
      } else {
        setType(initialType);
        setTitle(initialPlace?.name ?? '');
        setDescription(initialPlace?.shortDescription ?? initialPlace?.formattedAddress ?? '');
        setUrl('');
        setDate('');
        setStartTime('');
        setImageUrl(initialPlace?.primaryImageUrl ?? null);
        setPlaceId(initialPlace?.id ?? null);
        setPlaceCategory(initialPlace?.category.name ?? null);
        setAddress(initialPlace?.formattedAddress ?? '');
        setTags('');
        setCoords(initialPlace ? { lat: initialPlace.latitude, lng: initialPlace.longitude } : null);
        setManualPlace(false);
        setProvider('');
        setConfirmation('');
        setFromPlace('');
        setToPlace('');
        setAmount('');
        setCurrency(tripCurrency);
        setCategory('');
        setChecklist([]);
        setChecklistDraft('');
      }
    }
  }

  const searchPlaces = useCallback(() => {
    const q = query.trim();
    if (!q) return;
    setError(null);
    setSubmittedPlaceQuery(q);
  }, [query]);

  const pickImage = useCallback(async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.8,
      });
      if (result.canceled || !result.assets?.[0]) return;
      // The in-app editor takes over the crop (no system crop on Android).
      setEditImage({
        uri: result.assets[0].uri,
        width: result.assets[0].width,
        height: result.assets[0].height,
      });
    } catch {
      setError(UI_MESSAGES.BOARDS.IMAGE_UPLOAD_FAILED);
    }
  }, []);

  /** Uploads the photo the user settled on in the editor. */
  const uploadEditedImage = useCallback(
    async (edited: EditableImage) => {
      setEditImage(null);
      try {
        // Scale huge camera photos down before the upload.
        const prepared = await prepareImageForUpload(edited);
        uploadMutation.mutate({
          uri: prepared.uri,
          name: 'item.jpg',
          type: 'image/jpeg',
        });
      } catch {
        setError(UI_MESSAGES.BOARDS.IMAGE_UPLOAD_FAILED);
      }
    },
    [uploadMutation],
  );

  const applyPlace = useCallback((place: PlaceResult) => {
    setTitle(place.name);
    setPlaceId(place.placeId);
    setPlaceCategory(place.catalogPlace?.category.name ?? null);
    setCoords(place.location ?? null);
    setManualPlace(false);
    setAddress(place.formattedAddress ?? '');
    setTags('');
    if (place.catalogPlace) {
      setImageUrl(place.catalogPlace.primaryImageUrl);
      setDescription(place.catalogPlace.shortDescription ?? place.formattedAddress ?? '');
    } else if (place.formattedAddress) {
      setDescription(place.formattedAddress);
    }
    setSubmittedPlaceQuery('');
  }, []);
  /**
   * Block payload for the selected type. Amounts are parsed here (not on the
   * server) so a typo surfaces before the request; the API clamps regardless.
   */
  const buildMetadata = useCallback((): ItemMetadata | undefined => {
    if (PLACE_TYPES.includes(type)) return boardPlaceMetadata(address, tags);
    if (type === 'RESERVATION') {
      return {
        kind: 'RESERVATION',
        provider: provider.trim() || null,
        confirmation: confirmation.trim() || null,
        from: fromPlace.trim() || null,
        to: toPlace.trim() || null,
      };
    }
    if (type === 'EXPENSE') {
      return {
        kind: 'EXPENSE',
        amount:
          amount.trim() === ''
            ? null
            : Number(amount.trim().replace(',', '.')),
        currency: (currency.trim() || tripCurrency).toUpperCase(),
        category: category.trim() || null,
      };
    }
    if (type === 'CHECKLIST') {
      return {
        kind: 'CHECKLIST',
        items: checklist
          .map((entry, index) => ({
            id: entry.id || `c${index}`,
            text: entry.text.trim(),
            done: entry.done,
          }))
          .filter((entry) => entry.text.length > 0),
      };
    }
    return undefined;
  }, [type, provider, confirmation, fromPlace, toPlace, amount, currency, tripCurrency, category, checklist, address, tags]);

  /** Append the draft checklist row (Enter or the Add item button). */
  const addChecklistRow = useCallback(() => {
    const text = checklistDraft.trim();
    if (!text) return;
    checklistSeq.current += 1;
    setChecklist((rows) => [
      ...rows,
      { id: `new${checklistSeq.current}`, text, done: false },
    ]);
    setChecklistDraft('');
  }, [checklistDraft]);

  const save = useCallback(
    (addAnother = false) => {
      if (!title.trim()) {
        setError(UI_MESSAGES.BOARDS.ITEM_TITLE_REQUIRED);
        return;
      }
      const clock = startTime.trim();
      if (clock && !CLOCK_RE.test(clock)) {
        setError(UI_MESSAGES.BOARDS.INVALID_TIME);
        return;
      }
      let savedCoords = PLACE_TYPES.includes(type) ? coords : null;
      if (PLACE_TYPES.includes(type) && manualPlace && (manualLat.trim() || manualLng.trim())) {
        const lat = Number(manualLat);
        const lng = Number(manualLng);
        if (!manualLat.trim() || !manualLng.trim() || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
          setError(UI_MESSAGES.BOARDS.INVALID_COORDINATES);
          return;
        }
        savedCoords = { lat, lng };
      }
      if (
        type === 'EXPENSE' &&
        amount.trim() !== '' &&
        !Number.isFinite(Number(amount.trim().replace(',', '.')))
      ) {
        setError(UI_MESSAGES.BOARDS.INVALID_AMOUNT);
        return;
      }
      setError(null);
      saveMutation.mutate({
        itemId: item?.id ?? null,
        sectionId,
        addAnother,
        body: {
          type,
          title: title.trim(),
          description: description.trim() || undefined,
          url: url.trim() || undefined,
          imageUrl: imageUrl ?? undefined,
          placeId: placeId ?? undefined,
          placeCategory: placeCategory ?? undefined,
          lat: savedCoords?.lat,
          lng: savedCoords?.lng,
          date: fixedDate ?? (date.trim() || undefined),
          startTime: clock || undefined,
          // A canvas insert keeps the spot the menu was opened at.
          ...(item || !canvasPoint
            ? {}
            : { canvasX: canvasPoint.x, canvasY: canvasPoint.y }),
          metadata: buildMetadata(),
        },
      });
    },
    [
      canvasPoint,
      title,
      description,
      url,
      imageUrl,
      placeId,
      placeCategory,
      coords,
      manualPlace,
      manualLat,
      manualLng,
      date,
      fixedDate,
      startTime,
      type,
      amount,
      item,
      sectionId,
      saveMutation,
      buildMetadata,
    ],
  );

  const showPlaceSearch = PLACE_TYPES.includes(type);

  const inputStyle = {
    backgroundColor: theme.backgroundElement,
    borderColor: theme.backgroundSelected,
    color: theme.text,
  };

  return (
    <>
    <Modal visible={visible} transparent animationType="fade">
      <Pressable style={styles.overlay} onPress={onClose}>
        <FadeInScale>
        <Pressable
          style={[styles.card, { backgroundColor: theme.background }, Shadows.nav]}
          onPress={(e) => e.stopPropagation()}
        >
          <ScrollView keyboardShouldPersistTaps="handled">
            <ThemedText type="subtitle" style={styles.title}>
              {isEdit ? 'Edit item' : 'New item'}
            </ThemedText>
            {sectionTitle ? <ThemedText type="small" themeColor="textSecondary">{sectionTitle}</ThemedText> : null}

            <View style={styles.typeRow}>
              {PLACE_TYPES.concat([
                'IMAGE',
                'NOTE',
                'LINK',
                'RESERVATION',
                'EXPENSE',
                'CHECKLIST',
              ]).map((t) => (
                <Pressable
                  key={t}
                  onPress={() => {
                    setType(t);
                    setSubmittedPlaceQuery('');
                    setQuery('');
                    if (t === 'RESERVATION') track('clickAddReservation');
                    else if (t === 'EXPENSE') track('clickAddExpense');
                    else if (t === 'CHECKLIST') track('clickAddChecklist');
                  }}
                  disabled={isEdit}
                  style={[
                    styles.typePill,
                    {
                      backgroundColor:
                        type === t ? theme.text : theme.backgroundElement,
                      opacity: isEdit && type !== t ? 0.5 : 1,
                    },
                  ]}
                >
                  <ThemedText
                    type="small"
                    style={{
                      color: type === t ? theme.background : theme.text,
                    }}
                  >
                    {TYPE_LABELS[t]}
                  </ThemedText>
                </Pressable>
              ))}
            </View>



            {selectedPlace ? (
              <View style={styles.placeCardBlock}>
                {cardImageUrl ? (
                  <Image
                    source={{ uri: cardImageUrl }}
                    style={styles.placePhoto}
                    contentFit="cover"
                    transition={150}
                  />
                ) : null}
                <ThemedText type="subtitle" numberOfLines={2}>
                  {selectedPlace.name}
                </ThemedText>
                <View style={styles.cardMetaRow}>
                  <ThemedText type="smallBold" style={{ color: theme.golden }}>
                    {'★ '}
                    {details?.rating != null
                      ? details.rating.toFixed(1)
                      : selectedPlace.rating != null
                        ? selectedPlace.rating.toFixed(1)
                        : 'New'}
                  </ThemedText>
                  {(details?.userRatingCount ?? selectedPlace.userRatingCount) !=
                  null ? (
                    <ThemedText type="small" themeColor="textSecondary">
                      (
                      {details?.userRatingCount ?? selectedPlace.userRatingCount}{' '}
                      reviews)
                    </ThemedText>
                  ) : null}
                  {priceLabel(details?.priceLevel) ? (
                    <ThemedText type="smallBold" themeColor="textSecondary">
                      {priceLabel(details?.priceLevel)}
                    </ThemedText>
                  ) : null}
                  {details?.categoryLabel ? (
                    <ThemedText type="small" themeColor="textSecondary">
                      {details.categoryLabel}
                    </ThemedText>
                  ) : null}
                </View>
                <ThemedText type="small" themeColor="textSecondary">
                  {selectedPlace.formattedAddress ?? 'Address unavailable'}
                </ThemedText>
                {detailsQuery.isLoading ? (
                  <ActivityIndicator size="small" color={theme.textSecondary} />
                ) : null}
                {details?.summary ? (
                  <ThemedText type="small">{details.summary}</ThemedText>
                ) : null}
                {details?.reviews[0] ? (
                  <ThemedText type="small" themeColor="textSecondary" numberOfLines={3}>
                    {'“'}
                    {details.reviews[0].text}
                    {'”'}
                    {details.reviews[0].author
                      ? ` — ${details.reviews[0].author}`
                      : ''}
                  </ThemedText>
                ) : null}
                <View style={styles.cardActions}>
                  <Pressable
                    onPress={() => setSelectedPlace(null)}
                    style={styles.backBtn}
                  >
                    <ThemedText type="small" themeColor="textSecondary">
                      Back
                    </ThemedText>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      applyPlace(selectedPlace);
                      setSelectedPlace(null);
                    }}
                    style={[
                      styles.usePlaceBtn,
                      { backgroundColor: theme.primary },
                    ]}
                  >
                    <ThemedText
                      type="smallBold"
                      style={{ color: theme.onPrimary }}
                    >
                      Use this place
                    </ThemedText>
                  </Pressable>
                </View>
              </View>
            ) : showPlaceSearch ? (
              <View style={styles.searchBlock}>
                <View style={styles.searchRow}>
                  <ThemedInput
                    style={[styles.input, styles.searchInput, inputStyle]}
                    placeholder="Search Google Places…"
                    placeholderTextColor={theme.textSecondary}
                    value={query}
                    onChangeText={setQuery}
                    onSubmitEditing={() => void searchPlaces()}
                    returnKeyType="search"
                  />
                  <Pressable
                    onPress={() => void searchPlaces()}
                    disabled={searching}
                    style={[styles.searchBtn, { backgroundColor: theme.text }]}
                  >
                    {searching ? (
                      <ActivityIndicator color={theme.background} size="small" />
                    ) : (
                      <ThemedText
                        type="small"
                        style={{ color: theme.background }}
                      >
                        Find
                      </ThemedText>
                    )}
                  </Pressable>
                </View>
                {coords ? (
                  <ThemedText type="small" themeColor="textSecondary">
                     {coords.lat.toFixed(4)}, {coords.lng.toFixed(4)}
                  </ThemedText>
                ) : null}
                {results.map((place) => (
                  <Pressable
                    key={place.placeId}
                    onPress={() => setSelectedPlace(place)}
                    style={[
                      styles.resultRow,
                      { borderColor: theme.backgroundSelected },
                    ]}
                  >
                    <ThemedText type="smallBold" numberOfLines={1}>
                      {place.name}
                    </ThemedText>
                    {place.formattedAddress ? (
                      <ThemedText
                        type="small"
                        themeColor="textSecondary"
                        numberOfLines={1}
                      >
                        {place.formattedAddress}
                      </ThemedText>
                    ) : null}
                  </Pressable>
                ))}
                {/* A place Google doesn't know still belongs on the board:
                    add it by name, without a place id. */}
                {manualPlace ? (
                  <View
                    style={[
                      styles.manualRow,
                      { borderColor: theme.backgroundSelected },
                    ]}
                  >
                    <Ionicons
                      name="location-outline"
                      size={16}
                      color={theme.textSecondary}
                    />
                    <ThemedText
                      type="small"
                      themeColor="textSecondary"
                      style={styles.manualText}
                    >
                      {UI_MESSAGES.BOARDS.MANUAL_PLACE_ACTIVE}
                    </ThemedText>
                    <Pressable
                      onPress={() => setManualPlace(false)}
                      hitSlop={8}
                      accessibilityLabel={UI_MESSAGES.BOARDS.MANUAL_PLACE}
                    >
                      <Ionicons
                        name="close"
                        size={16}
                        color={theme.textSecondary}
                      />
                    </Pressable>
                  </View>
                ) : query.trim() ? (
                  <Pressable
                    onPress={() => {
                      setTitle(query.trim());
                      setPlaceId(null);
                      setPlaceCategory(null);
                      setCoords(null);
                      setManualLat('');
                      setManualLng('');
                      setSelectedPlace(null);
                      setSubmittedPlaceQuery('');
                      setManualPlace(true);
                    }}
                    style={styles.manualAction}
                  >
                    <Ionicons
                      name="add-circle-outline"
                      size={16}
                      color={theme.primary}
                    />
                    <ThemedText
                      type="smallBold"
                      style={[styles.manualText, { color: theme.primary }]}
                    >
                      {UI_MESSAGES.BOARDS.MANUAL_PLACE_ACTION(query.trim())}
                    </ThemedText>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
            {showPlaceSearch && !isEdit ? (
              <View style={styles.dateBlock}>
                <PillButton compact label={savedOpen ? 'Close saved stops' : 'Use a place from your boards'} variant="secondary" onPress={() => setSavedOpen(!savedOpen)} />
                {savedOpen ? (
                  <>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                      {(myBoards.data ?? []).map((source) => (
                        <View key={source.id} style={{ marginRight: Spacing.two }}>
                          <Chip label={source.title} active={source.id === sourceId} onPress={() => setSourceId(source.id)} />
                        </View>
                      ))}
                    </ScrollView>
                    <ThemedInput accessibilityLabel="Filter saved stops" style={[styles.input, inputStyle]} placeholder="Filter places in this board" value={savedFilter} onChangeText={setSavedFilter} />
                    {sourceBoard.isPending ? <LoadingSection for="boards" /> : null}
                    {sourceBoard.isError ? <PillButton compact label="Retry saved stops" variant="ghost" onPress={() => void sourceBoard.refetch()} /> : null}
                    {sourceBoard.isSuccess && !savedStops.length ? <ThemedText type="small" themeColor="textSecondary">No saved stops match.</ThemedText> : null}
                    {savedStops.slice(0, 8).map((stop) => (
                      <PillButton key={stop.id} compact label={stop.title} variant="ghost" onPress={() => {
                        setTitle(stop.title);
                        setDescription(stop.description ?? '');
                        setImageUrl(stop.imageUrl);
                        setPlaceId(stop.placeId);
                        setPlaceCategory(stop.placeCategory ?? null);
                        setCoords(stop.lat !== null && stop.lng !== null ? { lat: stop.lat, lng: stop.lng } : null);
                        setAddress(stop.metadata?.kind === 'PLACE_DETAILS' ? stop.metadata.address ?? '' : '');
                        setTags(stop.metadata?.kind === 'PLACE_DETAILS' ? stop.metadata.tags.join(', ') : '');
                        setSavedOpen(false);
                        setManualPlace(false);
                      }} />
                    ))}
                  </>
                ) : null}
              </View>
            ) : null}
            {showPlaceSearch ? (
              <View style={styles.dateBlock}>
                <ThemedInput accessibilityLabel="Address" style={[styles.input, inputStyle]} placeholder="Address (optional)" value={address} maxLength={500} onChangeText={setAddress} />
                <ThemedInput accessibilityLabel="Tags, separated by commas" style={[styles.input, inputStyle]} placeholder="Tags, separated by commas" value={tags} maxLength={240} onChangeText={setTags} />
              </View>
            ) : null}
            {showPlaceSearch && manualPlace ? (
              <View style={styles.twoCol}>
                <ThemedInput
                  accessibilityLabel="Latitude"
                  style={[styles.input, styles.col, inputStyle]}
                  placeholder="Latitude (optional)"
                  placeholderTextColor={theme.textSecondary}
                  keyboardType="numbers-and-punctuation"
                  value={manualLat}
                  onChangeText={setManualLat}
                />
                <ThemedInput
                  accessibilityLabel="Longitude"
                  style={[styles.input, styles.col, inputStyle]}
                  placeholder="Longitude (optional)"
                  placeholderTextColor={theme.textSecondary}
                  keyboardType="numbers-and-punctuation"
                  value={manualLng}
                  onChangeText={setManualLng}
                />
              </View>
            ) : null}
            <ThemedInput
              style={[styles.input, inputStyle]}
              placeholder={TITLE_HINTS[type] ?? 'Item title *'}
              placeholderTextColor={theme.textSecondary}
              value={title}
              onChangeText={setTitle}
            />
            <ThemedInput
              style={[styles.input, styles.textArea, inputStyle]}
              placeholder="Notes (optional)"
              placeholderTextColor={theme.textSecondary}
              multiline
              numberOfLines={2}
              value={description}
              onChangeText={setDescription}
            />
            {type === 'LINK' || url ? (
              <ThemedInput
                style={[styles.input, inputStyle]}
                placeholder="URL (https://…)"
                placeholderTextColor={theme.textSecondary}
                autoCapitalize="none"
                keyboardType="url"
                value={url}
                onChangeText={setUrl}
              />
            ) : null}
            {showDate && fixedDate ? (
              <ThemedText type="small" themeColor="textSecondary">Day date · {fixedDate}</ThemedText>
            ) : null}
            {showDate && !fixedDate ? (
              <View style={styles.dateBlock}>
                <Pressable
                  onPress={() => setShowDatePicker((open) => !open)}
                  style={[styles.input, styles.dateRow, inputStyle]}
                >
                  <ThemedText
                    type="small"
                    themeColor={date ? 'text' : 'textSecondary'}
                  >
                    {date ? `Date · ${date}` : 'Pick a date'}
                  </ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    {date ? 'Change' : 'Select'}
                  </ThemedText>
                </Pressable>
                {date ? (
                  <Pressable
                    onPress={() => setDate('')}
                    hitSlop={6}
                    style={styles.dateClear}
                  >
                    <ThemedText type="small" style={{ color: theme.danger }}>
                      Clear date
                    </ThemedText>
                  </Pressable>
                ) : null}
                {showDatePicker ? (
                  <DateTimePicker
                    value={date ? parseDateInput(date) : new Date()}
                    mode="date"
                    display={Platform.OS === 'ios' ? 'compact' : 'default'}
                    onChange={(event, selected) => {
                      setShowDatePicker(false);
                      if (event.type === 'dismissed' || !selected) return;
                      setDate(toInputDate(selected));
                    }}
                  />
                ) : null}
              </View>
            ) : null}

            {showDate ? (
              <View style={styles.dateBlock}>
                <Pressable
                  onPress={() => setShowTimePicker((open) => !open)}
                  style={[styles.input, styles.dateRow, inputStyle]}
                  accessibilityRole="button"
                  accessibilityLabel={startTime ? `Start time ${startTime}` : 'Choose start time'}
                >
                  <ThemedText type="small" themeColor={startTime ? 'text' : 'textSecondary'}>
                    {startTime ? `Start time · ${startTime}` : 'Add a start time (optional)'}
                  </ThemedText>
                  <Ionicons name="time-outline" size={18} color={theme.textSecondary} />
                </Pressable>
                {startTime ? (
                  <Pressable onPress={() => setStartTime('')} hitSlop={6} style={styles.dateClear}>
                    <ThemedText type="small" style={{ color: theme.danger }}>Clear time</ThemedText>
                  </Pressable>
                ) : null}
                {showTimePicker ? (
                  <DateTimePicker
                    value={startTime ? parseTimeInput(startTime) : new Date()}
                    mode="time"
                    display={Platform.OS === 'ios' ? 'compact' : 'default'}
                    onChange={(event, selected) => {
                      setShowTimePicker(false);
                      if (event.type === 'dismissed' || !selected) return;
                      setStartTime(toInputTime(selected));
                    }}
                  />
                ) : null}
              </View>
            ) : null}

            {type === 'RESERVATION' ? (
              <View style={styles.blockFields}>
                <ThemedInput
                  style={[styles.input, inputStyle]}
                  placeholder="Provider — airline, hotel, rail…"
                  placeholderTextColor={theme.textSecondary}
                  value={provider}
                  onChangeText={setProvider}
                />
                <ThemedInput
                  style={[styles.input, inputStyle]}
                  placeholder="Confirmation code"
                  placeholderTextColor={theme.textSecondary}
                  autoCapitalize="characters"
                  value={confirmation}
                  onChangeText={setConfirmation}
                />
                <View style={styles.twoCol}>
                  <ThemedInput
                    style={[styles.input, styles.col, inputStyle]}
                    placeholder="From"
                    placeholderTextColor={theme.textSecondary}
                    value={fromPlace}
                    onChangeText={setFromPlace}
                  />
                  <ThemedInput
                    style={[styles.input, styles.col, inputStyle]}
                    placeholder="To"
                    placeholderTextColor={theme.textSecondary}
                    value={toPlace}
                    onChangeText={setToPlace}
                  />
                </View>
              </View>
            ) : null}

            {type === 'EXPENSE' ? (
              <View style={styles.blockFields}>
                <View style={styles.twoCol}>
                  <ThemedInput
                    style={[styles.input, styles.col, inputStyle]}
                    placeholder="Amount"
                    placeholderTextColor={theme.textSecondary}
                    keyboardType="decimal-pad"
                    value={amount}
                    onChangeText={setAmount}
                  />
                  <ThemedInput
                    style={[styles.input, styles.currency, inputStyle]}
                    placeholder={tripCurrency}
                    placeholderTextColor={theme.textSecondary}
                    autoCapitalize="characters"
                    maxLength={3}
                    value={currency}
                    onChangeText={setCurrency}
                  />
                </View>
                <ThemedInput
                  style={[styles.input, inputStyle]}
                  placeholder="Category — food, transport, stay…"
                  placeholderTextColor={theme.textSecondary}
                  value={category}
                  onChangeText={setCategory}
                />
              </View>
            ) : null}

            {type === 'CHECKLIST' ? (
              <View style={styles.blockFields}>
                {checklist.map((entry, index) => (
                  <View key={entry.id} style={styles.checkRow}>
                    <Pressable
                      onPress={() =>
                        setChecklist((rows) =>
                          rows.map((row, i) =>
                            i === index ? { ...row, done: !row.done } : row,
                          ),
                        )
                      }
                      hitSlop={6}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: entry.done }}
                    >
                      <Ionicons
                        name={entry.done ? 'checkbox' : 'square-outline'}
                        size={20}
                        color={entry.done ? theme.primary : theme.textSecondary}
                      />
                    </Pressable>
                    <ThemedInput
                      style={[styles.input, styles.col, inputStyle]}
                      value={entry.text}
                      onChangeText={(text) =>
                        setChecklist((rows) =>
                          rows.map((row, i) =>
                            i === index ? { ...row, text } : row,
                          ),
                        )
                      }
                    />
                    <Pressable
                      onPress={() =>
                        setChecklist((rows) => rows.filter((_, i) => i !== index))
                      }
                      hitSlop={6}
                      accessibilityLabel="Remove checklist item"
                    >
                      <Ionicons name="close" size={18} color={theme.textSecondary} />
                    </Pressable>
                  </View>
                ))}
                <View style={styles.checkRow}>
                  <ThemedInput
                    style={[styles.input, styles.col, inputStyle]}
                    placeholder={UI_MESSAGES.BOARDS.CHECKLIST_ITEM_PLACEHOLDER}
                    placeholderTextColor={theme.textSecondary}
                    value={checklistDraft}
                    onChangeText={setChecklistDraft}
                    onSubmitEditing={addChecklistRow}
                    returnKeyType="done"
                    blurOnSubmit={false}
                  />
                  <Pressable
                    onPress={addChecklistRow}
                    disabled={!checklistDraft.trim()}
                    style={[
                      styles.addCheckBtn,
                      { backgroundColor: theme.backgroundElement },
                      !checklistDraft.trim() && styles.disabled,
                    ]}
                  >
                    <Ionicons name="add" size={16} color={theme.text} />
                    <ThemedText type="small" style={{ fontSize: 12 }}>
                      {UI_MESSAGES.BOARDS.ADD_CHECKLIST_ITEM}
                    </ThemedText>
                  </Pressable>
                </View>
              </View>
            ) : null}

            <Pressable onPress={() => void pickImage()} style={styles.imageRow}>
              <View
                style={[styles.imageBtn, { borderColor: theme.backgroundSelected }]}
              >
                <ThemedText type="small" themeColor="textSecondary">
                  {imageUrl ? 'Image ✓' : 'Add image'}
                </ThemedText>
              </View>
              {imageUrl ? (
                <Pressable onPress={() => setImageUrl(null)}>
                  <ThemedText type="small" style={{ color: theme.danger }}>
                    Remove
                  </ThemedText>
                </Pressable>
              ) : null}
            </Pressable>

            {error || placesMessage ? (
              <ThemedText type="small" style={{ color: theme.danger }}>
                {error ?? placesMessage}
              </ThemedText>
            ) : null}

            {addedCount > 0 ? (
              <ThemedText type="small" style={{ color: theme.tertiary }}>
                {addedCount === 1 ? '1 stop added' : `${addedCount} stops added`}
                {sectionTitle ? ` to ${sectionTitle}` : ''} · keep going or tap Done
              </ThemedText>
            ) : null}

            <View style={styles.actions}>
              <Pressable onPress={onClose} style={styles.cancelBtn}>
                <ThemedText type="small" themeColor="textSecondary">
                  Cancel
                </ThemedText>
              </Pressable>
              <Pressable
                onPress={() => void save()}
                disabled={saving}
                style={[
                  styles.primaryBtn,
                  { backgroundColor: theme.primary },
                  !saving && Shadows.fab,
                  saving && styles.disabled,
                ]}
              >
                {saving ? (
                  <ActivityIndicator color={theme.onPrimary} size="small" />
                ) : (
                  <ThemedText
                    type="smallBold"
                    style={{ color: theme.onPrimary }}
                  >
                    {isEdit ? 'Save' : addedCount > 0 ? 'Done' : 'Add'}
                  </ThemedText>
                )}
              </Pressable>
            </View>
            {!isEdit ? (
              <Pressable
                onPress={() => void save(true)}
                disabled={saving}
                style={[styles.secondaryBtn, { borderColor: theme.primary }, saving && styles.disabled]}
              >
                <Ionicons name="add" size={16} color={theme.primary} />
                <ThemedText type="smallBold" style={{ color: theme.primary }}>
                  Save &amp; add another
                </ThemedText>
              </Pressable>
            ) : null}
          </ScrollView>
        </Pressable>
        </FadeInScale>
      </Pressable>
    </Modal>
    <ImageEditSheet
      visible={editImage != null}
      asset={editImage}
      onCancel={() => setEditImage(null)}
      onApply={(edited) => void uploadEditedImage(edited)}
    />
    </>
  );
}
const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.three,
  },
  card: {
    width: '100%',
    maxWidth: 480,
    maxHeight: '85%',
    borderRadius: Radius.xl,
    padding: Spacing.four,
    gap: Spacing.two,
  },
  title: { marginBottom: Spacing.one },
  typeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.one + Spacing.half,
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.one,
    borderWidth: 1.5,
    borderRadius: Radius.full,
    paddingVertical: Spacing.two,
  },
  typePill: {
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.two + Spacing.half,
    paddingVertical: Spacing.one,
  },
  searchBlock: { gap: Spacing.one },
  searchRow: { flexDirection: 'row', gap: Spacing.two },
  searchInput: { flex: 1 },
  searchBtn: {
    borderRadius: Spacing.three,
    paddingHorizontal: Spacing.three,
    justifyContent: 'center',
    alignItems: 'center',
    minWidth: 56,
  },
  resultRow: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: Spacing.one + Spacing.half,
  },
  manualRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderWidth: 1,
    borderRadius: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  manualText: { flex: 1 },
  manualAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.two,
  },
  input: {
    borderWidth: 1,
    borderRadius: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + Spacing.half,
    fontSize: 15,
  },
  textArea: { minHeight: 60, textAlignVertical: 'top' },
  imageRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  imageBtn: {
    borderWidth: 1,
    borderRadius: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  blockFields: { gap: Spacing.two },
  twoCol: { flexDirection: 'row', gap: Spacing.two },
  col: { flex: 1 },
  currency: { width: 74 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  addCheckBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.two + Spacing.half,
    paddingVertical: Spacing.one + Spacing.half,
  },
  dateBlock: { gap: Spacing.one },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dateClear: { alignSelf: 'flex-start' },
  placeCardBlock: { gap: Spacing.one },
  placePhoto: {
    width: '100%',
    height: 150,
    borderRadius: Spacing.three,
  },
  cardMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.one + Spacing.half,
  },
  cardActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: Spacing.one,
  },
  backBtn: { paddingHorizontal: Spacing.two, paddingVertical: Spacing.one },
  usePlaceBtn: {
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: Spacing.two,
    marginTop: Spacing.one,
  },
  cancelBtn: { paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
  primaryBtn: {
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.five,
    paddingVertical: Spacing.two + Spacing.half,
    minWidth: 72,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: { opacity: 0.5 },
});
