import { Ionicons } from '@/components/ui/brand-icons';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { EXPERIENCE_AUDIENCES, type ExperienceAudience, type ExperiencePost } from '@travel-board/shared';

import { Avatar } from '@/components/avatar';
import { ThemedText } from '@/components/themed-text';
import { AppSheet } from '@/components/ui/app-sheet';
import { Chip, PillButton } from '@/components/ui/pill-button';
import { ThemedInput } from '@/components/ui/themed-input';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, ApiError } from '@/lib/api';
import { hapticFeedback } from '@/lib/haptics';
import { queryKeys } from '@/lib/query-keys';
import { useAuthorizedImageSource } from '@/lib/use-media-source';
import { useToastStore } from '@/lib/toast-store';

function relativeTime(value: string) {
  const seconds = Math.max(1, Math.floor((Date.now() - new Date(value).getTime()) / 1000));
  if (seconds < 60) return 'Just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function PostPhoto({ uri, height, onPress, count }: {
  uri: string;
  height: number;
  onPress?: () => void;
  count?: number;
}) {
  const theme = useTheme();
  const source = useAuthorizedImageSource(uri);
  const content = (
    <View style={[styles.photoFrame, { height, backgroundColor: theme.backgroundElement }]}>
      {source ? (
        <Image source={source} style={StyleSheet.absoluteFill} contentFit="cover" transition={160} />
      ) : (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.backgroundElement }]} />
      )}
      {count && count > 1 ? (
        <View style={styles.photoCount}>
          <Ionicons name="images-outline" size={13} color="#FFFFFF" />
          <ThemedText style={styles.photoCountText}>{count}</ThemedText>
        </View>
      ) : null}
    </View>
  );
  if (!onPress) return content;
  return (
    <Pressable accessibilityRole="imagebutton" accessibilityLabel="Open photos" onPress={onPress}>
      {content}
    </Pressable>
  );
}

