/**
 * Canvas geometry helpers.
 *
 * Pure functions so the same snapping / clamping / framing rules apply to
 * gestures, optimistic cache patches and server payloads. No React, no
 * Reanimated — the components own animation, this owns the maths.
 * Gesture maths used on the UI runtime carries the worklet directive.
 */

import type { BoardItem, BoardSection } from './board-types';

/** Fixed square world: positions are absolute and shareable between clients. */
export const CANVAS_WORLD = 3000;
/** Snap increment in world units. */
export const GRID = 8;

export const NODE_W = 172;
export const NODE_H = 150;
export const MIN_NODE = 96;
export const MAX_NODE = 560;

export const FRAME_W = 560;
export const FRAME_H = 460;

export const MIN_SCALE = 0.4;
export const MAX_SCALE = 2.2;

export function clamp(value: number, min: number, max: number): number {
  'worklet';
  return Math.min(max, Math.max(min, value));
}

export function snap(value: number, grid?: number): number {
  'worklet';
  const step = grid ?? GRID;
  return Math.round(value / step) * step;
}

/** World bounds keep a node fully inside the canvas. */
export function clampNode(
  x: number,
  y: number,
  w: number,
  h: number,
): { x: number; y: number } {
  return {
    x: clamp(x, 0, Math.max(0, CANVAS_WORLD - w)),
    y: clamp(y, 0, Math.max(0, CANVAS_WORLD - h)),
  };
}

export interface NodeGeometry {
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  zIndex: number;
}

/** Grid slot for a stop that has never been placed on the canvas. */
export function defaultNodePosition(index: number): { x: number; y: number } {
  return {
    x: 48 + (index % 3) * (NODE_W + 24),
    y: 48 + Math.floor(index / 3) * (NODE_H + 22),
  };
}

/** Default slot for a day frame that has never been placed. */
export function defaultFramePosition(index: number): { x: number; y: number } {
  return {
    x: 40 + (index % 2) * (FRAME_W + 60),
    y: 40 + Math.floor(index / 2) * (FRAME_H + 60),
  };
}

export function nodeGeometry(item: BoardItem, index: number): NodeGeometry {
  const fallback = defaultNodePosition(index);
  return {
    x: item.canvasX ?? fallback.x,
    y: item.canvasY ?? fallback.y,
    w: item.canvasW ?? NODE_W,
    h: item.canvasH ?? NODE_H,
    rotation: item.rotation ?? 0,
    zIndex: item.zIndex ?? 0,
  };
}

export interface FrameGeometry {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function frameGeometry(
  section: BoardSection,
  index: number,
): FrameGeometry {
  const fallback = defaultFramePosition(index);
  return {
    x: section.canvasX ?? fallback.x,
    y: section.canvasY ?? fallback.y,
    w: section.canvasW ?? FRAME_W,
    h: section.canvasH ?? FRAME_H,
  };
}

/** Is a world point inside a frame rectangle? */
export function frameContains(
  frame: FrameGeometry,
  x: number,
  y: number,
): boolean {
  return x >= frame.x && x <= frame.x + frame.w && y >= frame.y && y <= frame.y + frame.h;
}

/** Bounding box of every node + frame — feeds zoom-to-fit. */
export function contentBounds(
  nodes: { x: number; y: number; w: number; h: number }[],
  frames: FrameGeometry[],
): FrameGeometry {
  const rects: FrameGeometry[] = [
    ...frames,
    ...nodes.map((n) => ({ x: n.x, y: n.y, w: n.w, h: n.h })),
  ];
  if (rects.length === 0) {
    return { x: 0, y: 0, w: Math.min(CANVAS_WORLD, 900), h: Math.min(CANVAS_WORLD, 900) };
  }
  const minX = Math.min(...rects.map((r) => r.x));
  const minY = Math.min(...rects.map((r) => r.y));
  const maxX = Math.max(...rects.map((r) => r.x + r.w));
  const maxY = Math.max(...rects.map((r) => r.y + r.h));
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

/**
 * Viewport transform that fits `bounds` inside `viewport` with padding.
 * Returned values match the canvas' shared values (translate then scale).
 */
export function fitTransform(
  bounds: FrameGeometry,
  viewport: { width: number; height: number },
  padding = 48,
  minimumScale = MIN_SCALE,
): { scale: number; tx: number; ty: number } {
  if (bounds.w <= 0 || bounds.h <= 0) {
    return { scale: 1, tx: 0, ty: 0 };
  }
  const scale = clamp(
    Math.min(
      (viewport.width - padding * 2) / bounds.w,
      (viewport.height - padding * 2) / bounds.h,
    ),
    minimumScale,
    MAX_SCALE,
  );
  return {
    scale,
    tx: padding - bounds.x * scale,
    ty: padding - bounds.y * scale,
  };
}

/** Next paint order that puts `itemId` above every other node. */
export function nextZIndex(items: BoardItem[]): number {
  return items.reduce((max, item) => Math.max(max, item.zIndex ?? 0), 0) + 1;
}

/** Lowest paint order so a node sits behind the rest. */
export function lowestZIndex(items: BoardItem[]): number {
  return items.reduce((min, item) => Math.min(min, item.zIndex ?? 0), 0) - 1;
}
