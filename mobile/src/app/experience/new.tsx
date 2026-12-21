import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  EXPERIENCE_AUDIENCES,
  EXPERIENCE_HIGHLIGHTS,
  type ExperienceAudience,
  type ExperiencePost,
} from '@travel-board/shared';

import { Avatar } from '@/components/avatar';
import { ExperienceCard } from '@/components/experiences/experience-card';
import { ScreenHeader } from '@/components/premium/screen-header';
import { ThemedText } from '@/components/themed-text';
import { AppSheet } from '@/components/ui/app-sheet';
import { Ionicons } from '@/components/ui/brand-icons';
import { Chip, PillButton } from '@/components/ui/pill-button';
import { LoadingSection } from '@/components/ui/loading-section';
import { ThemedInput } from '@/components/ui/themed-input';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, ApiError } from '@/lib/api';
import { useAuthStore } from '@/lib/auth-store';
import { hapticFeedback } from '@/lib/haptics';
import { queryKeys } from '@/lib/query-keys';
import { useToastStore } from '@/lib/toast-store';
import { isUuid } from '@/lib/uuid';

type SelectedPlace = {
  placeId: string;
  name: string;
  locality: string;
  imageUrl: string | null;
  category: string | null;
};

type DraftMedia = {
  key: string;
  localUri: string | null;
  remoteUrl: string | null;
  fileName: string;
  mimeType: string;
  id: string | null;
  status: 'pending' | 'uploading' | 'uploaded' | 'failed';
  progress: number;
  error: string | null;
};

type Draft = {
  place: SelectedPlace | null;
  caption: string;
  highlights: string[];
  audience: ExperienceAudience;
  media: DraftMedia[];
  linkedBoardId: string | null;
  idempotencyKey: string;
};

const MAX_MEDIA = 6;
const MAX_HIGHLIGHTS = 8;

function placeFromCatalog(place: {
  id: string;
  name: string;
  city: { name: string };
  region?: { name: string };
  primaryImageUrl: string | null;
  category: { name: string };
}): SelectedPlace {
  return {
    placeId: place.id,
    name: place.name,
    locality: [place.city?.name, place.region?.name].filter(Boolean).join(', '),
    imageUrl: place.primaryImageUrl,
    category: place.category?.name ?? null,
  };
}

function cleanHighlights(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const unique: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const label = item.trim().slice(0, 40);
    if (label && !unique.includes(label)) unique.push(label);
    if (unique.length >= MAX_HIGHLIGHTS) break;
  }
  return unique;
}

function normalizeDraft(raw: string | null): Draft | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<Draft>;
    if (!value || typeof value !== 'object') return null;
    const audience = EXPERIENCE_AUDIENCES.includes(value.audience as ExperienceAudience)
      ? (value.audience as ExperienceAudience)
      : 'FOLLOWERS';
    return {
      place: value.place && isUuid(value.place.placeId) ? value.place : null,
      caption: typeof value.caption === 'string' ? value.caption : '',
      highlights: cleanHighlights(value.highlights),
      audience,
      media: Array.isArray(value.media)
        ? value.media.map((item) => ({
            ...item,
            status: item.status === 'uploaded' && item.id ? 'uploaded' : item.status === 'uploading' ? 'failed' : item.status,
            progress: item.status === 'uploaded' ? 100 : item.progress ?? 0,
            error: item.status === 'uploading' ? 'Upload was interrupted. Tap retry.' : item.error ?? null,
          }))
        : [],
      linkedBoardId: typeof value.linkedBoardId === 'string' ? value.linkedBoardId : null,
      idempotencyKey: typeof value.idempotencyKey === 'string' && value.idempotencyKey.length >= 8
        ? value.idempotencyKey
        : randomUUID(),
    };
  } catch {
    return null;
  }
}

export default function ShareExperienceScreen() {
  const viewerId = useAuthStore((state) => state.user?.id);
  if (!viewerId) return null;
  return <ShareExperience key={viewerId} viewerId={viewerId} />;
}

