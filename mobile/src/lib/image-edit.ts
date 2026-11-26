import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

/** Crop presets offered by the in-app image editor. */
export type CropPreset = 'original' | 'square' | '4:3' | '16:9';

export interface ImageEditState {
  /** Clockwise rotation in degrees (0, 90, 180 or 270). */
  rotation: 0 | 90 | 180 | 270;
  crop: CropPreset;
}

export interface EditableImage {
  uri: string;
  width?: number;
  height?: number;
}

export interface CropRect {
  originX: number;
  originY: number;
  width: number;
  height: number;
}

/** The dimensions of the image after the rotation is applied. */
export function rotatedSize(
  width: number,
  height: number,
  rotation: number,
): { width: number; height: number } {
  return rotation % 180 === 0 ? { width, height } : { width: height, height: width };
}

/**
 * The crop rectangle inside the rotated image, centered on it.
 *
 * `null` means "keep everything" (the `original` preset).
 */
export function cropRect(
  width: number,
  height: number,
  crop: CropPreset,
): CropRect | null {
  if (crop === 'original') return null;

  const ratio =
    crop === 'square' ? 1 : crop === '4:3' ? 4 / 3 : 16 / 9;

  let cropWidth = width;
  let cropHeight = width / ratio;
  if (cropHeight > height) {
    cropHeight = height;
    cropWidth = height * ratio;
  }

  return {
    originX: Math.round((width - cropWidth) / 2),
    originY: Math.round((height - cropHeight) / 2),
    width: Math.round(cropWidth),
    height: Math.round(cropHeight),
  };
}

/**
 * Applies the rotation and the crop to a picked image
 * (EDITOR_V2_PLAN.md Phase 2.5 — the in-app crop/rotate step).
 *
 * Returns the original asset untouched when the image has no known size or
 * when the native module is unavailable — editing is a nice-to-have, never a
 * reason to block an upload.
 */
export async function applyImageEdit(
  asset: EditableImage,
  state: ImageEditState,
): Promise<EditableImage> {
  const { uri, width, height } = asset;
  if (!width || !height) return { uri, width, height };
  if (state.rotation === 0 && state.crop === 'original') {
    return { uri, width, height };
  }

  try {
    const context = ImageManipulator.manipulate(uri);
    if (state.rotation) context.rotate(state.rotation);

    const rotated = rotatedSize(width, height, state.rotation);
    const rect = cropRect(rotated.width, rotated.height, state.crop);
    if (rect) {
      context.crop({
        originX: rect.originX,
        originY: rect.originY,
        width: rect.width,
        height: rect.height,
      });
    }

    const rendered = await context.renderAsync();
    const saved = await rendered.saveAsync({
      compress: 0.8,
      format: SaveFormat.JPEG,
    });
    return { uri: saved.uri, width: saved.width, height: saved.height };
  } catch {
    return { uri, width, height };
  }
}
