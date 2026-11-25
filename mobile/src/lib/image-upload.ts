import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

/** Longest edge of an uploaded image, in pixels. */
const MAX_EDGE = 1600;

/**
 * Downscale a picked image before it is uploaded.
 *
 * Phone cameras produce 4000 px files; the board only ever renders them at
 * card size. Scaling down here cuts the upload time and the server's 5 MB
 * limit without any visible quality loss (EDITOR_V2_PLAN.md Phase 2).
 *
 * Returns the original asset untouched when the image is already small enough
 * or when the native module is unavailable.
 */
export async function prepareImageForUpload(asset: {
  uri: string;
  width?: number;
  height?: number;
}): Promise<{ uri: string; width?: number; height?: number }> {
  const { uri, width, height } = asset;
  if (!width || !height) return { uri, width, height };
  const longest = Math.max(width, height);
  if (longest <= MAX_EDGE) return { uri, width, height };

  try {
    const context = ImageManipulator.manipulate(uri);
    const scale = MAX_EDGE / longest;
    context.resize({
      width: Math.round(width * scale),
      height: Math.round(height * scale),
    });
    const rendered = await context.renderAsync();
    const saved = await rendered.saveAsync({
      compress: 0.8,
      format: SaveFormat.JPEG,
    });
    return { uri: saved.uri, width: saved.width, height: saved.height };
  } catch {
    // Manipulation is a nice-to-have — never block the upload on it.
    return { uri, width, height };
  }
}
