import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  View,
  type LayoutChangeEvent,
} from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Shadows, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  applyImageEdit,
  cropRect,
  rotatedSize,
  type CropPreset,
  type EditableImage,
} from '@/lib/image-edit';
import { UI_MESSAGES } from '@travel-board/shared';

const PREVIEW_SIZE = 240;

const CROP_PRESETS: CropPreset[] = ['original', 'square', '4:3', '16:9'];

const CROP_LABELS: Record<CropPreset, string> = {
  original: UI_MESSAGES.IMAGES.CROP_ORIGINAL,
  square: UI_MESSAGES.IMAGES.CROP_SQUARE,
  '4:3': UI_MESSAGES.IMAGES.CROP_4_3,
  '16:9': UI_MESSAGES.IMAGES.CROP_16_9,
};

/**
 * In-app crop/rotate step for a picked photo
 * (EDITOR_V2_PLAN.md Phase 2.5).
 *
 * The system picker has no crop UI on Android, so the photo is edited here
 * instead: rotate in 90° steps and pick one of the crop presets.
 */
export function ImageEditSheet({
  visible,
  asset,
  onCancel,
  onApply,
}: {
  visible: boolean;
  asset: EditableImage | null;
  onCancel: () => void;
  onApply: (edited: EditableImage) => void;
}) {
  const theme = useTheme();
  const [rotation, setRotation] = useState<0 | 90 | 180 | 270>(0);
  const [crop, setCrop] = useState<CropPreset>('original');
  const [busy, setBusy] = useState(false);
  const [box, setBox] = useState({ width: PREVIEW_SIZE, height: PREVIEW_SIZE });

  /** Where the photo and the crop rectangle sit inside the preview. */
  const overlay = useMemo(() => {
    if (!asset?.width || !asset.height) return null;
    const scale = Math.min(box.width / asset.width, box.height / asset.height);
    const dispWidth = asset.width * scale;
    const dispHeight = asset.height * scale;
    const offX = (box.width - dispWidth) / 2;
    const offY = (box.height - dispHeight) / 2;

    const rotated = rotatedSize(asset.width, asset.height, rotation);
    const rect = cropRect(rotated.width, rotated.height, crop);
    if (!rect) return null;

    const rotWidth = rotation % 180 === 0 ? dispWidth : dispHeight;
    const rotHeight = rotation % 180 === 0 ? dispHeight : dispWidth;
    const centerX = offX + dispWidth / 2;
    const centerY = offY + dispHeight / 2;

    return {
      image: { left: offX, top: offY, width: dispWidth, height: dispHeight },
      left: centerX - rotWidth / 2 + rect.originX * scale,
      top: centerY - rotHeight / 2 + rect.originY * scale,
      width: rect.width * scale,
      height: rect.height * scale,
    };
  }, [asset, box, rotation, crop]);

  if (!visible || !asset) return null;

  const rotate = (delta: number) => {
    const next = (((rotation + delta) % 360) + 360) % 360;
    setRotation(next as 0 | 90 | 180 | 270);
  };

  const apply = async () => {
    setBusy(true);
    try {
      const edited = await applyImageEdit(asset, { rotation, crop });
      onApply(edited);
    } finally {
      setBusy(false);
    }
  };

  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setBox({ width, height });
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onCancel}>
      <Pressable style={styles.overlay} onPress={onCancel}>
        <Pressable
          style={[styles.card, { backgroundColor: theme.background }, Shadows.nav]}
          onPress={(event) => event.stopPropagation()}
        >
          <ThemedText type="subtitle">{UI_MESSAGES.IMAGES.EDIT_TITLE}</ThemedText>

          <View style={styles.previewWrap} onLayout={onLayout}>
            <Image
              source={{ uri: asset.uri }}
              style={[
                styles.previewImage,
                overlay?.image ?? { width: '100%', height: '100%' },
                { transform: [{ rotate: `${rotation}deg` }] },
              ]}
              contentFit="contain"
            />
            {overlay ? (
              <View
                pointerEvents="none"
                style={[
                  styles.cropOverlay,
                  {
                    left: overlay.left,
                    top: overlay.top,
                    width: overlay.width,
                    height: overlay.height,
                    borderColor: theme.primary,
                  },
                ]}
              />
            ) : null}
          </View>

          <View style={styles.toolRow}>
            <Pressable
              onPress={() => rotate(-90)}
              accessibilityLabel={UI_MESSAGES.IMAGES.ROTATE_LEFT}
              style={[styles.toolBtn, { backgroundColor: theme.backgroundElement }]}
            >
              <MaterialCommunityIcons name="rotate-left" size={20} color={theme.text} />
            </Pressable>
            <Pressable
              onPress={() => rotate(90)}
              accessibilityLabel={UI_MESSAGES.IMAGES.ROTATE_RIGHT}
              style={[styles.toolBtn, { backgroundColor: theme.backgroundElement }]}
            >
              <MaterialCommunityIcons name="rotate-right" size={20} color={theme.text} />
            </Pressable>
          </View>

          <View style={styles.cropRow}>
            {CROP_PRESETS.map((preset) => {
              const active = crop === preset;
              return (
                <Pressable
                  key={preset}
                  onPress={() => setCrop(preset)}
                  style={[
                    styles.cropPill,
                    {
                      backgroundColor: active
                        ? theme.text
                        : theme.backgroundElement,
                    },
                  ]}
                >
                  <ThemedText
                    type="small"
                    style={{ color: active ? theme.background : theme.textSecondary }}
                  >
                    {CROP_LABELS[preset]}
                  </ThemedText>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.footer}>
            <Pressable onPress={onCancel} style={styles.footerBtn}>
              <ThemedText type="smallBold" themeColor="textSecondary">
                {UI_MESSAGES.COMMON.CANCEL}
              </ThemedText>
            </Pressable>
            <Pressable
              onPress={() => void apply()}
              disabled={busy}
              style={[
                styles.footerBtn,
                styles.primaryBtn,
                { backgroundColor: theme.primary, opacity: busy ? 0.6 : 1 },
              ]}
            >
              <ThemedText type="smallBold" style={{ color: theme.onPrimary }}>
                {UI_MESSAGES.IMAGES.USE_PHOTO}
              </ThemedText>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  card: {
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    padding: Spacing.three,
    gap: Spacing.three,
  },
  previewWrap: {
    height: PREVIEW_SIZE,
    borderRadius: Radius.lg,
    overflow: 'hidden',
    backgroundColor: 'rgba(128,128,128,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewImage: { position: 'absolute' },
  cropOverlay: {
    position: 'absolute',
    borderWidth: 2,
    borderRadius: 2,
  },
  toolRow: { flexDirection: 'row', justifyContent: 'center', gap: Spacing.three },
  toolBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cropRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  cropPill: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one + 2,
    borderRadius: Radius.md,
  },
  footer: { flexDirection: 'row', gap: Spacing.two },
  footerBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: Spacing.three,
    borderRadius: Radius.md,
  },
  primaryBtn: {},
});
