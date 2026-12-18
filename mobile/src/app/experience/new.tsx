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
import { SafeAreaView } from 'react-native-safe-area-context';
import { EXPERIENCE_AUDIENCES, type ExperienceAudience, type ExperiencePost } from '@travel-board/shared';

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
  audience: ExperienceAudience;
  media: DraftMedia[];
  idempotencyKey: string;
};

const MAX_MEDIA = 6;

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

function normalizeDraft(raw: string | null): Draft | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<Draft>;
    if (!value || typeof value !== 'object') return null;
    const audience = EXPERIENCE_AUDIENCES.includes(value.audience as ExperienceAudience)
      ? (value.audience as ExperienceAudience)
      : 'FOLLOWERS';
    return {
      place: value.place && typeof value.place.placeId === 'string' ? value.place : null,
      caption: typeof value.caption === 'string' ? value.caption : '',
      audience,
      media: Array.isArray(value.media)
        ? value.media.map((item) => ({
            ...item,
            status: item.status === 'uploaded' && item.id ? 'uploaded' : item.status === 'uploading' ? 'failed' : item.status,
            progress: item.status === 'uploaded' ? 100 : item.progress ?? 0,
            error: item.status === 'uploading' ? 'Upload was interrupted. Tap retry.' : item.error ?? null,
          }))
        : [],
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
  const params = useLocalSearchParams<{ placeId?: string }>();
  const paramPlaceId = typeof params.placeId === 'string' ? params.placeId : undefined;
  const queryClient = useQueryClient();
  const showToast = useToastStore((state) => state.showToast);
  const me = useQuery({ queryKey: queryKeys.me(), queryFn: api.me }).data?.user;
  const draftKey = `experience-draft.v1.${viewerId}`;
  const recentKey = `experience-recent-places.v1.${viewerId}`;

  const [hydrated, setHydrated] = useState(false);
  const [placeState, setPlaceState] = useState<SelectedPlace | null>(null);
  const [caption, setCaption] = useState('');
  const [audience, setAudience] = useState<ExperienceAudience>('FOLLOWERS');
  const [media, setMedia] = useState<DraftMedia[]>([]);
  const [idempotencyKey, setIdempotencyKey] = useState(() => randomUUID());
  const [pickerOpen, setPickerOpen] = useState(false);
  const [placeQuery, setPlaceQuery] = useState('');
  const [recent, setRecent] = useState<SelectedPlace[]>([]);
  const [publishing, setPublishing] = useState(false);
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
    enabled: pickerOpen,
  });
  const search = useQuery({
    queryKey: ['catalog', 'experience-place-search', placeQuery.trim()],
    queryFn: ({ signal }) => api.getCatalogPlaces({ q: placeQuery.trim(), limit: 15 }, signal),
    enabled: pickerOpen && placeQuery.trim().length >= 2,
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
          setAudience(draft.audience);
          setMedia(draft.media);
          setIdempotencyKey(draft.idempotencyKey);
        }
        if (rawRecent) {
          const parsed = JSON.parse(rawRecent) as SelectedPlace[];
          if (Array.isArray(parsed)) setRecent(parsed.filter((item) => typeof item?.placeId === 'string'));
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

  useEffect(() => {
    if (!hydrated || publishedPost) return;
    const timer = setTimeout(() => {
      const draft: Draft = { place, caption, audience, media, idempotencyKey };
      void AsyncStorage.setItem(draftKey, JSON.stringify(draft)).catch(() => undefined);
    }, 350);
    return () => clearTimeout(timer);
  }, [hydrated, publishedPost, draftKey, place, caption, audience, media, idempotencyKey]);

  const meaningful = caption.trim().length > 0 || media.length > 0;
  const leaveScreen = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)');
  }, [router]);

  const confirmDiscard = useCallback(() => {
    if (!meaningful) {
      leaveScreen();
      return;
    }
    Alert.alert('Discard draft?', 'Your tip and photos are saved as a draft on this device.', [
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
    hapticFeedback('selection');
    setPlaceState(next);
    setPickerOpen(false);
    setPlaceQuery('');
    const updated = [next, ...recent.filter((item) => item.placeId !== next.placeId)].slice(0, 6);
    setRecent(updated);
    void AsyncStorage.setItem(recentKey, JSON.stringify(updated)).catch(() => undefined);
  };

  const uploading = media.some((item) => item.status === 'uploading' || item.status === 'pending');
  const failedCount = media.filter((item) => item.status === 'failed').length;
  const uploadedMedia = media.filter((item) => item.status === 'uploaded' && item.id);
  const canPost =
    Boolean(place) &&
    (caption.trim().length > 0 || uploadedMedia.length > 0) &&
    media.length === uploadedMedia.length &&
    !uploading &&
    failedCount === 0 &&
    !publishing;

  const previewPost: ExperiencePost | null = useMemo(() => {
    if (!place) return null;
    return {
      id: 'preview',
      authorId: viewerId,
      author: { id: viewerId, name: me?.name ?? 'You', avatarUrl: me?.avatarUrl ?? null },
      place: {
        placeId: place.placeId,
        name: place.name,
        locality: place.locality,
        imageUrl: place.imageUrl,
        category: place.category,
        attribution: null,
      },
      caption: caption.trim(),
      audience,
      status: 'PUBLISHED',
      isOwner: false,
      media: uploadedMedia.map((item, index) => ({
        id: item.id!,
        url: item.remoteUrl ?? item.localUri ?? '',
        mimeType: item.mimeType,
        position: index,
      })),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  }, [audience, caption, me?.avatarUrl, me?.name, place, uploadedMedia, viewerId]);

  const publish = async () => {
    if (!canPost || !place || publishingRef.current) return;
    publishingRef.current = true;
    setPublishing(true);
    setPublishError(null);
    try {
      const post = await api.createExperience({
        placeId: place.placeId,
        caption: caption.trim(),
        audience,
        mediaIds: uploadedMedia.map((item) => item.id!),
        idempotencyKey,
      });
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
        <ScreenHeader title="Share Experience" />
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

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top', 'left', 'right']}>
      <ScreenHeader title="Share Experience" onBack={confirmDiscard} />
      <KeyboardAvoidingView
        style={styles.keyboard}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {place ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Selected place ${place.name}, ${place.locality}. Change place`}
              onPress={() => setPickerOpen(true)}
              style={[styles.placeRow, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}
            >
              <View style={[styles.placeThumb, { backgroundColor: theme.backgroundElement }]}>
                {place.imageUrl ? (
                  <Image source={{ uri: place.imageUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
                ) : (
                  <Ionicons name="location-outline" size={22} color={theme.textSecondary} />
                )}
              </View>
              <View style={styles.placeCopy}>
                <ThemedText type="smallBold" numberOfLines={1}>{place.name}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                  {[place.locality, place.category].filter(Boolean).join(' · ')}
                </ThemedText>
              </View>
              <ThemedText type="smallBold" themeColor="textSecondary">Change</ThemedText>
            </Pressable>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Choose a place"
              onPress={() => setPickerOpen(true)}
              style={[styles.choosePlace, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}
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

          <ThemedInput
            value={caption}
            onChangeText={setCaption}
            multiline
            maxLength={1200}
            placeholder="What should someone know before they go?"
            placeholderTextColor={theme.textSecondary}
            accessibilityLabel="Experience caption"
            style={[
              styles.captionInput,
              { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle, color: theme.text },
            ]}
          />
          <ThemedText type="small" themeColor="textSecondary" style={styles.counter}>
            {caption.length} / 1200
          </ThemedText>

          <View style={styles.mediaSection}>
            <View style={styles.sectionRow}>
              <ThemedText type="smallBold">Photos</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">Optional · up to {MAX_MEDIA}</ThemedText>
            </View>
            {media.length > 0 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.mediaRow}>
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
                        <Ionicons name="close" size={15} color="#FFFFFF" />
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
                          <Ionicons name="refresh" size={14} color="#FFFFFF" />
                          <ThemedText style={styles.uploadBadgeText}>Retry</ThemedText>
                        </Pressable>
                      ) : null}
                    </View>
                  );
                })}
              </ScrollView>
            ) : null}
            {failedCount > 0 ? (
              <ThemedText type="small" themeColor="danger" accessibilityRole="alert">
                {failedCount} upload{failedCount === 1 ? '' : 's'} failed. Retry or remove the photo before posting.
              </ThemedText>
            ) : null}
            {media.length < MAX_MEDIA ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Add photos"
                onPress={() => void addPhotos()}
                style={[styles.addPhoto, { backgroundColor: theme.backgroundElement, borderColor: theme.borderSubtle }]}
              >
                <Ionicons name="image-outline" size={20} color={theme.text} />
                <ThemedText type="smallBold">Add photos</ThemedText>
              </Pressable>
            ) : null}
          </View>

          <View style={styles.audienceSection}>
            <View style={styles.sectionRow}>
              <ThemedText type="smallBold">Who can see this?</ThemedText>
            </View>
            <View style={styles.audienceRow}>
              {EXPERIENCE_AUDIENCES.map((value) => (
                <Chip
                  key={value}
                  label={value === 'PUBLIC' ? 'Public' : 'Followers'}
                  active={audience === value}
                  onPress={() => setAudience(value)}
                />
              ))}
            </View>
            <ThemedText type="small" themeColor="textSecondary">
              {audience === 'FOLLOWERS'
                ? 'Only approved followers and you can see this post.'
                : 'Public posts can appear in discovery to anyone.'}
            </ThemedText>
          </View>

          {previewPost ? (
            <View style={styles.previewSection}>
              <ThemedText type="smallBold">Preview</ThemedText>
              <View pointerEvents="none" style={styles.previewScale}>
                <ExperienceCard post={previewPost} compact />
              </View>
            </View>
          ) : null}

          {publishError ? (
            <View style={[styles.errorBox, { backgroundColor: theme.warningContainer, borderColor: theme.borderSubtle }]}>
              <ThemedText type="small" style={{ color: theme.warning }} accessibilityRole="alert">
                {publishError}
              </ThemedText>
            </View>
          ) : null}
        </ScrollView>

        <View style={[styles.footer, { backgroundColor: theme.background, borderColor: theme.borderSubtle }]}>
          <View style={styles.footerCopy}>
            <ThemedText type="small" themeColor="textSecondary">Audience</ThemedText>
            <ThemedText type="smallBold">{audience === 'PUBLIC' ? 'Public' : 'Followers'}</ThemedText>
          </View>
          <View style={styles.postButton}>
            <PillButton
              label={publishing ? 'Publishing…' : uploading ? 'Uploading…' : 'Post'}
              loading={publishing}
              disabled={!canPost}
              onPress={() => void publish()}
            />
          </View>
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
    </SafeAreaView>
  );
}

function PickerPlaceRow({ item, selected, onPress }: {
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
    paddingBottom: Spacing.five,
    gap: Spacing.three,
  },
  successContent: {
    padding: Spacing.four,
    paddingBottom: Spacing.six,
    gap: Spacing.three,
  },
  successHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  successIcon: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  successCopy: { flex: 1, gap: Spacing.one },
  placeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.two,
    borderRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    minHeight: 72,
  },
  choosePlace: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.three,
    borderRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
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
    width: 58,
    height: 58,
    borderRadius: Radius.md,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeCopy: { flex: 1, gap: 2 },
  captionInput: {
    minHeight: 132,
    borderRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: Spacing.three,
    textAlignVertical: 'top',
    fontSize: 16,
    lineHeight: 24,
  },
  counter: {
    textAlign: 'right',
    marginTop: -Spacing.two,
  },
  mediaSection: { gap: Spacing.two },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  mediaRow: { gap: Spacing.two, paddingVertical: 2 },
  mediaTile: {
    width: 104,
    height: 104,
    borderRadius: Radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  removePhoto: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.62)',
  },
  uploadBadge: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingVertical: 6,
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.66)',
  },
  retryBadge: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingVertical: 6,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 4,
    backgroundColor: 'rgba(0,0,0,0.72)',
  },
  uploadBadgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  addPhoto: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    minHeight: 48,
    borderRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderStyle: 'dashed',
  },
  audienceSection: { gap: Spacing.two },
  audienceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  previewSection: { gap: Spacing.two },
  previewScale: { alignItems: 'flex-start' },
  errorBox: {
    padding: Spacing.three,
    borderRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.three,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  footerCopy: { gap: 1 },
  postButton: { flex: 1, alignItems: 'flex-end' },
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
});
