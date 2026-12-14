interface Anchor { x: number; y: number; width: number; height: number }

/** Position an option list inside the current safe and keyboard-visible area. */
export function selectPosition({ anchor, viewport, listHeight, width, offset }: {
  anchor: Anchor;
  viewport: { width: number; top: number; bottom: number; left?: number; right?: number };
  listHeight: number;
  width: number;
  offset: number;
}) {
  const edge = 8;
  const top = viewport.top + edge;
  const bottom = Math.max(top, viewport.bottom - edge);
  const available = bottom - top;
  const maxHeight = Math.min(360, available);
  const height = Math.min(listHeight || maxHeight, maxHeight);
  const below = bottom - anchor.y - anchor.height - offset;
  const above = anchor.y - offset - top;
  const opensAbove = below < height && above > below;
  const desiredTop = opensAbove ? anchor.y - offset - height : anchor.y + anchor.height + offset;
  const left = (viewport.left ?? 0) + edge;
  const right = viewport.width - (viewport.right ?? 0) - edge;
  const menuWidth = Math.min(width, Math.max(0, right - left));

  return {
    position: 'absolute' as const,
    top: Math.max(top, Math.min(desiredTop, bottom - height)),
    left: Math.max(left, Math.min(anchor.x, right - menuWidth)),
    width: menuWidth,
    maxHeight,
  };
}
