import { Ionicons } from '@/components/ui/brand-icons';
import { Image } from 'expo-image';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { hapticFeedback } from '../../lib/haptics';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutChangeEvent,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useAnimatedProps,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, Marker, Path, Pattern, Rect } from 'react-native-svg';

import { ThemedText } from '@/components/themed-text';
import { Radius, Shadows, Spacing } from '@/constants/theme';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { useTheme } from '@/hooks/use-theme';
import { TYPE_META } from '@/lib/board-display';
import type {
  BoardCursor,
  BoardItem,
  BoardSection,
  BoardSectionFrame,
  CanvasNodePatch,
} from '@/lib/board-types';
import {
  CANVAS_WORLD,
  MAX_SCALE,
  MIN_NODE,
  MAX_NODE,
  MIN_SCALE,
  NODE_H,
  NODE_W,
  clamp,
  contentBounds,
  fitTransform,
  frameContains,
  frameGeometry,
  nextZIndex,
  nodeGeometry,
  snap,
} from '@/lib/canvas-geometry';
import {
  arrangeTravelBoard, defaultTravelPosition, TRAVEL_CARD, TRAVEL_WORKSPACE_COLORS, UI_MESSAGES, visitConnections, visitingOrder,
  type TravelLayout,
} from '@travel-board/shared';
import { AppSheet } from '@/components/ui/app-sheet';
import { PillButton } from '@/components/ui/pill-button';

type DragPosition = { id: string; x: number; y: number };
const AnimatedPath = Animated.createAnimatedComponent(Path);
const MIN_TRAVEL_SCALE = 0.16;
const WORLD_LIMIT = 50_000;

function travelGeometry(item: BoardItem, index: number) {
  const slot = defaultTravelPosition(index);
  return { ...nodeGeometry(item, index), x: item.canvasX ?? slot.x, y: item.canvasY ?? slot.y,
    w: item.canvasW ?? TRAVEL_CARD.width, h: item.canvasH ?? TRAVEL_CARD.height };
}

function CanvasConnection({ source, target, active, crossDay, fromId, toId, viewport }: {
  source: ReturnType<typeof travelGeometry>; target: ReturnType<typeof travelGeometry>;
  active: SharedValue<DragPosition | null>; crossDay: boolean; fromId: string; toId: string;
  viewport: { x: SharedValue<number>; y: SharedValue<number>; scale: SharedValue<number> };
}) {
  const props = useAnimatedProps(() => {
    const drag = active.get();
    const zoom = viewport.scale.get();
    const left = viewport.x.get();
    const top = viewport.y.get();
    const x = ((drag?.id === fromId ? drag.x : source.x) + source.w) * zoom + left;
    const y = ((drag?.id === fromId ? drag.y : source.y) + source.h / 2) * zoom + top;
    const endX = (drag?.id === toId ? drag.x : target.x) * zoom + left;
    const endY = ((drag?.id === toId ? drag.y : target.y) + target.h / 2) * zoom + top;
    const bend = Math.min(105, Math.max(36, Math.abs(endX - x) / 2));
    return { d: 'M' + x + ',' + y + ' C' + (x + bend) + ',' + y + ' ' + (endX - bend) + ',' + endY + ' ' + endX + ',' + endY };
  });
  return <AnimatedPath animatedProps={props} fill="none" strokeWidth={2}
    stroke={crossDay ? TRAVEL_WORKSPACE_COLORS.crossDay : TRAVEL_WORKSPACE_COLORS.route}
    strokeDasharray={crossDay ? [7, 5] : undefined} markerEnd={crossDay ? 'url(#day-arrow)' : 'url(#visit-arrow)'} />;
}

/**
 * Stable colour per collaborator, picked from the theme's accent tokens so
 * cursors stay readable in light and dark mode.
 */
function cursorColor(
  userId: string,
  theme: { primary: string; info: string; golden: string; tertiary: string },
): string {
  let hash = 0;
  for (let index = 0; index < userId.length; index += 1) {
    hash = (hash * 31 + userId.charCodeAt(index)) % 9973;
  }
  const palette = [theme.primary, theme.info, theme.golden, theme.tertiary];
  return palette[hash % palette.length] ?? theme.primary;
}

/** One undoable gesture: node geometry and/or one day frame. */
type HistoryEntry =
  | { kind: 'nodes'; before: CanvasNodePatch[]; after?: CanvasNodePatch[] }
  | {
      kind: 'frame';
      sectionId: string;
      before: BoardSectionFrame;
      nodes: CanvasNodePatch[];
    };

/**
 * One card on the canvas.
 *
 * Position, size and rotation live in shared values so a gesture never
 * re-renders React; only the gesture end calls back to JS (EDITOR_V2_PLAN.md
 * §4.3). When the parent commits, the card remounts at its new stored geometry
 * (`key`), which keeps the shared values and the server in agreement.
 */