function ShareExperience({ viewerId }: { viewerId: string }) {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ placeId?: string }>();
  const paramPlaceId = isUuid(params.placeId) ? params.placeId : undefined;
  const queryClient = useQueryClient();
  const showToast = useToastStore((state) => state.showToast);
  const me = useQuery({ queryKey: queryKeys.me(), queryFn: api.me }).data?.user;
  const draftKey = `experience-draft.v1.${viewerId}`;
  const recentKey = `experience-recent-places.v1.${viewerId}`;

  const [hydrated, setHydrated] = useState(false);
  const [placeState, setPlaceState] = useState<SelectedPlace | null>(null);
  const [caption, setCaption] = useState('');
  const [highlights, setHighlights] = useState<string[]>([]);
  const [audience, setAudience] = useState<ExperienceAudience>('FOLLOWERS');
  const [media, setMedia] = useState<DraftMedia[]>([]);
  const [linkedBoardId, setLinkedBoardId] = useState<string | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState(() => randomUUID());
  const [pickerOpen, setPickerOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [placeQuery, setPlaceQuery] = useState('');
  const [recent, setRecent] = useState<SelectedPlace[]>([]);
  const [publishing, setPublishing] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [publishedPost, setPublishedPost] = useState<ExperiencePost | null>(null);
  const publishingRef = useRef(false);

  const initialPlace = useQuery({
    queryKey: ['catalog', 'place', paramPlaceId],
    queryFn: ({ signal }) => api.getCatalogPlace(paramPlaceId!, signal),
    enabled: Boolean(paramPlaceId),
  });
  const paramPlace = useMemo(
    () => (initialPlace.data ? placeFromCatalog(initialPlace.data) : null),
    [initialPlace.data],
  );
  const place = placeState ?? paramPlace;
  const savedPlaces = useQuery({
    queryKey: queryKeys.savedPlaces(),
    queryFn: ({ signal }) => api.getSavedPlaces(0, 24, signal),
    enabled: hydrated,
  });
  const search = useQuery({
    queryKey: ['catalog', 'experience-place-search', placeQuery.trim()],
    queryFn: ({ signal }) => api.getCatalogPlaces({ q: placeQuery.trim(), limit: 15 }, signal),
    enabled: pickerOpen && placeQuery.trim().length >= 2,
  });
  const boards = useQuery({
    queryKey: queryKeys.boards.mine(),
    queryFn: api.getMyBoards,
    enabled: hydrated,
  });

  useEffect(() => {
    let active = true;
    void Promise.all([
      AsyncStorage.getItem(draftKey),
      AsyncStorage.getItem(recentKey),
    ])
      .then(([rawDraft, rawRecent]) => {
        if (!active) return;
        const draft = normalizeDraft(rawDraft);
        if (draft) {
          setPlaceState(paramPlaceId ? null : draft.place);
          setCaption(draft.caption);
          setHighlights(draft.highlights);
          setAudience(draft.audience);
          setMedia(draft.media);
          setLinkedBoardId(draft.linkedBoardId);
          setIdempotencyKey(draft.idempotencyKey);
        }
        if (rawRecent) {
          const parsed = JSON.parse(rawRecent) as SelectedPlace[];
          if (Array.isArray(parsed)) setRecent(parsed.filter((item) => isUuid(item?.placeId)));
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setHydrated(true);
      });
    return () => {
      active = false;
    };
  }, [draftKey, paramPlaceId, recentKey]);

  const currentDraft = useCallback(
    (): Draft => ({
      place,
      caption,
      highlights,
      audience,
      media,
      linkedBoardId,
      idempotencyKey,
    }),
    [audience, caption, highlights, idempotencyKey, linkedBoardId, media, place],
  );

  useEffect(() => {
    if (!hydrated || publishedPost) return;
    const timer = setTimeout(() => {
      void AsyncStorage.setItem(draftKey, JSON.stringify(currentDraft())).catch(() => undefined);
    }, 350);
    return () => clearTimeout(timer);
  }, [currentDraft, draftKey, hydrated, publishedPost]);

  const meaningful =
    caption.trim().length > 0 ||
    highlights.length > 0 ||
    media.length > 0 ||
    Boolean(linkedBoardId);
  const leaveScreen = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)');
  }, [router]);

  const confirmDiscard = useCallback(() => {
    if (!meaningful) {
      leaveScreen();
      return;
    }
    Alert.alert('Discard draft?', 'Your field note and photos are saved as a draft on this device.', [
      { text: 'Keep editing', style: 'cancel' },
      {
        text: 'Discard',
        style: 'destructive',
        onPress: () => {
          void AsyncStorage.removeItem(draftKey).catch(() => undefined);
          leaveScreen();
        },
      },
    ]);
  }, [draftKey, leaveScreen, meaningful]);

  useEffect(() => {
    if (!hydrated || publishedPost) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      confirmDiscard();
      return true;
    });
    return () => sub.remove();
  }, [confirmDiscard, hydrated, publishedPost]);

  const saveDraftNow = useCallback(async () => {
    setSavingDraft(true);
    try {
      await AsyncStorage.setItem(draftKey, JSON.stringify(currentDraft()));
      hapticFeedback('success');
      showToast('Draft saved', 'success');
    } catch {
      showToast('Couldn’t save the draft. Try again.', 'error');
    } finally {
      setSavingDraft(false);
    }
  }, [currentDraft, draftKey, showToast]);

  const updateMedia = useCallback((key: string, patch: Partial<DraftMedia>) => {
    setMedia((current) => current.map((item) => (item.key === key ? { ...item, ...patch } : item)));
  }, []);

  const uploadItem = useCallback(
    (item: DraftMedia) => {
      if (!item.localUri) {
        updateMedia(item.key, { status: 'failed', error: 'Choose this photo again before posting.' });
        return;
      }
      updateMedia(item.key, { status: 'uploading', progress: 0, error: null });
      void api
        .uploadExperienceMedia(
          { uri: item.localUri, name: item.fileName, type: item.mimeType },
          (percent) => updateMedia(item.key, { progress: percent, status: 'uploading' }),
        )
        .then((uploaded) => {
          updateMedia(item.key, {
            id: uploaded.id,
            remoteUrl: uploaded.url,
            status: 'uploaded',
            progress: 100,
            error: null,
          });
        })
        .catch((error) => {
          updateMedia(item.key, {
            status: 'failed',
            error: error instanceof ApiError ? error.message : 'Upload failed. Tap retry.',
          });
        });
    },
    [updateMedia],
  );

  const addPhotos = async () => {
    const remaining = MAX_MEDIA - media.length;
    if (remaining <= 0) return;
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Photo access needed', 'Allow photo access to attach photos to your experience.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: remaining,
      orderedSelection: true,
      quality: 0.82,
    });
    if (result.canceled || !result.assets?.length) return;
    const nextItems: DraftMedia[] = result.assets.slice(0, remaining).map((asset, index) => {
      const mimeType = asset.mimeType ?? 'image/jpeg';
      const extension = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
      return {
        key: `${Date.now()}-${index}-${Math.random().toString(36).slice(2, 8)}`,
        localUri: asset.uri,
        remoteUrl: null,
        fileName: asset.fileName ?? `experience-${Date.now()}-${index}.${extension}`,
        mimeType,
        id: null,
        status: 'pending',
        progress: 0,
        error: null,
      };
    });
    setMedia((current) => [...current, ...nextItems]);
    for (const item of nextItems) uploadItem(item);
  };

  const selectPlace = (next: SelectedPlace) => {
    if (!isUuid(next.placeId)) return;
    hapticFeedback('selection');
    setPlaceState(next);
    setPickerOpen(false);
    setPlaceQuery('');
    const updated = [next, ...recent.filter((item) => item.placeId !== next.placeId)].slice(0, 6);
    setRecent(updated);
    void AsyncStorage.setItem(recentKey, JSON.stringify(updated)).catch(() => undefined);
  };

  const toggleHighlight = (label: string) => {
    hapticFeedback('selection');
    setHighlights((current) => {
      if (current.includes(label)) return current.filter((item) => item !== label);
      if (current.length >= MAX_HIGHLIGHTS) return current;
      return [...current, label];
    });
  };

  const uploading = media.some((item) => item.status === 'uploading' || item.status === 'pending');
  const failedCount = media.filter((item) => item.status === 'failed').length;
  const uploadedMedia = media.filter((item) => item.status === 'uploaded' && item.id);
  const canPost =
    Boolean(place && isUuid(place.placeId)) &&
    (caption.trim().length > 0 || uploadedMedia.length > 0) &&
    media.length === uploadedMedia.length &&
    !uploading &&
    failedCount === 0 &&
    !publishing;

  const linkedBoard = boards.data?.find((board) => board.id === linkedBoardId) ?? null;

  const publish = async () => {
    if (!canPost || !place || publishingRef.current) return;
    publishingRef.current = true;
    setPublishing(true);
    setPublishError(null);
    try {
      const post = await api.createExperience({
        placeId: place.placeId,
        caption: caption.trim(),
        highlights,
        audience,
        mediaIds: uploadedMedia.map((item) => item.id!),
        idempotencyKey,
      });
      if (linkedBoardId) {
        try {
          const board = await api.getBoard(linkedBoardId);
          const sectionId =
            board.sections[0]?.id ??
            (
              await api.createSection(
                board.id,
                board.boardType === 'ITINERARY' ? 'Day 1' : 'Saved',
              )
            ).id;
          await api.createItem(board.id, sectionId, {
            type: 'PLACE',
            title: place.name,
            description: [place.locality, place.category].filter(Boolean).join(' · '),
            imageUrl: place.imageUrl,
            placeId: place.placeId,
            placeCategory: place.category ?? undefined,
          });
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: queryKeys.board(linkedBoardId) }),
            queryClient.invalidateQueries({ queryKey: queryKeys.boards.mine() }),
          ]);
        } catch {
          showToast('Shared, but the place could not be added to the board.', 'error');
        }
      }
      hapticFeedback('success');
      queryClient.setQueryData(queryKeys.experiences.detail(post.id), post);
      void queryClient.invalidateQueries({ queryKey: queryKeys.experiences.all() });
      await AsyncStorage.removeItem(draftKey).catch(() => undefined);
      setPublishedPost(post);
      showToast('Experience published', 'success');
    } catch (error) {
      setPublishError(error instanceof ApiError ? error.message : 'Couldn’t publish. Your draft is safe. Try again.');
    } finally {
      publishingRef.current = false;
      setPublishing(false);
    }
  };

  if (!hydrated) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]}>
        <ScreenHeader title="Share your experience" />
        <LoadingSection for="form" />
      </SafeAreaView>
    );
  }

  if (publishedPost) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top', 'left', 'right']}>
        <ScreenHeader
          title="Published"
          onBack={() => {
            setPublishedPost(null);
            leaveScreen();
          }}
        />
        <ScrollView contentContainerStyle={styles.successContent} showsVerticalScrollIndicator={false}>
          <View style={styles.successHeading}>
            <View style={[styles.successIcon, { backgroundColor: theme.successContainer }]}>
              <Ionicons name="checkmark" size={22} color={theme.success} />
            </View>
            <View style={styles.successCopy}>
              <ThemedText type="subtitle">Your experience is live.</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                Travelers can open {place?.name ?? 'this place'} and add it to a board.
              </ThemedText>
            </View>
          </View>
          <ExperienceCard post={publishedPost} />
          <PillButton
            label="View post"
            onPress={() => router.push(`/experiences/${publishedPost.id}` as Href)}
          />
          <PillButton
            variant="secondary"
            label="Back to feed"
            onPress={() => {
              setPublishedPost(null);
              leaveScreen();
            }}
          />
        </ScrollView>
      </SafeAreaView>
    );
  }

  const placeOptions = placeQuery.trim().length >= 2
    ? (search.data?.items ?? []).map(placeFromCatalog)
    : recent;
  const savedOptions: SelectedPlace[] = (savedPlaces.data?.items ?? []).map((item) => ({
    placeId: item.placeId,
    name: item.snapshot.name,
    locality: [item.snapshot.city.name, item.snapshot.region.name].filter(Boolean).join(', '),
    imageUrl: item.snapshot.primaryImageUrl,
    category: item.snapshot.category.name,
  }));
  const chipPlaces = place
    ? [place, ...recent, ...savedOptions]
        .filter((item, index, values) => values.findIndex((entry) => entry.placeId === item.placeId) === index)
        .slice(0, 8)
    : [];
  const placeSubtitle = place ? [place.locality, place.category].filter(Boolean).join(' · ') : '';
  const editableBoards = (boards.data ?? []).filter((board) => !board.archivedAt && board.role !== 'VIEWER');

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top', 'left', 'right']}>
      <ScreenHeader
        title="Share your experience"
        align="left"
        onBack={confirmDiscard}
        actions={
          <PillButton
            compact
            variant="secondary"
            label={savingDraft ? 'Saving…' : 'Save draft'}
            loading={savingDraft}
            onPress={() => void saveDraftNow()}
          />
        }
      />
      <KeyboardAvoidingView
        style={styles.keyboard}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.section}>
            <View style={styles.sectionRow}>
              <ThemedText type="smallBold">Place</ThemedText>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Search all places"
                onPress={() => setPickerOpen(true)}
                style={styles.linkAction}
              >
                <Ionicons name="search-outline" size={14} color={theme.textSecondary} />
                <ThemedText type="smallBold" themeColor="textSecondary">Search all</ThemedText>
              </Pressable>
            </View>

            {place ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Selected place ${place.name}, ${placeSubtitle}. Change place`}
                onPress={() => setPickerOpen(true)}
                style={({ pressed }) => [
                  styles.placeCard,
                  { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle },
                  pressed && styles.pressed,
                ]}
              >
                <View style={[styles.placeThumb, { backgroundColor: theme.backgroundElement }]}>
                  {place.imageUrl ? (
                    <Image source={{ uri: place.imageUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
                  ) : (
                    <Ionicons name="location-outline" size={22} color={theme.textSecondary} />
                  )}
                </View>
                <View style={styles.placeCopy}>
                  <View style={styles.placeNameRow}>
                    <Ionicons name="location-sharp" size={15} color={theme.text} />
                    <ThemedText type="smallBold" numberOfLines={1} style={styles.flexText}>{place.name}</ThemedText>
                  </View>
                  <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                    {placeSubtitle}
                  </ThemedText>
                </View>
                <View style={[styles.selectedPill, { backgroundColor: theme.backgroundElement }]}>
                  <View style={[styles.selectedDot, { backgroundColor: theme.accent }]} />
                  <ThemedText type="small" style={styles.selectedText}>Selected</ThemedText>
                </View>
              </Pressable>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Choose a place"
                onPress={() => setPickerOpen(true)}
                style={({ pressed }) => [
                  styles.choosePlace,
                  { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle },
                  pressed && styles.pressed,
                ]}
              >
                <View style={[styles.chooseIcon, { backgroundColor: theme.backgroundElement }]}>
                  <Ionicons name="location-outline" size={22} color={theme.text} />
                </View>
                <View style={styles.placeCopy}>
                  <ThemedText type="smallBold">Choose a place</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    Pick the exact place your tip is about.
                  </ThemedText>
                </View>
                <Ionicons name="chevron-forward" size={18} color={theme.textSecondary} />
              </Pressable>
            )}

            {chipPlaces.length > 1 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.placeChips}>
                {chipPlaces.map((item) => (
                  <Chip
                    key={item.placeId}
                    label={item.name}
                    active={place?.placeId === item.placeId}
                    onPress={() => selectPlace(item)}
                  />
                ))}
              </ScrollView>
            ) : null}
          </View>

          <View style={[styles.composer, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
            <View style={styles.authorRow}>
              <Avatar name={me?.name} uri={me?.avatarUrl} size={36} />
              <View style={styles.authorCopy}>
                <ThemedText type="smallBold" numberOfLines={1}>{me?.name ?? 'You'}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">Field note</ThemedText>
              </View>
              <ThemedText type="small" themeColor="textSecondary" style={styles.counter}>
                {caption.length} / 1200
              </ThemedText>
            </View>
            <ThemedInput
              value={caption}
              onChangeText={setCaption}
              multiline
              maxLength={1200}
              placeholder="What should someone know before they go?"
              placeholderTextColor={theme.textSecondary}
              accessibilityLabel="Experience field note"
              style={[
                styles.captionInput,
                { backgroundColor: theme.backgroundElement, borderColor: theme.borderSubtle, color: theme.text },
              ]}
            />
            <View style={styles.highlightBlock}>
              <ThemedText type="smallBold" themeColor="textSecondary">Quick highlights</ThemedText>
              <View style={styles.highlightChips}>
                {EXPERIENCE_HIGHLIGHTS.map((label) => (
                  <Chip
                    key={label}
                    label={label}
                    active={highlights.includes(label)}
                    onPress={() => toggleHighlight(label)}
                  />
                ))}
              </View>
            </View>
          </View>

          <View style={styles.section}>
            <View style={styles.sectionRow}>
              <ThemedText type="smallBold">Photos</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {media.length} / {MAX_MEDIA} · Optional
              </ThemedText>
            </View>
            <View style={styles.mediaGrid}>
              {media.map((item) => {
                const uri = item.localUri ?? item.remoteUrl;
                return (
                  <View key={item.key} style={[styles.mediaTile, { backgroundColor: theme.backgroundElement, borderColor: theme.borderSubtle }]}>
                    {uri ? <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Remove photo"
                      hitSlop={8}
                      onPress={() => setMedia((current) => current.filter((entry) => entry.key !== item.key))}
                      style={styles.removePhoto}
                    >
                      <Ionicons name="close" size={14} color="#FFFFFF" />
                    </Pressable>
                    {item.status === 'uploading' ? (
                      <View style={styles.uploadBadge}>
                        <ThemedText style={styles.uploadBadgeText}>{item.progress}%</ThemedText>
                      </View>
                    ) : null}
                    {item.status === 'failed' ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Retry photo upload"
                        onPress={() => uploadItem(item)}
                        style={styles.retryBadge}
                      >
                        <Ionicons name="refresh" size={13} color="#FFFFFF" />
                        <ThemedText style={styles.uploadBadgeText}>Retry</ThemedText>
                      </Pressable>
                    ) : null}
                  </View>
                );
              })}
              {media.length < MAX_MEDIA ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Add photos"
                  onPress={() => void addPhotos()}
                  style={({ pressed }) => [
                    styles.mediaTile,
                    styles.addPhoto,
                    { backgroundColor: theme.backgroundElement, borderColor: theme.borderSubtle },
                    pressed && styles.pressed,
                  ]}
                >
                  <Ionicons name="camera-outline" size={20} color={theme.text} />
                  <ThemedText type="small" themeColor="textSecondary" style={styles.addPhotoLabel}>
                    Add photo
                  </ThemedText>
                </Pressable>
              ) : null}
            </View>
            {failedCount > 0 ? (
              <ThemedText type="small" themeColor="danger" accessibilityRole="alert">
                {failedCount} upload{failedCount === 1 ? '' : 's'} failed. Retry or remove the photo before posting.
              </ThemedText>
            ) : null}
          </View>

          <View style={[styles.audienceCard, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
            <ThemedText type="smallBold">Who can see this?</ThemedText>
            <View style={styles.audienceOptions}>
              {EXPERIENCE_AUDIENCES.map((value) => {
                const active = audience === value;
                const publicOption = value === 'PUBLIC';
                return (
                  <Pressable
                    key={value}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: active }}
                    onPress={() => {
                      if (!active) hapticFeedback('selection');
                      setAudience(value);
                    }}
                    style={({ pressed }) => [
                      styles.audienceOption,
                      {
                        backgroundColor: theme.background,
                        borderColor: active ? theme.text : theme.borderSubtle,
                        borderWidth: active ? 1.5 : 1,
                      },
                      pressed && styles.pressed,
                    ]}
                  >
                    <View style={[styles.audienceIcon, { backgroundColor: theme.backgroundElement }]}>
                      <Ionicons
                        name={publicOption ? 'globe-outline' : 'people-outline'}
                        size={17}
                        color={theme.text}
                      />
                    </View>
                    <ThemedText type="smallBold" numberOfLines={1}>
                      {publicOption ? 'Public' : 'Followers'}
                    </ThemedText>
                    <ThemedText type="small" themeColor="textSecondary" numberOfLines={1} style={styles.audienceSub}>
                      {publicOption ? 'Everyone on Outscout' : 'Approved followers'}
                    </ThemedText>
                    <View
                      style={[
                        styles.radio,
                        {
                          borderColor: active ? theme.accent : theme.borderSubtle,
                          backgroundColor: active ? theme.accent : 'transparent',
                        },
                      ]}
                    >
                      {active ? <View style={styles.radioDot} /> : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>
            <ThemedText type="small" themeColor="textSecondary" style={styles.audienceHint}>
              {audience === 'FOLLOWERS'
                ? 'Only approved followers and you can see this experience.'
                : 'Anyone on Outscout can discover this experience.'}
            </ThemedText>
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Link this place to a board"
            onPress={() => setLinkOpen(true)}
            style={({ pressed }) => [
              styles.linkCard,
              { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle },
              pressed && styles.pressed,
            ]}
          >
            <View style={[styles.linkIcon, { backgroundColor: theme.backgroundElement }]}>
              <Ionicons name="link-outline" size={17} color={theme.text} />
            </View>
            <View style={styles.linkCopy}>
              <ThemedText type="smallBold">Link to board</ThemedText>
              <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                {linkedBoard ? linkedBoard.title : 'Optional · add this place to a plan'}
              </ThemedText>
            </View>
            <Ionicons name="chevron-forward" size={17} color={theme.textSecondary} />
          </Pressable>

          {publishError ? (
            <View style={[styles.errorBox, { backgroundColor: theme.warningContainer, borderColor: theme.borderSubtle }]}>
              <ThemedText type="small" style={{ color: theme.warning }} accessibilityRole="alert">
                {publishError}
              </ThemedText>
            </View>
          ) : null}
        </ScrollView>

        <View
          style={[
            styles.footer,
            {
              backgroundColor: theme.background,
              borderColor: theme.borderSubtle,
              paddingBottom: Math.max(insets.bottom, Spacing.three) + Spacing.two,
            },
          ]}
        >
          <View style={styles.footerCopy}>
            <Ionicons
              name={audience === 'PUBLIC' ? 'globe-outline' : 'people-outline'}
              size={18}
              color={theme.textSecondary}
            />
            <View>
              <ThemedText type="small" themeColor="textSecondary" style={styles.footerLabel}>Audience</ThemedText>
              <ThemedText type="smallBold">{audience === 'PUBLIC' ? 'Public' : 'Followers'}</ThemedText>
            </View>
          </View>
          <PillButton
            label={publishing ? 'Sharing…' : uploading ? 'Uploading…' : 'Share tip'}
            loading={publishing}
            disabled={!canPost}
            backgroundColor={theme.accent}
            textColor="#FFFFFF"
            leadingIcon={<Ionicons name="paper-plane" size={16} color="#FFFFFF" />}
            onPress={() => void publish()}
          />
        </View>
      </KeyboardAvoidingView>

      <AppSheet visible={pickerOpen} title="Choose a place" onClose={() => setPickerOpen(false)} expanded>
        <ThemedInput
          value={placeQuery}
          onChangeText={setPlaceQuery}
          placeholder="Search places"
          placeholderTextColor={theme.textSecondary}
          autoFocus
          accessibilityLabel="Search places"
          style={[styles.pickerSearch, { backgroundColor: theme.backgroundElement, borderColor: theme.borderSubtle, color: theme.text }]}
        />
        {placeQuery.trim().length >= 2 ? (
          search.isPending ? (
            <LoadingSection for="places" />
          ) : search.isError ? (
            <View style={styles.pickerState}>
              <ThemedText type="small" themeColor="danger">Couldn’t search places.</ThemedText>
              <PillButton compact variant="ghost" label="Retry" onPress={() => void search.refetch()} />
            </View>
          ) : placeOptions.length === 0 ? (
            <ThemedText type="small" themeColor="textSecondary">
              No catalog places match “{placeQuery.trim()}”. Try a different name.
            </ThemedText>
          ) : (
            placeOptions.map((item) => (
              <PickerPlaceRow key={item.placeId} item={item} selected={place?.placeId === item.placeId} onPress={() => selectPlace(item)} />
            ))
          )
        ) : (
          <>
            {recent.length > 0 ? (
              <>
                <ThemedText type="smallBold">Recent</ThemedText>
                {recent.map((item) => (
                  <PickerPlaceRow key={`recent-${item.placeId}`} item={item} selected={place?.placeId === item.placeId} onPress={() => selectPlace(item)} />
                ))}
              </>
            ) : null}
            <ThemedText type="smallBold">Saved places</ThemedText>
            {savedPlaces.isPending ? (
              <LoadingSection for="places" compact />
            ) : savedPlaces.isError ? (
              <View style={styles.pickerState}>
                <ThemedText type="small" themeColor="danger">Couldn’t load saved places.</ThemedText>
                <PillButton compact variant="ghost" label="Retry" onPress={() => void savedPlaces.refetch()} />
              </View>
            ) : savedOptions.length === 0 ? (
              <ThemedText type="small" themeColor="textSecondary">
                No saved places yet. Search by name to find a place.
              </ThemedText>
            ) : (
              savedOptions.map((item) => (
                <PickerPlaceRow key={`saved-${item.placeId}`} item={item} selected={place?.placeId === item.placeId} onPress={() => selectPlace(item)} />
              ))
            )}
            {recent.length === 0 ? (
              <ThemedText type="small" themeColor="textSecondary">
                Search above to choose any catalog place.
              </ThemedText>
            ) : null}
          </>
        )}
      </AppSheet>

      <AppSheet visible={linkOpen} title="Link to board" onClose={() => setLinkOpen(false)} expanded>
        <ThemedText type="small" themeColor="textSecondary">
          Add this place to one of your plans when you share.
        </ThemedText>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: linkedBoardId === null }}
          onPress={() => {
            setLinkedBoardId(null);
            setLinkOpen(false);
          }}
          style={({ pressed }) => [
            styles.boardOption,
            { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle },
            pressed && styles.pressed,
          ]}
        >
          <View style={[styles.linkIcon, { backgroundColor: theme.backgroundElement }]}>
            <Ionicons name="close-outline" size={17} color={theme.text} />
          </View>
          <ThemedText type="smallBold" style={styles.flexText}>Don’t link a board</ThemedText>
          {linkedBoardId === null ? <Ionicons name="checkmark" size={18} color={theme.text} /> : null}
        </Pressable>
        {boards.isPending ? (
          <LoadingSection for="boards" compact />
        ) : boards.isError ? (
          <View style={styles.pickerState}>
            <ThemedText type="small" themeColor="danger">Couldn’t load your boards.</ThemedText>
            <PillButton compact variant="ghost" label="Retry" onPress={() => void boards.refetch()} />
          </View>
        ) : editableBoards.length === 0 ? (
          <ThemedText type="small" themeColor="textSecondary">
            No editable boards yet. Create a plan first, then link this place.
          </ThemedText>
        ) : (
          editableBoards.map((board) => (
            <Pressable
              key={board.id}
              accessibilityRole="button"
              accessibilityState={{ selected: linkedBoardId === board.id }}
              onPress={() => {
                setLinkedBoardId(board.id);
                setLinkOpen(false);
              }}
              style={({ pressed }) => [
                styles.boardOption,
                { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle },
                pressed && styles.pressed,
              ]}
            >
              <View style={[styles.linkIcon, { backgroundColor: theme.backgroundElement }]}>
                <Ionicons name="grid-outline" size={17} color={theme.text} />
              </View>
              <View style={styles.linkCopy}>
                <ThemedText type="smallBold" numberOfLines={1}>{board.title}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                  {board.destination ?? (board.visibility === 'PRIVATE' ? 'Private' : 'Public')}
                </ThemedText>
              </View>
              {linkedBoardId === board.id ? <Ionicons name="checkmark" size={18} color={theme.text} /> : null}
            </Pressable>
          ))
        )}
      </AppSheet>
    </SafeAreaView>
  );
}

function PickerPlaceRow({
  item,
  selected,
  onPress,
}: {
  item: SelectedPlace;
  selected: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${item.name}, ${item.locality}${item.category ? `, ${item.category}` : ''}`}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[
        styles.pickerRow,
        { backgroundColor: selected ? theme.backgroundSelected : theme.surfaceCard, borderColor: theme.borderSubtle },
      ]}
    >
      <View style={[styles.pickerThumb, { backgroundColor: theme.backgroundElement }]}>
        {item.imageUrl ? (
          <Image source={{ uri: item.imageUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
        ) : (
          <Ionicons name="location-outline" size={18} color={theme.textSecondary} />
        )}
      </View>
      <View style={styles.placeCopy}>
        <ThemedText type="smallBold" numberOfLines={1}>{item.name}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
          {[item.locality, item.category].filter(Boolean).join(' · ')}
        </ThemedText>
      </View>
      {selected ? <Ionicons name="checkmark" size={18} color={theme.text} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  keyboard: { flex: 1 },
  content: {
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.one,
    paddingBottom: Spacing.five,
    gap: Spacing.three,
  },
  section: { gap: Spacing.two },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
    minHeight: 24,
  },
  linkAction: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 32 },
  placeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two + 2,
    padding: Spacing.two,
    borderRadius: Radius.lg,
    borderWidth: 1,
    minHeight: 74,
  },
  choosePlace: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.three,
    borderRadius: Radius.lg,
    borderWidth: 1,
    minHeight: 76,
  },
  chooseIcon: {
    width: 44,
    height: 44,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeThumb: {
    width: 52,
    height: 52,
    borderRadius: Radius.md,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeCopy: { flex: 1, gap: 2, minWidth: 0 },
  placeNameRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  flexText: { flex: 1 },
  selectedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.two,
    paddingVertical: 4,
  },
  selectedDot: { width: 6, height: 6, borderRadius: 3 },
  selectedText: { fontSize: 11, lineHeight: 15, fontWeight: '600' },
  placeChips: { gap: Spacing.one + 2, paddingVertical: 2, paddingRight: Spacing.three },

  composer: {
    borderRadius: Radius.xl,
    borderWidth: 1,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  authorCopy: { flex: 1, gap: 1 },
  counter: { fontSize: 11, lineHeight: 15 },
  captionInput: {
    minHeight: 118,
    borderRadius: Radius.md + 2,
    borderWidth: 1,
    padding: Spacing.three,
    textAlignVertical: 'top',
    fontSize: 15,
    lineHeight: 22,
  },
  highlightBlock: { gap: Spacing.one + 2 },
  highlightChips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.one + 2 },

  mediaGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  mediaTile: {
    width: '31.5%',
    aspectRatio: 1,
    borderRadius: Radius.md,
    borderWidth: 1,
    overflow: 'hidden',
  },
  addPhoto: {
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  addPhotoLabel: { fontSize: 11, lineHeight: 15 },
  removePhoto: {
    position: 'absolute',
    top: 5,
    right: 5,
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  uploadBadge: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingVertical: 5,
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.66)',
  },
  retryBadge: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingVertical: 5,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 4,
    backgroundColor: 'rgba(0,0,0,0.72)',
  },
  uploadBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '700' },

  audienceCard: {
    borderRadius: Radius.xl,
    borderWidth: 1,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  audienceOptions: { flexDirection: 'row', gap: Spacing.two },
  audienceOption: {
    flex: 1,
    minHeight: 96,
    borderRadius: Radius.lg,
    padding: Spacing.two + 2,
    gap: 3,
    position: 'relative',
  },
  audienceIcon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  audienceSub: { fontSize: 11, lineHeight: 14 },
  radio: {
    position: 'absolute',
    top: Spacing.two + 2,
    right: Spacing.two + 2,
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#FFFFFF' },
  audienceHint: { fontSize: 11, lineHeight: 16 },

  linkCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderRadius: Radius.xl,
    borderWidth: 1,
    padding: Spacing.three,
    minHeight: 64,
  },
  linkIcon: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  linkCopy: { flex: 1, gap: 1, minWidth: 0 },

  errorBox: {
    padding: Spacing.three,
    borderRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.three,
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.two,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  footerCopy: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  footerLabel: { fontSize: 10, lineHeight: 14 },
  pressed: { opacity: 0.82 },

  successContent: {
    padding: Spacing.four,
    paddingBottom: Spacing.six,
    gap: Spacing.three,
  },
  successHeading: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  successIcon: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  successCopy: { flex: 1, gap: Spacing.one },

  pickerSearch: {
    height: 48,
    borderRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: Spacing.three,
    fontSize: 15,
  },
  pickerState: { alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.three },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.two,
    borderRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    minHeight: 64,
  },
  pickerThumb: {
    width: 48,
    height: 48,
    borderRadius: Radius.md,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  boardOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    padding: Spacing.two,
    borderRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    minHeight: 60,
  },
});