export function ExperienceCard({
  post,
  compact = false,
  onDeleted,
}: {
  post: ExperiencePost;
  compact?: boolean;
  onDeleted?: (id: string) => void;
}) {
  const theme = useTheme();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const queryClient = useQueryClient();
  const showToast = useToastStore((state) => state.showToast);
  const [galleryIndex, setGalleryIndex] = useState<number | null>(null);
  const [editing, setEditing] = useState(false);
  const [caption, setCaption] = useState(post.caption);
  const [audience, setAudience] = useState<ExperienceAudience>(post.audience);
  const [editError, setEditError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const update = useMutation({
    mutationFn: () => api.updateExperience(post.id, { caption, audience }),
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.experiences.detail(post.id), updated);
      void queryClient.invalidateQueries({ queryKey: queryKeys.experiences.all() });
      setEditing(false);
      setEditError(null);
      showToast('Experience updated', 'success');
    },
    onError: (error) => {
      setEditError(error instanceof ApiError ? error.message : 'Couldn’t save the changes. Try again.');
    },
  });

  const remove = useMutation({
    mutationFn: () => api.deleteExperience(post.id),
    onSuccess: () => {
      setDeleting(false);
      setEditing(false);
      queryClient.removeQueries({ queryKey: queryKeys.experiences.detail(post.id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.experiences.all() });
      showToast('Experience deleted', 'info');
      onDeleted?.(post.id);
    },
    onError: (error) => {
      setDeleting(false);
      showToast(error instanceof ApiError ? error.message : 'Couldn’t delete the experience. Try again.', 'error');
    },
  });

  const openGallery = (index: number) => {
    hapticFeedback('selection');
    setGalleryIndex(index);
  };

  const openEditor = () => {
    setCaption(post.caption);
    setAudience(post.audience);
    setEditError(null);
    setEditing(true);
  };

  const confirmDelete = () => {
    Alert.alert('Delete experience?', 'This removes the post for everyone. This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          setDeleting(true);
          remove.mutate();
        },
      },
    ]);
  };

  const imageHeight = compact ? Math.min(190, width * 0.44) : Math.min(430, width * 0.78);
  const firstPhoto = post.media[0];
  const activeMedia = galleryIndex != null ? post.media[galleryIndex] : null;
  const activeSource = useAuthorizedImageSource(activeMedia?.url);

  const placeLabel = (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`Open place ${post.place.name}, ${post.place.locality}`}
      onPress={(event) => {
        event.stopPropagation?.();
        router.push({ pathname: '/catalog', params: { place: post.place.placeId } });
      }}
      style={({ pressed }) => [
        styles.placeLabel,
        { backgroundColor: theme.backgroundElement, borderColor: theme.borderSubtle },
        pressed && { opacity: 0.72 },
      ]}
    >
      <Ionicons name="location-sharp" size={16} color={theme.text} />
      <View style={styles.placeCopy}>
        <ThemedText type="smallBold" numberOfLines={1}>{post.place.name}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
          {[post.place.locality, post.place.category].filter(Boolean).join(' · ')}
        </ThemedText>
      </View>
      <Ionicons name="chevron-forward" size={17} color={theme.textSecondary} />
    </Pressable>
  );

  return (
    <View
      style={[
        styles.card,
        compact && styles.compactCard,
        { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle },
      ]}
    >
      {firstPhoto && !compact ? (
        <PostPhoto
          uri={firstPhoto.url}
          height={imageHeight}
          count={post.media.length}
          onPress={() => openGallery(0)}
        />
      ) : null}

      <View style={styles.body}>
        <View style={styles.authorRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Open ${post.author.name}'s profile`}
            onPress={() => router.push({ pathname: '/user/[id]', params: { id: post.author.id } })}
            style={styles.authorIdentity}
          >
            <Avatar name={post.author.name} uri={post.author.avatarUrl} size={34} />
            <View style={styles.authorCopy}>
              <ThemedText type="smallBold" numberOfLines={1}>{post.author.name}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                {relativeTime(post.createdAt)} · {post.audience === 'PUBLIC' ? 'Public' : 'Followers'}
              </ThemedText>
            </View>
          </Pressable>
          {post.isOwner ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Edit or delete experience"
              hitSlop={10}
              onPress={openEditor}
              style={styles.overflow}
            >
              <Ionicons name="ellipsis-horizontal" size={20} color={theme.textSecondary} />
            </Pressable>
          ) : null}
        </View>

        {compact && firstPhoto ? (
          <PostPhoto
            uri={firstPhoto.url}
            height={Math.min(150, imageHeight)}
            count={post.media.length}
            onPress={() => openGallery(0)}
          />
        ) : null}

        {post.caption ? (
          <View
            style={[
              styles.captionWrap,
              !firstPhoto && { backgroundColor: theme.backgroundElement, borderColor: theme.borderSubtle },
              !firstPhoto && compact && styles.tipCompact,
            ]}
          >
            {!firstPhoto && !compact ? (
              <View style={styles.tipKicker}>
                <Ionicons name="bulb-outline" size={15} color={theme.textSecondary} />
                <ThemedText type="small" themeColor="textSecondary" style={styles.tipKickerText}>
                  Traveler tip
                </ThemedText>
              </View>
            ) : null}
            <ThemedText
              type={compact ? 'small' : 'default'}
              numberOfLines={compact ? 3 : undefined}
              style={!firstPhoto ? styles.tipText : undefined}
            >
              {post.caption}
            </ThemedText>
          </View>
        ) : null}

        {post.highlights?.length ? (
          <View style={styles.highlights}>
            {post.highlights.map((label) => (
              <View
                key={label}
                style={[styles.highlight, { backgroundColor: theme.backgroundElement }]}
              >
                <Ionicons name="sparkles-outline" size={12} color={theme.textSecondary} />
                <ThemedText type="small" themeColor="textSecondary" style={styles.highlightText}>
                  {label}
                </ThemedText>
              </View>
            ))}
          </View>
        ) : null}

        {placeLabel}

        {compact && post.media.length > 1 ? (
          <View style={styles.dots} accessibilityLabel={`${post.media.length} photos`}>
            {post.media.map((item, index) => (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityLabel={`Open photo ${index + 1}`}
                onPress={() => openGallery(index)}
                style={[styles.dot, { backgroundColor: theme.borderSubtle }]}
              />
            ))}
          </View>
        ) : null}
      </View>

      <Modal
        visible={galleryIndex != null}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setGalleryIndex(null)}
      >
        <View style={styles.gallery}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close photos"
            onPress={() => setGalleryIndex(null)}
            style={styles.galleryClose}
          >
            <Ionicons name="close" size={26} color="#FFFFFF" />
          </Pressable>
          {activeSource ? (
            <Image source={activeSource} style={styles.galleryImage} contentFit="contain" transition={120} />
          ) : null}
          {post.media.length > 1 && galleryIndex != null ? (
            <View style={styles.galleryNav}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Previous photo"
                disabled={galleryIndex === 0}
                onPress={() => setGalleryIndex(Math.max(0, galleryIndex - 1))}
                style={[styles.galleryArrow, galleryIndex === 0 && styles.galleryArrowDisabled]}
              >
                <Ionicons name="chevron-back" size={22} color="#FFFFFF" />
              </Pressable>
              <ThemedText style={styles.galleryIndex}>{galleryIndex + 1} / {post.media.length}</ThemedText>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Next photo"
                disabled={galleryIndex === post.media.length - 1}
                onPress={() => setGalleryIndex(Math.min(post.media.length - 1, galleryIndex + 1))}
                style={[styles.galleryArrow, galleryIndex === post.media.length - 1 && styles.galleryArrowDisabled]}
              >
                <Ionicons name="chevron-forward" size={22} color="#FFFFFF" />
              </Pressable>
            </View>
          ) : null}
        </View>
      </Modal>

      {editing ? (
        <AppSheet visible={editing} title="Edit experience" onClose={() => setEditing(false)} expanded>
          <View style={[styles.sheetPlace, { backgroundColor: theme.backgroundElement, borderColor: theme.borderSubtle }]}>
            <Ionicons name="location-sharp" size={16} color={theme.text} />
            <View style={styles.placeCopy}>
              <ThemedText type="smallBold" numberOfLines={1}>{post.place.name}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>{post.place.locality}</ThemedText>
            </View>
          </View>
          <ThemedInput
            value={caption}
            onChangeText={setCaption}
            multiline
            maxLength={1200}
            placeholder="What should someone know before they go?"
            placeholderTextColor={theme.textSecondary}
            style={[styles.editInput, { backgroundColor: theme.backgroundElement, borderColor: theme.borderSubtle, color: theme.text }]}
          />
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
          {editError ? <ThemedText type="small" themeColor="danger" accessibilityRole="alert">{editError}</ThemedText> : null}
          <PillButton
            label="Save changes"
            loading={update.isPending}
            disabled={update.isPending || deleting || (!caption.trim() && post.media.length === 0)}
            onPress={() => update.mutate()}
          />
          <PillButton
            label={deleting ? 'Deleting…' : 'Delete experience'}
            variant="ghost"
            loading={deleting}
            disabled={update.isPending || deleting}
            textColor={theme.danger}
            onPress={confirmDelete}
          />
        </AppSheet>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  compactCard: {
    width: 272,
  },
  photoFrame: {
    width: '100%',
    overflow: 'hidden',
  },
  photoCount: {
    position: 'absolute',
    top: 10,
    right: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  photoCountText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  body: {
    padding: Spacing.three,
    gap: Spacing.two,
  },
  authorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  authorIdentity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    flex: 1,
    minHeight: 40,
  },
  authorCopy: {
    flex: 1,
    gap: 1,
  },
  overflow: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  captionWrap: {
    gap: Spacing.two,
  },
  tipCompact: {
    borderRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: Spacing.three,
  },
  tipKicker: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  tipKickerText: {
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    fontSize: 11,
  },
  tipText: {
    fontSize: 17,
    lineHeight: 25,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  highlights: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.one + 2,
  },
  highlight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.two + 2,
    paddingVertical: 5,
  },
  highlightText: { fontSize: 11, lineHeight: 15, fontWeight: '600' },
  placeLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    minHeight: 54,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  placeCopy: {
    flex: 1,
    gap: 1,
  },
  dots: {
    flexDirection: 'row',
    gap: 5,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  gallery: {
    flex: 1,
    backgroundColor: '#000000',
    alignItems: 'center',
    justifyContent: 'center',
  },
  galleryClose: {
    position: 'absolute',
    top: 54,
    right: 20,
    zIndex: 2,
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  galleryImage: {
    width: '100%',
    height: '76%',
  },
  galleryNav: {
    position: 'absolute',
    bottom: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.four,
  },
  galleryArrow: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  galleryArrowDisabled: {
    opacity: 0.3,
  },
  galleryIndex: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  sheetPlace: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    padding: Spacing.three,
    borderRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  editInput: {
    minHeight: 124,
    borderRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: Spacing.three,
    textAlignVertical: 'top',
    fontSize: 15,
    lineHeight: 22,
  },
  audienceRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
});