function CanvasNode({
  item,
  index,
  selected,
  canEdit,
  scale,
  frameDrag,
  onSelect,
  onCommit,
  onOpen,
  onCursor,
  travel,
  dragPreview,
  number,
  day,
  viewportOffset,
}: {
  item: BoardItem;
  index: number;
  selected: boolean;
  canEdit: boolean;
  scale: SharedValue<number>;
  /** Frame drag preview: nodes of the dragged frame follow it. */
  frameDrag: {
    sectionId: SharedValue<string>;
    dx: SharedValue<number>;
    dy: SharedValue<number>;
  };
  onSelect: (item: BoardItem) => void;
  onCommit: (item: BoardItem, patch: CanvasNodePatch) => void;
  onOpen: (item: BoardItem) => void;
  /** Publishes the collaborator's pointer while a card is dragged. */
  onCursor?: (item: BoardItem, x: number, y: number) => void;
  travel: boolean;
  dragPreview: SharedValue<DragPosition | null>;
  number?: number;
  day?: string;
  viewportOffset: { x: SharedValue<number>; y: SharedValue<number> };
}) {
  const theme = useTheme();
  const meta = TYPE_META[item.type] ?? TYPE_META.PLACE;
  const geo = travel ? travelGeometry(item, index) : nodeGeometry(item, index);

  const baseX = useSharedValue(geo.x);
  const baseY = useSharedValue(geo.y);
  const width = useSharedValue(geo.w);
  const height = useSharedValue(geo.h);
  const rotation = useSharedValue(geo.rotation);
  const startX = useSharedValue(geo.x);
  const startY = useSharedValue(geo.y);
  const startW = useSharedValue(geo.w);
  const startH = useSharedValue(geo.h);
  const startRotation = useSharedValue(geo.rotation);
  const active = useSharedValue(0);
  /** Cursor broadcast counter — every third frame publishes a pointer. */
  const cursorTick = useSharedValue(0);

  const commitGeometry = (x: number, y: number, w: number, h: number, r: number) => {
    onCommit(item, {
      id: item.id,
      x: snap(x),
      y: snap(y),
      w: snap(w),
      h: snap(h),
      rotation: Math.round(r),
    });
  };

  const drag = Gesture.Pan()
    .enabled(canEdit)
    .activateAfterLongPress(travel ? 140 : 0)
    .activeOffsetX([-6, 6])
    .activeOffsetY([-6, 6])
    .onStart(() => {
      startX.value = baseX.value;
      startY.value = baseY.value;
      active.value = 1;
      runOnJS(hapticFeedback)('pickup');
      runOnJS(onSelect)(item);
    })
    .onUpdate((event) => {
      // Screen pixels → world units, so a drag tracks the finger at any zoom.
      baseX.value = clamp(
        startX.value + event.translationX / scale.value,
        travel ? -WORLD_LIMIT : 0,
        (travel ? WORLD_LIMIT : CANVAS_WORLD) - width.value,
      );
      baseY.value = clamp(
        startY.value + event.translationY / scale.value,
        travel ? -WORLD_LIMIT : 0,
        (travel ? WORLD_LIMIT : CANVAS_WORLD) - height.value,
      );
      if (travel) dragPreview.set({ id: item.id, x: baseX.value, y: baseY.value });
      // Publish the pointer so collaborators see where this card is moved.
      // Every third frame keeps the relay at ~20 Hz without reading a clock.
      cursorTick.value += 1;
      if (onCursor && cursorTick.value % 3 === 0) {
        runOnJS(onCursor)(item, baseX.value, baseY.value);
      }
    })
    .onFinalize(() => {
      const wasActive = active.value === 1;
      active.value = 0;
      if (travel) dragPreview.set(null);
      if (wasActive) {
        runOnJS(commitGeometry)(
          baseX.value,
          baseY.value,
          width.value,
          height.value,
          rotation.value,
        );
      }
    });

  const resize = Gesture.Pan()
    .enabled(canEdit && selected && !travel)
    .onStart(() => {
      startW.value = width.value;
      startH.value = height.value;
      active.value = 1;
    })
    .onUpdate((event) => {
      width.value = clamp(
        startW.value + event.translationX / scale.value,
        MIN_NODE,
        MAX_NODE,
      );
      height.value = clamp(
        startH.value + event.translationY / scale.value,
        MIN_NODE,
        MAX_NODE,
      );
    })
    .onFinalize(() => {
      const wasActive = active.value === 1;
      active.value = 0;
      if (wasActive) {
        runOnJS(commitGeometry)(
          baseX.value,
          baseY.value,
          width.value,
          height.value,
          rotation.value,
        );
      }
    });

  const rotate = Gesture.Rotation()
    .enabled(canEdit && selected && !travel)
    .onStart(() => {
      startRotation.value = rotation.value;
      active.value = 1;
    })
    .onUpdate((event) => {
      rotation.value = startRotation.value + (event.rotation * 180) / Math.PI;
    })
    .onFinalize(() => {
      const wasActive = active.value === 1;
      active.value = 0;
      if (wasActive) {
        runOnJS(commitGeometry)(
          baseX.value,
          baseY.value,
          width.value,
          height.value,
          rotation.value,
        );
      }
    });

  // Tap selects; a tap on the already-selected card opens it.
  const tap = Gesture.Tap()
    .maxDistance(10)
    .onEnd(() => {
      if (selected) {
        runOnJS(onOpen)(item);
      } else {
        runOnJS(onSelect)(item);
      }
    });

  const animatedStyle = useAnimatedStyle(() => {
    const followsFrame = frameDrag.sectionId.value === item.sectionId;
    const zoom = travel ? scale.get() : 1;
    return {
      zIndex: active.value ? 50 : 1,
      width: width.value,
      height: height.value,
      transform: [
        {
          translateX:
            baseX.value * zoom + (travel ? viewportOffset.x.get() : followsFrame ? frameDrag.dx.value : 0),
        },
        {
          translateY:
            baseY.value * zoom + (travel ? viewportOffset.y.get() : followsFrame ? frameDrag.dy.value : 0),
        },
        { rotate: `${rotation.value}deg` },
        { scale: travel ? zoom : withTiming(active.value ? 1.02 : 1, { duration: 100 }) },
      ],
    };
  });

  return (
    <Animated.View style={[styles.node, travel && styles.travelOrigin, animatedStyle]}>
      <GestureDetector gesture={Gesture.Exclusive(drag, rotate, tap)}>
        <View
          style={[
            styles.nodeCard,
            { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle },
            selected
              ? { borderColor: theme.primary, borderWidth: 2 }
              : undefined,
            Shadows.card,
          ]}
        >
          {item.imageUrl ? (
            <Image
              source={{ uri: item.imageUrl }}
              style={[styles.nodeImage, travel && styles.travelImage]}
              contentFit="cover"
              transition={120}
            />
          ) : (
            <View
              style={[
                styles.nodeImage,
                styles.nodeImageEmpty,
                travel && styles.travelImage,
                { backgroundColor: theme.backgroundElement },
              ]}
            >
              <Ionicons name={meta.icon} size={24} color={theme.textSecondary} />
            </View>
          )}
          <View style={styles.nodeBody}>
            {travel && <ThemedText type="smallBold" numberOfLines={1} themeColor="textSecondary">{number ? `Visit ${number} · ${day}` : 'Unscheduled'}</ThemedText>}
            <ThemedText type="smallBold" numberOfLines={2} style={styles.nodeTitle}>
              {item.title}
            </ThemedText>
            <View style={styles.nodeMeta}>
              <Ionicons name={meta.icon} size={10} color={theme.textSecondary} />
              <ThemedText
                style={[styles.nodeMetaText, { color: theme.textSecondary }]}
                numberOfLines={1}
              >
                {travel ? [item.visit?.city, item.visit?.country, item.placeCategory ?? meta.label].filter(Boolean).join(' · ') : meta.label}
              </ThemedText>
            </View>
            {travel && <ThemedText type="small" numberOfLines={1} themeColor="textSecondary">
              {[item.startTime, item.visit?.durationMinutes ? item.visit.durationMinutes + ' min' : null, item.visit?.status === 'visited' ? 'Visited' : null].filter(Boolean).join(' · ')}
            </ThemedText>}
          </View>
        </View>

      </GestureDetector>

      {/* Sibling of the card so its pan never competes with the card's drag. */}
      {canEdit && selected && !travel ? (
        <GestureDetector gesture={resize}>
          <Animated.View
            style={[
              styles.resizeHandle,
              { borderColor: theme.primary, backgroundColor: theme.surfaceCard },
            ]}
          >
            <Ionicons name="resize" size={10} color={theme.primary} />
          </Animated.View>
        </GestureDetector>
      ) : null}
    </Animated.View>
  );
}

/** A day rendered as a titled frame on the canvas. */
function DayFrame({
  section,
  index,
  frameDrag,
  scale,
  selected,
  canEdit,
  onSelect,
  onCommit,
  onOpen,
  children,
}: {
  section: BoardSection;
  index: number;
  frameDrag: {
    sectionId: SharedValue<string>;
    dx: SharedValue<number>;
    dy: SharedValue<number>;
  };
  scale: SharedValue<number>;
  selected: boolean;
  canEdit: boolean;
  onSelect: (sectionId: string) => void;
  onCommit: (sectionId: string, dx: number, dy: number) => void;
  onOpen: (sectionId: string) => void;
  children: React.ReactNode;
}) {
  const theme = useTheme();
  const geo = frameGeometry(section, index);
  const dragging = useSharedValue(0);

  const commitDrag = (dx: number, dy: number) => {
    if (dx === 0 && dy === 0) return;
    onCommit(section.id, dx, dy);
  };

  const drag = Gesture.Pan()
    .enabled(canEdit)
    .activeOffsetX([-5, 5])
    .activeOffsetY([-5, 5])
    .onStart(() => {
      // `.set()` rather than `.value =` — these shared values are props, and the
      // compiler forbids writing through a prop reference.
      frameDrag.sectionId.set(section.id);
      frameDrag.dx.set(0);
      frameDrag.dy.set(0);
      dragging.value = 1;
      runOnJS(onSelect)(section.id);
    })
    .onUpdate((event) => {
      // Screen pixels → world units, same conversion as a node drag.
      frameDrag.dx.set(event.translationX / scale.get());
      frameDrag.dy.set(event.translationY / scale.get());
    })
    .onFinalize(() => {
      const wasActive = dragging.value === 1;
      dragging.value = 0;
      frameDrag.sectionId.set('');
      if (wasActive) {
        runOnJS(commitDrag)(snap(frameDrag.dx.get()), snap(frameDrag.dy.get()));
        frameDrag.dx.set(0);
        frameDrag.dy.set(0);
      }
    });

  const style = useAnimatedStyle(() => ({
    transform: [
      { translateX: dragging.value ? frameDrag.dx.value : 0 },
      { translateY: dragging.value ? frameDrag.dy.value : 0 },
    ],
  }));

  const tint = section.color ?? theme.primary;

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.frame,
        { width: geo.w, height: geo.h },
        { left: geo.x, top: geo.y },
        style,
      ]}
    >
      <View
        pointerEvents="none"
        style={[
          styles.frameBox,
          {
            borderColor: selected ? theme.primary : theme.borderSubtle,
            backgroundColor: theme.surfaceCard + '10',
          },
        ]}
      />
      <GestureDetector gesture={drag}>
        <Animated.View
          style={[
            styles.frameHeader,
            { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle },
          ]}
        >
          <View style={[styles.frameDot, { backgroundColor: tint }]} />
          <ThemedText type="smallBold" numberOfLines={1} style={styles.frameTitle}>
            {section.title}
          </ThemedText>
          <ThemedText style={[styles.frameCount, { color: theme.textSecondary }]}>
            {section.items.length}
          </ThemedText>
          <Pressable onPress={() => onOpen(section.id)} hitSlop={8} style={styles.frameOpen}>
            <Ionicons name="chevron-forward" size={14} color={theme.textSecondary} />
          </Pressable>
        </Animated.View>
      </GestureDetector>
      {children}
    </Animated.View>
  );
}

/** Where a menu-created card lands, in world coordinates. */
export interface CanvasInsertPoint {
  x: number;
  y: number;
  /** Day frame under the point, or null when the insert is outside every frame. */
  sectionId: string | null;
}

type AddKind = 'place' | 'note' | 'image' | 'day';

/** Quarter fan, 90° = straight up from the FAB. */
const ADD_FAN = [
  { kind: 'place', angle: 90, icon: 'location-outline', label: 'Place' },
  { kind: 'note', angle: 60, icon: 'document-text-outline', label: 'Note' },
  { kind: 'image', angle: 30, icon: 'image-outline', label: 'Image' },
  { kind: 'day', angle: 0, icon: 'calendar-outline', label: 'Day' },
] as const satisfies readonly {
  kind: AddKind;
  angle: number;
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
}[];

const ADD_RADIUS = 138;

/**
 * One rung of the radial add menu. The buttons fan out from the FAB on a
 * shared open progress, so opening and closing is a single spring instead of
 * four independent animations.
 */
function RadialAddItem({
  open,
  active,
  angle,
  icon,
  label,
  onPress,
}: {
  open: SharedValue<number>;
  /** Closed items sit under the FAB — keep them out of the touch tree. */
  active: boolean;
  angle: number;
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  const radians = (angle * Math.PI) / 180;
  const dx = Math.cos(radians) * ADD_RADIUS;
  const dy = -Math.sin(radians) * ADD_RADIUS;

  const style = useAnimatedStyle(() => ({
    opacity: open.value,
    transform: [
      { translateX: interpolate(open.value, [0, 1], [0, dx]) },
      { translateY: interpolate(open.value, [0, 1], [0, dy]) },
      { scale: interpolate(open.value, [0, 1], [0.4, 1]) },
    ],
  }));

  return (
    <Animated.View
      pointerEvents={active ? 'auto' : 'none'}
      style={[styles.addItemWrap, style]}
    >
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={({ pressed }) => [
          styles.addItem,
          {
            backgroundColor: theme.surfaceCard,
            borderColor: theme.borderSubtle,
          },
          Shadows.card,
          pressed && { opacity: 0.7 },
        ]}
      >
        <Ionicons name={icon} size={19} color={theme.text} />
      </Pressable>
    </Animated.View>
  );
}

function ToolButton({
  icon,
  label,
  onPress,
  disabled,
  active,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  active?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.toolBtn,
        {
          backgroundColor: active ? theme.primary : theme.surfaceCard,
          borderColor: theme.borderSubtle,
        },
        (pressed || disabled) && { opacity: 0.55 },
      ]}
    >
      <Ionicons
        name={icon}
        size={17}
        color={active ? theme.background : theme.text}
      />
    </Pressable>
  );
}

/**
 * Canvas v2 (EDITOR_V2_PLAN.md §2.2 / Phase 2).
 *
 * Pan + pinch viewport, draggable/resizable/rotatable nodes on a snap grid,
 * day frames that carry their stops, z-order, duplicate/delete, zoom-to-fit and
 * a local undo stack. Persistence stays with the caller: every gesture commits
 * once, as a batch, through `onCommitNodes` / `onCommitFrame`.
 */
export function BoardCanvas({
  items,
  sections,
  canEdit,
  onOpenItem,
  onOpenSection,
  onCommitNodes,
  onCommitFrame,
  onMoveToSection,
  onDuplicateItem,
  onDeleteItem,
  onAddPlace,
  onAddNote,
  onAddImage,
  onAddDay,
  cursors = [],
  onCursorMove,
  travelBoardId,
  travelerId,
  showControls = true,
}: {
  items: BoardItem[];
  sections: BoardSection[];
  canEdit: boolean;
  onOpenItem: (item: BoardItem) => void;
  onOpenSection: (sectionId: string) => void;
  onCommitNodes: (patches: CanvasNodePatch[]) => void | Promise<boolean>;
  onCommitFrame: (sectionId: string, frame: BoardSectionFrame) => void;
  onMoveToSection: (item: BoardItem, sectionId: string) => void;
  onDuplicateItem: (item: BoardItem) => void;
  onDeleteItem: (item: BoardItem) => void;
  /** Radial add menu — each handler receives the world point to insert at. */
  onAddPlace?: (point: CanvasInsertPoint) => void;
  onAddNote?: (point: CanvasInsertPoint) => void;
  onAddImage?: (point: CanvasInsertPoint) => void;
  onAddDay?: (point: CanvasInsertPoint) => void;
  /** Collaborators' pointers on the canvas (live cursors). */
  cursors?: BoardCursor[];
  /**
   * Publishes this user's pointer — while dragging a card and while merely
   * panning the canvas (EDITOR_V2_PLAN.md Phase 3.4).
   */
  onCursorMove?: (cursor: { x: number; y: number; nodeId: string | null }) => void;
  travelBoardId?: string;
  travelerId?: string;
  /** Show the canvas management controls (undo, zoom, fit, reset) only when asked. */
  showControls?: boolean;
}) {
  const theme = useTheme();
  const travel = Boolean(travelBoardId);
  const minScale = travel ? MIN_TRAVEL_SCALE : MIN_SCALE;
  const reduced = useReducedMotion();
  const dragPreview = useSharedValue<DragPosition | null>(null);
  const scale = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const startTx = useSharedValue(0);
  const startTy = useSharedValue(0);
  const startScale = useSharedValue(1);
  const pinchX = useSharedValue(0);
  const pinchY = useSharedValue(0);
  const frameDrag = {
    sectionId: useSharedValue(''),
    dx: useSharedValue(0),
    dy: useSharedValue(0),
  };

  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(null);
  const [undoStack, setUndoStack] = useState<HistoryEntry[]>([]);
  const [redoStack, setRedoStack] = useState<HistoryEntry[]>([]);
  const [addOpen, setAddOpen] = useState(false);
  const [layoutsOpen, setLayoutsOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const restored = useRef(false);
  const key = travelBoardId ? 'trip-canvas:' + (travelerId ?? 'public') + ':' + travelBoardId : null;
  const voyage = useMemo(() => visitConnections(sections), [sections]);
  const numbers = useMemo(() => new Map(visitingOrder(sections).map(({ item, number }) => [item.id, number])), [sections]);
  const labels = useMemo(() => new Map(sections.map((section) => [section.id, section.title])), [sections]);
  const geometry = useMemo(() => new Map(items.map((item, index) => [item.id, travelGeometry(item, index)])), [items]);

  function remember(x: number, y: number, zoom: number) {
    if (key) void AsyncStorage.setItem(key, JSON.stringify({ x, y, zoom })).catch(() => {});
  }

  useEffect(() => {
    if (!key || !viewport.width || restored.current) return;
    let cancelled = false;
    void AsyncStorage.getItem(key).then((value) => {
      if (cancelled) return;
      restored.current = true;
      const cache = JSON.parse(value ?? 'null') as { x: number; y: number; zoom: number } | null;
      if (cache && [cache.x, cache.y, cache.zoom].every(Number.isFinite)) {
        scale.set(clamp(cache.zoom, MIN_TRAVEL_SCALE, MAX_SCALE));
        tx.set(cache.x); ty.set(cache.y);
        return;
      }
      const boxes = [...geometry.values()];
      if (!boxes.length) return;
      const bounds = contentBounds(boxes, []);
      const fit = fitTransform(bounds, viewport, 24, MIN_TRAVEL_SCALE);
      scale.set(fit.scale); tx.set(fit.tx); ty.set(fit.ty);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [geometry, key, scale, tx, ty, viewport]);

  // Pointer broadcast while panning — every third frame keeps the relay at
  // ~20 Hz without reading a clock (the relay itself throttles to 20 Hz).
  const panCursorTick = useSharedValue(0);

  const pan = Gesture.Pan()
    .maxPointers(1)
    .onStart(() => {
      startTx.value = tx.value;
      startTy.value = ty.value;
    })
    .onUpdate((event) => {
      tx.set(startTx.value + event.translationX);
      ty.set(startTy.value + event.translationY);

      // Publish the pointer even when the user only pans the canvas, so
      // collaborators see where they are looking. The world layer scales
      // about its centre, hence the centre offset.
      if (onCursorMove) {
        panCursorTick.value += 1;
        if (panCursorTick.value % 3 === 0) {
          const center = travel ? 0 : CANVAS_WORLD / 2;
          const worldX = (event.x - center - tx.value) / scale.value + center;
          const worldY = (event.y - center - ty.value) / scale.value + center;
          runOnJS(onCursorMove)({ x: worldX, y: worldY, nodeId: null });
        }
      }
    })
    .onEnd(() => { if (travel) runOnJS(remember)(tx.value, ty.value, scale.value); });

  const pinch = Gesture.Pinch()
    .onStart((event) => {
      startScale.value = scale.value;
      if (travel) {
        pinchX.set((event.focalX - tx.value) / scale.value);
        pinchY.set((event.focalY - ty.value) / scale.value);
      }
    })
    .onUpdate((event) => {
      const next = clamp(startScale.get() * event.scale, minScale, MAX_SCALE);
      scale.set(next);
      if (travel) {
        tx.set(event.focalX - pinchX.get() * next);
        ty.set(event.focalY - pinchY.get() * next);
      }
    })
    .onEnd(() => { if (travel) runOnJS(remember)(tx.value, ty.value, scale.value); });

  const worldStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: tx.value },
      { translateY: ty.value },
      { scale: scale.value },
    ],
  }));

  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setViewport({ width, height });
  };

  const zoomBy = (factor: number) => {
    const previous = scale.get();
    const next = clamp(previous * factor, minScale, MAX_SCALE);
    const x = travel ? viewport.width / 2 - (viewport.width / 2 - tx.get()) * next / previous : tx.get();
    const y = travel ? viewport.height / 2 - (viewport.height / 2 - ty.get()) * next / previous : ty.get();
    if (travel) { tx.set(withTiming(x, { duration: reduced ? 0 : 160 })); ty.set(withTiming(y, { duration: reduced ? 0 : 160 })); }
    scale.set(withTiming(next, { duration: reduced ? 0 : 160 }));
    remember(x, y, next);
  };

  const zoomToFit = () => {
    if (viewport.width === 0) return;
    const bounds = contentBounds(
      items.map((item, index) => {
        const geo = travel ? travelGeometry(item, index) : nodeGeometry(item, index);
        return { x: geo.x, y: geo.y, w: geo.w, h: geo.h };
      }),
      travel ? [] : sections.map((section, index) => frameGeometry(section, index)),
    );
    const fit = fitTransform(bounds, viewport, travel ? 24 : 48, minScale);
    const duration = reduced ? 0 : 220;
    scale.set(withTiming(fit.scale, { duration }));
    tx.set(withTiming(fit.tx, { duration }));
    ty.set(withTiming(fit.ty, { duration }));
    remember(fit.tx, fit.ty, fit.scale);
  };

  const resetView = () => {
    scale.set(withTiming(1, { duration: 180 }));
    tx.set(withTiming(0, { duration: 180 }));
    ty.set(withTiming(0, { duration: 180 }));
    remember(0, 0, 1);
  };

  const selectedItem = items.find((item) => item.id === selectedItemId) ?? null;

  async function saveTravelLayout(after: CanvasNodePatch[], before: CanvasNodePatch[]) {
    if (savingRef.current || after.length === 0 || after.length > 100) return false;
    savingRef.current = true;
    setSaving(true);
    try {
      const expected = new Map(before.map((node) => [node.id, node]));
      const result = await onCommitNodes(after.map((node) => ({
        ...node, expectedX: expected.get(node.id)?.x ?? null, expectedY: expected.get(node.id)?.y ?? null,
      })));
      return result !== false;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  async function recordTravelLayout(after: CanvasNodePatch[], before: CanvasNodePatch[]) {
    if (await saveTravelLayout(after, before)) {
      setUndoStack((stack) => [...stack.slice(-19), { kind: 'nodes', before, after }]);
      setRedoStack([]);
      hapticFeedback('light');
    }
  }

  function arrange(layout: TravelLayout | 'reset') {
    const after = layout === 'reset' ? items.map(({ id }, index) => ({ id, ...defaultTravelPosition(index) })) : arrangeTravelBoard(sections, layout);
    const before = items.map((item) => ({ id: item.id, x: item.canvasX, y: item.canvasY }));
    setLayoutsOpen(false);
    void recordTravelLayout(after, before);
  }

  /**
   * Persist a node's new geometry. The previous value is pushed to the local
   * undo stack first, so a misplaced drag can be walked back without a server
   * round-trip for the history itself.
   */
  const commitNode = (item: BoardItem, patch: CanvasNodePatch) => {
    if (travel) {
      if (patch.x === item.canvasX && patch.y === item.canvasY) return;
      void recordTravelLayout([{ id: item.id, x: patch.x, y: patch.y }], [{ id: item.id, x: item.canvasX, y: item.canvasY }]);
      return;
    }
    const before: CanvasNodePatch = {
      id: item.id,
      x: item.canvasX ?? undefined,
      y: item.canvasY ?? undefined,
      w: item.canvasW ?? undefined,
      h: item.canvasH ?? undefined,
      rotation: item.rotation,
      zIndex: item.zIndex,
    };

    // Dropping a card inside another day frame bridges the two editors.
    const centerX = (patch.x ?? 0) + (patch.w ?? NODE_W) / 2;
    const centerY = (patch.y ?? 0) + (patch.h ?? NODE_H) / 2;
    const targetFrame = sections.find((section, index) =>
      frameContains(frameGeometry(section, index), centerX, centerY),
    );
    if (targetFrame && targetFrame.id !== item.sectionId) {
      onMoveToSection(item, targetFrame.id);
    }

    setUndoStack((stack) => [
      ...stack.slice(-19),
      { kind: 'nodes', before: [before] },
    ]);
    setRedoStack([]);
    onCommitNodes([patch]);
  };

  const commitFrame = (sectionId: string, dx: number, dy: number) => {
    const section = sections.find((candidate) => candidate.id === sectionId);
    if (!section) return;
    const geo = frameGeometry(section, sections.indexOf(section));
    const nextFrame: BoardSectionFrame = {
      canvasX: clamp(geo.x + dx, 0, CANVAS_WORLD - geo.w),
      canvasY: clamp(geo.y + dy, 0, CANVAS_WORLD - geo.h),
    };
    // Its stops travel with the frame, in the same gesture.
    const moved: CanvasNodePatch[] = section.items.map((item, index) => {
      const geoNode = nodeGeometry(item, index);
      return {
        id: item.id,
        x: clamp(geoNode.x + dx, 0, CANVAS_WORLD - geoNode.w),
        y: clamp(geoNode.y + dy, 0, CANVAS_WORLD - geoNode.h),
      };
    });
    const before: CanvasNodePatch[] = section.items.map((item) => ({
      id: item.id,
      x: item.canvasX ?? undefined,
      y: item.canvasY ?? undefined,
    }));

    setUndoStack((stack) => [
      ...stack.slice(-19),
      { kind: 'frame', sectionId, before: { canvasX: geo.x, canvasY: geo.y }, nodes: before },
    ]);
    setRedoStack([]);
    onCommitFrame(sectionId, nextFrame);
    if (moved.length > 0) onCommitNodes(moved);
  };

  const applyHistory = (entry: HistoryEntry, direction: 'undo' | 'redo') => {
    if (entry.kind === 'nodes') {
      if (travel && entry.after) {
        const undo = direction === 'undo';
        void saveTravelLayout(undo ? entry.before : entry.after, undo ? entry.after : entry.before).then((success) => {
          if (!success) return;
          if (undo) { setUndoStack((stack) => stack.slice(0, -1)); setRedoStack((stack) => [...stack, entry]); }
          else { setRedoStack((stack) => stack.slice(0, -1)); setUndoStack((stack) => [...stack, entry]); }
        });
        return;
      }
      // Undo restores the recorded values; redo is the current geometry of the
      // same ids, captured before applying the undo.
      const current = entry.before
        .map((patch) => items.find((item) => item.id === patch.id))
        .filter((item): item is BoardItem => Boolean(item))
        .map((item) => ({
          id: item.id,
          x: item.canvasX ?? undefined,
          y: item.canvasY ?? undefined,
          w: item.canvasW ?? undefined,
          h: item.canvasH ?? undefined,
          rotation: item.rotation,
          zIndex: item.zIndex,
        }));
      if (direction === 'undo') {
        setRedoStack((stack) => [...stack, { kind: 'nodes', before: current }]);
        setUndoStack((stack) => stack.slice(0, -1));
        onCommitNodes(entry.before);
      } else {
        setUndoStack((stack) => [...stack, { kind: 'nodes', before: current }]);
        setRedoStack((stack) => stack.slice(0, -1));
        onCommitNodes(entry.before);
      }
      return;
    }

    const section = sections.find((candidate) => candidate.id === entry.sectionId);
    if (!section) return;
    const geo = frameGeometry(section, sections.indexOf(section));
    const dx = (entry.before.canvasX ?? geo.x) - geo.x;
    const dy = (entry.before.canvasY ?? geo.y) - geo.y;
    if (direction === 'undo') {
      setRedoStack((stack) => [
        ...stack,
        {
          kind: 'frame',
          sectionId: entry.sectionId,
          before: { canvasX: geo.x, canvasY: geo.y },
          nodes: entry.nodes.map((patch) => ({
            ...patch,
            x: (patch.x ?? 0) + dx,
            y: (patch.y ?? 0) + dy,
          })),
        },
      ]);
      setUndoStack((stack) => stack.slice(0, -1));
    } else {
      setUndoStack((stack) => [...stack, entry]);
      setRedoStack((stack) => stack.slice(0, -1));
    }
    onCommitFrame(entry.sectionId, {
      canvasX: clamp(geo.x + dx, 0, CANVAS_WORLD - geo.w),
      canvasY: clamp(geo.y + dy, 0, CANVAS_WORLD - geo.h),
    });
    const moved = entry.nodes.map((patch) => ({
      ...patch,
      x: (patch.x ?? 0) + dx,
      y: (patch.y ?? 0) + dy,
    }));
    if (moved.length > 0) onCommitNodes(moved);
  };

  const undo = () => {
    const entry = undoStack[undoStack.length - 1];
    if (entry) applyHistory(entry, 'undo');
  };

  const redo = () => {
    const entry = redoStack[redoStack.length - 1];
    if (entry) applyHistory(entry, 'redo');
  };

  const bringToFront = () => {
    if (!selectedItem) return;
    const zIndex = nextZIndex(items);
    const before: CanvasNodePatch = {
      id: selectedItem.id,
      zIndex: selectedItem.zIndex,
      x: selectedItem.canvasX ?? undefined,
      y: selectedItem.canvasY ?? undefined,
    };
    setUndoStack((stack) => [...stack.slice(-19), { kind: 'nodes', before: [before] }]);
    onCommitNodes([{ id: selectedItem.id, zIndex }]);
  };

  const sendToBack = () => {
    if (!selectedItem) return;
    const zIndex = Math.min(...items.map((item) => item.zIndex ?? 0)) - 1;
    const before: CanvasNodePatch = {
      id: selectedItem.id,
      zIndex: selectedItem.zIndex,
      x: selectedItem.canvasX ?? undefined,
      y: selectedItem.canvasY ?? undefined,
    };
    setUndoStack((stack) => [...stack.slice(-19), { kind: 'nodes', before: [before] }]);
    onCommitNodes([{ id: selectedItem.id, zIndex }]);
  };

  const ordered = [...items].sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0));

  /**
   * World point at the middle of the viewport, snapped to the grid, plus the
   * day frame it lands in. The radial menu creates cards here — the canvas
   * centre is always visible, so a new card never appears off screen.
   */
  const insertPoint = (): CanvasInsertPoint => {
    const zoom = Math.max(scale.get(), MIN_SCALE);
    const worldX = (viewport.width / 2 - tx.get()) / zoom;
    const worldY = (viewport.height / 2 - ty.get()) / zoom;
    const x = snap(clamp(worldX - NODE_W / 2, 0, CANVAS_WORLD - NODE_W));
    const y = snap(clamp(worldY - NODE_H / 2, 0, CANVAS_WORLD - NODE_H));
    const frame = sections.find((section, index) =>
      frameContains(
        frameGeometry(section, index),
        x + NODE_W / 2,
        y + NODE_H / 2,
      ),
    );
    return { x, y, sectionId: frame?.id ?? null };
  };

  const addHandlers: Record<AddKind, ((point: CanvasInsertPoint) => void) | undefined> = {
    place: onAddPlace,
    note: onAddNote,
    image: onAddImage,
    day: onAddDay,
  };
  const addActions = ADD_FAN.filter((action) => addHandlers[action.kind]);
  const addProgress = useSharedValue(0);

  const toggleAddMenu = () => {
    const next = !addOpen;
    setAddOpen(next);
    addProgress.set(
      withSpring(next ? 1 : 0, { damping: 16, stiffness: 240, mass: 0.7 }),
    );
  };

  const runAdd = (kind: AddKind) => {
    const handler = addHandlers[kind];
    setAddOpen(false);
    addProgress.set(withTiming(0, { duration: 120 }));
    handler?.(insertPoint());
  };

  return (
    <View
      style={[styles.viewport, { backgroundColor: theme.backgroundElement }]}
      onLayout={onLayout}
    >
      {/* Pan/zoom layer sits behind the cards: a touch on empty space reaches
          it, a touch on a card is claimed by that card's drag gesture. */}
      <GestureDetector gesture={Gesture.Simultaneous(pan, pinch)}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => {
            setSelectedItemId(null);
            setSelectedSectionId(null);
          }}
        />
      </GestureDetector>

      {travel && viewport.width > 0 ? (
          <Svg pointerEvents="none" style={StyleSheet.absoluteFill} width={viewport.width} height={viewport.height}>
            <Defs>
              <Pattern id="travel-dots" width={20} height={20} patternUnits="userSpaceOnUse"><Circle cx={4} cy={4} r={0.85} fill={theme.textSecondary} opacity={0.28} /></Pattern>
              <Marker id="visit-arrow" markerWidth={8} markerHeight={8} refX={7} refY={4} orient="auto" viewBox="0 0 8 8"><Path d="M0 0 L8 4 L0 8 z" fill={TRAVEL_WORKSPACE_COLORS.route} /></Marker>
              <Marker id="day-arrow" markerWidth={8} markerHeight={8} refX={7} refY={4} orient="auto" viewBox="0 0 8 8"><Path d="M0 0 L8 4 L0 8 z" fill={TRAVEL_WORKSPACE_COLORS.crossDay} /></Marker>
            </Defs>
            <Rect x={0} y={0} width="100%" height="100%" fill="url(#travel-dots)" />
            {voyage.map((edge) => {
              const source = geometry.get(edge.source);
              const target = geometry.get(edge.target);
              return source && target ? <CanvasConnection key={edge.id} fromId={edge.source} toId={edge.target}
                source={source} target={target} crossDay={edge.crossDay} active={dragPreview} viewport={{ x: tx, y: ty, scale }} /> : null;
            })}
          </Svg>
        ) : null}
      <Animated.View pointerEvents="box-none" style={travel ? StyleSheet.absoluteFill : [styles.world, worldStyle]}>
        {!travel && sections.map((section, index) => (
          <DayFrame
            key={`${section.id}:${section.canvasX ?? 'd'}:${section.canvasY ?? 'd'}:${section.canvasW ?? 'd'}:${section.canvasH ?? 'd'}`}
            section={section}
            index={index}
            frameDrag={frameDrag}
            scale={scale}
            selected={selectedSectionId === section.id}
            canEdit={canEdit}
            onSelect={(sectionId) => {
              setSelectedSectionId(sectionId);
              setSelectedItemId(null);
            }}
            onCommit={commitFrame}
            onOpen={onOpenSection}
          >
            {section.items.length === 0 ? (
              <View pointerEvents="none" style={styles.frameEmpty}>
                <ThemedText style={[styles.frameEmptyText, { color: theme.textSecondary }]}>
                  Drop a stop here
                </ThemedText>
              </View>
            ) : null}
          </DayFrame>
        ))}

        {ordered.map((item) => (
          <CanvasNode
            key={`${item.id}:${item.canvasX ?? 'd'}:${item.canvasY ?? 'd'}:${item.canvasW ?? 'd'}:${item.canvasH ?? 'd'}:${item.rotation}`}
            item={item}
            // Slot for never-placed nodes comes from the stable list order,
            // not the z-sorted paint order.
            index={items.indexOf(item)}
            selected={selectedItemId === item.id}
            canEdit={canEdit && !saving}
            scale={scale}
            frameDrag={frameDrag}
            onSelect={(selected) => {
              setSelectedItemId(selected.id);
              setSelectedSectionId(null);
            }}
            onCommit={commitNode}
            onOpen={onOpenItem}
            travel={travel}
            dragPreview={dragPreview}
            number={numbers.get(item.id)}
            day={labels.get(item.sectionId)}
            viewportOffset={{ x: tx, y: ty }}
            onCursor={
              onCursorMove
                ? (dragged, x, y) =>
                    onCursorMove({ x, y, nodeId: dragged.id })
                : undefined
            }
          />
        ))}

        {/* Collaborators' pointers — drawn in world space so they follow the
            same pan/zoom as the cards. */}
        {!travel && cursors.map((cursor) => (
          <View
            key={cursor.userId}
            pointerEvents="none"
            style={[
              styles.cursor,
              { left: cursor.x, top: cursor.y },
            ]}
          >
            <Ionicons
              name="arrow-forward"
              size={16}
              color={cursorColor(cursor.userId, theme)}
            />
            {cursor.name ? (
              <View
                style={[
                  styles.cursorLabel,
                  { backgroundColor: cursorColor(cursor.userId, theme) },
                ]}
              >
                <ThemedText style={styles.cursorName}>{cursor.name}</ThemedText>
              </View>
            ) : null}          </View>
        ))}
      </Animated.View>

      {items.length === 0 && (travel || sections.length === 0) ? (
        <View pointerEvents="none" style={styles.empty}>
          <View
            style={[
              styles.emptyCard,
              { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle },
            ]}
          >
            <Ionicons name="grid-outline" size={26} color={theme.textSecondary} />
            <ThemedText type="smallBold">Empty canvas</ThemedText>
            <ThemedText
              type="small"
              themeColor="textSecondary"
              style={styles.emptyText}
            >
              Add a day, then add stops from the itinerary to arrange them here.
            </ThemedText>
          </View>
        </View>
      ) : null}

      {selectedItem && canEdit ? (
        <View
          style={[styles.selectionBar, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }, Shadows.card]}
        >
          <ThemedText type="smallBold" numberOfLines={1} style={styles.selectionTitle}>
            {selectedItem.title}
          </ThemedText>
          <View style={styles.selectionActions}>
            <ToolButton
              icon="create-outline"
              label="Edit stop"
              onPress={() => onOpenItem(selectedItem)}
            />
            <ToolButton
              icon="copy-outline"
              label="Duplicate stop"
              onPress={() => onDuplicateItem(selectedItem)}
            />
            {!travel && <ToolButton
              icon="arrow-up-outline"
              label="Bring to front"
              onPress={bringToFront}
            />}
            {!travel && <ToolButton
              icon="arrow-down-outline"
              label="Send to back"
              onPress={sendToBack}
            />}
            <ToolButton
              icon="trash-outline"
              label="Delete stop"
              onPress={() => onDeleteItem(selectedItem)}
            />
          </View>
        </View>
      ) : null}

      {/* Radial add menu: place, note, image and day frame, created at the
          viewport centre so the new card is always in view. */}
      {canEdit && addActions.length > 0 ? (
        <>
          {addOpen ? (
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={toggleAddMenu}
              accessibilityLabel={UI_MESSAGES.BOARDS.CANVAS_ADD}
            />
          ) : null}
          <View pointerEvents="box-none" style={styles.addWrap}>
            {ADD_FAN.map((action) =>
              addHandlers[action.kind] ? (
                <RadialAddItem
                  key={action.kind}
                  open={addProgress}
                  active={addOpen}
                  angle={action.angle}
                  icon={action.icon}
                  label={
                    action.kind === 'day'
                      ? UI_MESSAGES.BOARDS.CANVAS_ADD_DAY
                      : action.kind === 'place'
                        ? UI_MESSAGES.BOARDS.CANVAS_ADD_PLACE
                        : action.kind === 'note'
                          ? UI_MESSAGES.BOARDS.CANVAS_ADD_NOTE
                          : UI_MESSAGES.BOARDS.CANVAS_ADD_IMAGE
                  }
                  onPress={() => runAdd(action.kind)}
                />
              ) : null,
            )}
            <Pressable
              onPress={toggleAddMenu}
              accessibilityLabel={UI_MESSAGES.BOARDS.CANVAS_ADD}
              accessibilityState={{ expanded: addOpen }}
              style={({ pressed }) => [
                styles.addFab,
                {
                  backgroundColor: addOpen ? theme.primary : theme.surfaceCard,
                  borderColor: addOpen ? theme.primary : theme.borderSubtle,
                },
                Shadows.card,
                pressed && styles.addFabPressed,
              ]}
            >
              <Ionicons
                name={addOpen ? 'close' : 'add'}
                size={22}
                color={addOpen ? theme.onPrimary : theme.text}
              />
            </Pressable>
          </View>
        </>
      ) : null}

      {showControls ? (
        <View style={styles.zoomBar}>
          <ToolButton
            icon="arrow-undo-outline"
            label="Undo"
            onPress={undo}
            disabled={undoStack.length === 0 || !canEdit || saving}
          />
          <ToolButton
            icon="arrow-redo-outline"
            label="Redo"
            onPress={redo}
            disabled={redoStack.length === 0 || !canEdit || saving}
          />
          <ToolButton icon="remove" label="Zoom out" onPress={() => zoomBy(1 / 1.25)} />
          <ToolButton icon="add" label="Zoom in" onPress={() => zoomBy(1.25)} />
          <ToolButton icon="scan-outline" label="Zoom to fit" onPress={zoomToFit} />
          <ToolButton icon="contract-outline" label="Reset view" onPress={resetView} />
          {travel && canEdit && <ToolButton icon="grid-outline" label="Arrange destinations" onPress={() => setLayoutsOpen(true)} disabled={saving || !items.length || items.length > 100} />}
        </View>
      ) : null}
      {layoutsOpen && <AppSheet title="Arrange destinations" onClose={() => setLayoutsOpen(false)}>
        <PillButton label="Horizontal journey" variant="secondary" onPress={() => arrange('horizontal')} />
        <PillButton label="Vertical journey" variant="secondary" onPress={() => arrange('vertical')} />
        <PillButton label="Group by day" variant="secondary" onPress={() => arrange('day-grouped')} />
        <PillButton label="Compact layout" variant="secondary" onPress={() => arrange('compact')} />
        <PillButton label="Reset layout" variant="ghost" onPress={() => arrange('reset')} />
      </AppSheet>}

      <View pointerEvents="none" style={styles.hintWrap}>
        <View
          style={[
            styles.hint,
            { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle },
          ]}
        >
          <Ionicons name="hand-left-outline" size={12} color={theme.textSecondary} />
          <ThemedText style={[styles.hintText, { color: theme.textSecondary }]}>
            {travel && canEdit && !addOpen ? (saving ? UI_MESSAGES.BOARDS.CANVAS_SAVING : UI_MESSAGES.BOARDS.CANVAS_SYNCED) : addOpen
              ? UI_MESSAGES.BOARDS.CANVAS_ADD_HINT
              : canEdit
                ? UI_MESSAGES.BOARDS.CANVAS_HINT_EDIT
                : UI_MESSAGES.BOARDS.CANVAS_HINT_VIEW}
          </ThemedText>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  viewport: { flex: 1, overflow: 'hidden' },
  world: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: CANVAS_WORLD,
    height: CANVAS_WORLD,
  },
  node: { position: 'absolute', left: 0, top: 0, width: NODE_W },
  nodeCard: {
    flex: 1,
    borderRadius: Radius.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  nodeImage: { width: '100%', height: '56%' },
  travelImage: { height: '46%' },
  travelOrigin: { transformOrigin: 'top left' },
  nodeImageEmpty: { alignItems: 'center', justifyContent: 'center' },
  nodeBody: { padding: Spacing.two, gap: 3 },
  nodeTitle: { fontSize: 13, lineHeight: 17, fontWeight: '700' },
  nodeMeta: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  nodeMetaText: { fontSize: 10, fontWeight: '700', letterSpacing: 0.2 },
  resizeHandle: {
    position: 'absolute',
    right: -12,
    bottom: -12,
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  frame: { position: 'absolute' },
  frameBox: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    borderRadius: Radius.xl,
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  frameHeader: {
    position: 'absolute',
    left: Spacing.two,
    right: Spacing.two,
    top: -16,
    height: 32,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one + Spacing.half,
    paddingHorizontal: Spacing.two,
    borderRadius: Radius.full,
    borderWidth: 1,
  },
  frameDot: { width: 8, height: 8, borderRadius: 4 },
  frameTitle: { flex: 1, fontSize: 12 },
  frameCount: { fontSize: 11, fontWeight: '700' },
  frameOpen: { padding: 2 },
  frameEmpty: { paddingTop: 40, alignItems: 'center' },
  frameEmptyText: { fontSize: 12, fontWeight: '600' },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.four,
  },
  emptyCard: {
    alignItems: 'center',
    gap: Spacing.one,
    padding: Spacing.four,
    borderRadius: Radius.lg,
    borderWidth: 1,
    maxWidth: 280,
  },
  emptyText: { textAlign: 'center' },
  selectionBar: {
    position: 'absolute',
    left: Spacing.three,
    right: Spacing.three,
    bottom: Spacing.four + 40,
    padding: Spacing.two,
    borderRadius: Radius.lg,
    borderWidth: 1,
    gap: Spacing.one + Spacing.half,
  },
  selectionTitle: { fontSize: 12 },
  selectionActions: { flexDirection: 'row', gap: Spacing.one + Spacing.half },
  toolBtn: {
    flex: 1,
    height: 38,
    minWidth: 38,
    borderRadius: Radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomBar: {
    position: 'absolute',
    right: Spacing.three,
    top: Spacing.three,
    width: 44,
    gap: Spacing.one + Spacing.half,
  },
  // Anchor is exactly one FAB: radial items are centred on it and translated
  // outward, so the fan stays put when a label or icon changes size.
  addWrap: {
    position: 'absolute',
    left: Spacing.three,
    bottom: Spacing.four + 46,
    width: 46,
    height: 46,
  },
  addFab: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: 46,
    height: 46,
    borderRadius: Radius.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addFabPressed: { opacity: 0.7 },
  addItemWrap: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: 46,
    height: 46,
  },
  addItem: {
    width: 46,
    height: 46,
    borderRadius: Radius.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hintWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: Spacing.four,
    alignItems: 'center',
  },
  hint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one + 1,
    borderRadius: Radius.full,
    borderWidth: 1,
    maxWidth: '92%',
  },
  hintText: { fontSize: 11, fontWeight: '600' },
  cursor: { position: 'absolute', alignItems: 'flex-start' },
  cursorLabel: {
    marginTop: 12,
    marginLeft: 10,
    paddingHorizontal: Spacing.one + Spacing.half,
    paddingVertical: 2,
    borderRadius: Radius.full,
  },
  cursorName: { fontSize: 10, fontWeight: '700', color: '#FFFFFF' },
});
