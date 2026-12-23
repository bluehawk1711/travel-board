import { boardCoverPlaceholder } from '@/constants/board-cover';
import { LoadingSection } from '@/components/ui/loading-section';
import { ThemedInput } from '@/components/ui/themed-input';
import { Ionicons } from '@/components/ui/brand-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  BackHandler,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import DraggableFlatList from 'react-native-draggable-flatlist';
import type { Socket } from 'socket.io-client';
import { boardPlaceMetadata, canEditBoard, isDestination, orderedTripDays, UI_MESSAGES, type VisitPlacement } from '@travel-board/shared';

import { Avatar } from '@/components/avatar';
import { BoardComments } from '@/components/board-comments';
import {
  BoardCanvas,
  type CanvasInsertPoint,
} from '@/components/board/board-canvas';
import { BoardReportSheet } from '@/components/board/board-report-sheet';
import { BoardMembersSheet } from '@/components/board/board-members-sheet';
import { BoardNotificationPreference } from '@/components/board/board-notification-preference';
import { BoardChecklistSheet } from '@/components/board/board-checklist-sheet';
import { BoardAnnouncementsSheet } from '@/components/board/board-announcements-sheet';
import { BoardNotesSheet } from '@/components/board/board-notes-sheet';
import { BoardPlaceDaySheet, BoardPlaceSheet } from '@/components/board/board-place-sheet';
import { BoardShareSheet } from '@/components/board/board-share-sheet';
import { Countdown } from '@/components/panelui/countdown';
import { TravelPhotoCredit } from '@/components/board/workspace-controls';
import { ItineraryWorkspace } from '@/components/board/itinerary-workspace';
import { NativeTravelWorkspace, TravelVisitDetails, type TravelTab } from '@/components/board/native-travel-workspace';
import { StopSelectionBar } from '@/components/board/stop-selection-bar';
import { StopActionSheet } from '@/components/board/stop-action-sheet';
import { BudgetSheet } from '@/components/board/budget-sheet';
import { BoardPickerModal } from '@/components/board/board-picker-modal';
import { FirstRunTip } from '@/components/board/first-run-tip';
import { StopCard } from '@/components/board/stop-card';
import { ItemFormModal } from '@/components/item-form-modal';
import { FloatingActionMenu, type FloatingAction } from '@/components/premium/floating-menu';
import { GlassButton } from '@/components/premium/glass';
import { ScreenHeader } from '@/components/premium/screen-header';
import { ActionRow } from '@/components/ui/action-row';
import { ReactionBar } from '@/components/reactions/reaction-bar';
import { useAnimateScrollView } from '@/components/reacticx/parallax-header/hooks/useAnimatedScrollView';
import { ThemedText } from '@/components/themed-text';
import { Chip, PillButton } from '@/components/ui/pill-button';
import { AppSheet } from '@/components/ui/app-sheet';
import { MaxContentWidth, Radius, Shadows, Spacing } from '@/constants/theme';
import {
  markConversationRead,
  useLiveConversations,
} from '@/hooks/use-live-conversations';
import { useReactionsMap, useToggleReaction } from '@/hooks/use-reactions';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { useTheme } from '@/hooks/use-theme';
import { api, ApiError, collaborationApi } from '@/lib/api';
import { CANVAS_WORLD, FRAME_H, FRAME_W } from '@/lib/canvas-geometry';
import { prepareImageForUpload } from '@/lib/image-upload';
import { track } from '@/lib/analytics';
import { hapticFeedback } from '@/lib/haptics';
import { useAuthStore } from '@/lib/auth-store';
import {
  addSection,
  applyBoardChange,
  moveItemToSection,
  normalizeBoard,
  removeItem as removeItemFromBoard,
  removeSection as removeSectionInBoard,
  reorderSectionItems,
  reorderSections as reorderSectionsInBoard,
  setItemGeometry,
  setSectionFrame,
  upsertItem,
} from '@/lib/board-cache';
import {
  dayLabel,
  expenseTotals,
  formatMoney,
  formatRange,
  mapsUrl,
  sectionDate,
  sectionDateValue,
  TYPE_META,
} from '@/lib/board-display';
import {
  itemMetadata,
  type BoardChangeEvent,
  type BoardCursor,
  type BoardDetail,
  type BoardItem,
  type BoardItemType,
  type BoardPresenceEvent,
  type BoardSection,
  type BoardSectionFrame,
  type CanvasNodePatch,
} from '@/lib/board-types';
import { queryKeys } from '@/lib/query-keys';
import type { CatalogPlace, ConversationSummary, ReactionSummary } from '@/lib/types';
import { getBoardSocket } from '@/lib/socket';
import { useToastStore } from '@/lib/toast-store';

// ── Add / rename section modal ────────────────────────────────────────────

function AddSectionModal({
  visible,
  onClose,
  onAdd,
  initialTitle = '',
  heading = 'New day',
}: {
  visible: boolean;
  onClose: () => void;
  onAdd: (title: string) => void;
  initialTitle?: string;
  heading?: string;
}) {
  const theme = useTheme();
  const [title, setTitle] = useState(initialTitle);

  const handleAdd = () => {
    if (title.trim()) {
      onAdd(title.trim());
      setTitle('');
      onClose();
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade">
      <Pressable style={styles.modalOverlay} onPress={onClose}>
        <Pressable style={[styles.modalCard, { backgroundColor: theme.background }]} onPress={(e) => e.stopPropagation()}>
          <ThemedText type="subtitle" style={styles.modalTitle}>
            {heading}
          </ThemedText>
          <ThemedInput
            style={[
              styles.input,
              { backgroundColor: theme.backgroundElement, borderColor: theme.borderSubtle, color: theme.text },
            ]}
            placeholder="Section title"
            placeholderTextColor={theme.textSecondary}
            value={title}
            onChangeText={setTitle}
            autoFocus
          />
          <View style={styles.modalActions}>
            <Pressable onPress={onClose} style={styles.modalCancelBtn}>
              <ThemedText type="small" themeColor="textSecondary">Cancel</ThemedText>
            </Pressable>
            <Pressable onPress={handleAdd} style={[styles.modalPrimaryBtn, { backgroundColor: theme.primary }]}>
              <ThemedText type="smallBold" style={{ color: theme.onPrimary }}>Add</ThemedText>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

// ── Day colour picker ─────────────────────────────────────────────────────

const DAY_COLORS = ['#E86A4C', '#E8B34C', '#4C9A6A', '#4C7FE8', '#8C6AE8', '#D95C8A'];

/** A collaborator's cursor disappears when it has not moved for this long. */
const CURSOR_TTL_MS = 5000;

function SectionColorModal({
  section,
  onClose,
  onPick,
}: {
  section: BoardSection;
  onClose: () => void;
  onPick: (color: string) => void;
}) {
  const theme = useTheme();
  return (
    <Modal visible transparent animationType="fade">
      <Pressable style={styles.modalOverlay} onPress={onClose}>
        <Pressable
          style={[styles.modalCard, { backgroundColor: theme.background }]}
          onPress={(e) => e.stopPropagation()}
        >
          <ThemedText type="subtitle">Day colour</ThemedText>
          <View style={styles.swatchRow}>
            {DAY_COLORS.map((color) => (
              <Pressable
                key={color}
                onPress={() => onPick(color)}
                accessibilityLabel={`Set day colour ${color}`}
                style={[
                  styles.swatch,
                  { backgroundColor: color },
                  section.color === color && {
                    borderColor: theme.text,
                    borderWidth: 3,
                  },
                ]}
              />
            ))}
            <Pressable
              onPress={() => onPick('')}
              accessibilityLabel="Clear day colour"
              style={[
                styles.swatch,
                {
                  backgroundColor: theme.backgroundElement,
                  borderColor: theme.borderSubtle,
                },
              ]}
            >
              <Ionicons name="close" size={16} color={theme.textSecondary} />
            </Pressable>
          </View>
          <View style={styles.modalActions}>
            <Pressable onPress={onClose} style={styles.modalCancelBtn}>
              <ThemedText type="small" themeColor="textSecondary">
                Cancel
              </ThemedText>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

// ── Segmented tab bar ─────────────────────────────────────────────────────

type TabKey = 'itinerary' | 'canvas' | 'places' | 'map';

function SegmentedTabs({
  value,
  onChange,
  counts,
  showCanvas,
}: {
  value: TabKey;
  onChange: (k: TabKey) => void;
  counts: { places: number };
  showCanvas: boolean;
}) {
  const theme = useTheme();
  const tabs: { key: TabKey; label: string }[] = [
    { key: 'itinerary', label: 'Itinerary' },
    ...(showCanvas ? [{ key: 'canvas' as const, label: 'Canvas' }] : []),
    { key: 'places', label: `Places (${counts.places})` },
    { key: 'map', label: 'Map' },
  ];
  return (
    <View style={[styles.segment, { backgroundColor: theme.backgroundElement }]}>
      {tabs.map((tab) => {
        const active = tab.key === value;
        return (
          <Pressable
            key={tab.key}
            onPress={() => onChange(tab.key)}
            style={[styles.segmentItem, active && { backgroundColor: theme.surfaceCard, ...Shadows.card }]}
          >
            <ThemedText
              type="smallBold"
              themeColor={active ? 'text' : 'textSecondary'}
            >
              {tab.label}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

// ── Main board detail screen ───────────────────────────────────────────────

/** One row of the single itinerary list: a day header or a stop. */
/** `?day=N` → a single-day filter (null = show every day). */
function parseDayParam(dayParam: string | undefined): number | null {
  const parsed = Number(dayParam);
  return dayParam != null && Number.isInteger(parsed) && parsed >= 0 ? parsed : null;
}

type EditorRow =
  | { kind: 'day'; key: string; section: BoardSection; index: number }
  | { kind: 'item'; key: string; item: BoardItem; sectionId: string; isLast: boolean };

export { ErrorBoundary } from 'expo-router';

export default function BoardDetailScreen() {
  const showToast = useToastStore((s) => s.showToast);
  const theme = useTheme();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const [coverScroll, coverOnScroll, coverScale, , coverShift] = useAnimateScrollView(Math.min(width, MaxContentWidth) * 0.75, reducedMotion);
  const queryClient = useQueryClient();
  const viewer = useAuthStore((state) => state.user);
  const { id, day: dayParam, entry, workspace } = useLocalSearchParams<{
    id: string;
    day?: string;
    entry?: 'editor';
    workspace?: 'board' | 'itinerary' | 'budget' | 'map';
  }>();

  const query = useQuery({
    queryKey: queryKeys.board(id),
    queryFn: () => api.getBoard(id ?? ''),
    enabled: Boolean(id),
  });

  /** Boards the viewer can save a stop into (features.md §4). */
  const myBoardsQuery = useQuery({
    queryKey: queryKeys.boards.mine(),
    queryFn: api.getMyBoards,
  });

  // One view event per board open (EDITOR_V2_PLAN.md Phase 5 — analytics).
  useEffect(() => {
    if (!id) return;
    track('viewBoard', { boardId: id });
  }, [id]);

  const [joined, setJoined] = useState(false);
  const [editors, setEditors] = useState<string[]>([]);
  /** Live collaborator pointers on the canvas (EDITOR_V2_PLAN.md Phase 3.4). */
  const [cursors, setCursors] = useState<BoardCursor[]>([]);
  const [deleted, setDeleted] = useState(false);
  const [showAddSection, setShowAddSection] = useState(false);
  /** Where a new day goes: null = append, otherwise insert after this index. */
  const [insertAfter, setInsertAfter] = useState<number | null>(null);
  /** Collapsed day ids — a long itinerary stays readable on a phone. */
  const [collapsedSections, setCollapsedSections] = useState<Set<string>>(
    new Set(),
  );
  const [colorSection, setColorSection] = useState<BoardSection | null>(null);
  const [tab, setTab] = useState<TabKey>('itinerary');
  const [travelTab, setTravelTab] = useState<TravelTab>(workspace ?? 'board');
  const [visitId, setVisitId] = useState<string | null>(null);
  const [mapFocus, setMapFocus] = useState<string | null>(null);
  const movingVisit = useRef(false);
  // Day selector (image-3 style): null = all days, otherwise a single day.
  // `?day=N` (from the board map) opens the board on that day.
  const [dayFilter, setDayFilter] = useState<number | string | null>(() => parseDayParam(dayParam));
  const [workspaceOpen, setWorkspaceOpen] = useState(false);
  const [showOverview, setShowOverview] = useState(() => entry !== 'editor' && dayParam === undefined);
  const [showCoverCredit, setShowCoverCredit] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  // A fresh `?day=N` (from the board map) retargets the filter. Adjusting during
  // render is atomic for that navigation, where an effect would render the
  // previous day first.
  const [lastDayParam, setLastDayParam] = useState(dayParam);
  if (dayParam !== lastDayParam) {
    setLastDayParam(dayParam);
    setDayFilter(parseDayParam(dayParam));
  }
  const [itemModal, setItemModal] = useState<
    | {
        mode: 'create';
        sectionId: string | null;
        /** Preselected type when opened from the canvas radial menu. */
        type?: BoardItemType;
        /** Canvas spot for a create (FREEFORM boards). */
        canvasPoint?: { x: number; y: number };
      }
    | { mode: 'edit'; sectionId: string; item: BoardItem }
    | null
  >(null);
  const [placePicker, setPlacePicker] = useState<
    { kind: 'catalog'; dayId: string | null } | { kind: 'recommended'; place: CatalogPlace } | null
  >(null);
  const [placeSave, setPlaceSave] = useState<{ dayId: string | null; placeId: string } | null>(null);
  const [placeAddError, setPlaceAddError] = useState<string>();
  const addingPlace = useRef(false);
  const [showMembers, setShowMembers] = useState(false);
  const [showChecklists, setShowChecklists] = useState(false);
  const [showAnnouncements, setShowAnnouncements] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const [notePlace, setNotePlace] = useState<BoardItem | null>(null);
  const [showTripOptions, setShowTripOptions] = useState(false);
  const [sharing, setSharing] = useState(false);
  /** Multi-select of stops for bulk move/copy/delete (EDITOR_V2_PLAN.md Phase 4.4). */
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [chatOpening, setChatOpening] = useState(false);
  const [creatorChatOpening, setCreatorChatOpening] = useState(false);
  const [renameSection, setRenameSection] = useState<{ id: string; title: string } | null>(null);
  const [actionItem, setActionItem] = useState<BoardItem | null>(null);
  /** Budget breakdown sheet (EDITOR_V2_PLAN.md Phase 4.1). */
  const [budgetOpen, setBudgetOpen] = useState(false);
  /** Day that is about to be copied into another board (Phase 4.2). */
  const [copyDaySection, setCopyDaySection] = useState<BoardSection | null>(null);
  const [copyingToBoard, setCopyingToBoard] = useState<string | null>(null);

  // The query cache is the only client copy of the board (no shadow `live`
  // state): optimistic edits and socket events patch the same object.
  const board = query.data;
  const boardKey = useMemo(() => queryKeys.board(id), [id]);

  const canEdit = canEditBoard(board);
  const isAdmin = board?.role === 'OWNER';
  const editingItinerary = workspaceOpen && canEdit && !deleted;
  const showTravel = Boolean(board && !deleted && !showOverview && !workspaceOpen && dayParam === undefined);
  const canReturnToOverview = showTravel && entry !== 'editor';
  const goBack = () => {
    if (canReturnToOverview) setShowOverview(true);
    else if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/boards');
  };
  useFocusEffect(useCallback(() => {
    if (!canReturnToOverview) return;
    const handler = BackHandler.addEventListener('hardwareBackPress', () => {
      setShowOverview(true);
      return true;
    });
    return () => handler.remove();
  }, [canReturnToOverview]));
  const showBoardGrid = canEdit && !showOverview && !workspaceOpen && !deleted && tab === 'itinerary';
  if (board && dayParam === lastDayParam && typeof dayFilter === 'number') {
    setDayFilter(board.sections[dayFilter]?.id ?? null);
  }
  const activeDay = board?.sections.find((section) => section.id === dayFilter);
  const gridDay = activeDay ?? board?.sections[0];
  const placeDay = placePicker?.kind === 'catalog' ? board?.sections.find((section) => section.id === placePicker.dayId) : undefined;
  const visit = board?.sections.flatMap((section) => section.items).find((item) => item.id === visitId);
  const destination = board?.destination?.trim().slice(0, 120);
  const recommendations = useQuery({
    queryKey: ['catalog', 'board-recommendations', destination],
    queryFn: async ({ signal }) => (await api.getCatalogPlaces({ q: destination, limit: 12, providerFallback: true }, signal)).items,
    staleTime: 0,
    gcTime: 0,
    enabled: Boolean(showBoardGrid && gridDay),
  });

  const patchBoard = (update: (current: BoardDetail) => BoardDetail) => {
    queryClient.setQueryData<BoardDetail>(boardKey, (current) =>
      current ? update(current) : current,
    );
  };

  /** Surface an error and let the next fetch heal the optimistic patch. */
  const rollback = (message: string) => {
    showToast(message, 'error');
    void queryClient.invalidateQueries({ queryKey: boardKey });
  };

  // Members feed both the hero avatar stack and the members modal (shared key).
  const membersQuery = useQuery({
    queryKey: queryKeys.boardMembers(id),
    queryFn: () => api.getBoardMembers(id ?? ''),
    // Do not request members for a missing/deleted board. The board detail
    // query is the source of access truth and prevents a second 404 in cache.
    enabled:
      Boolean(id) &&
      Boolean(board?.role) &&
      !(query.error instanceof ApiError && query.error.status === 404),
  });
  const members = useMemo(() => membersQuery.data ?? [], [membersQuery.data]);

  /** Display name of a collaborator (for the live cursor label). */
  const memberName = useCallback(
    (userId: string): string | null => {
      const member = members.find((entry) => entry.userId === userId);
      return member?.user.name ?? null;
    },
    [members],
  );

  // Trip room unread: the board conversation lives in the shared conversation
  // list, which the live hook keeps current while this screen is open.
  const memberViewerId = board?.role ? viewer?.id : undefined;
  useLiveConversations(memberViewerId);
  const conversationsQuery = useQuery({
    queryKey: queryKeys.conversations(),
    queryFn: api.getConversations,
    enabled: Boolean(memberViewerId),
  });
  const boardChatUnread =
    conversationsQuery.data?.find(
      (conv) => conv.type === 'BOARD' && conv.boardId === id,
    )?.unreadCount ?? 0;

  const mappedItems =
    board?.sections.flatMap((section) => section.items.filter((i) => i.lat != null && i.lng != null)) ?? [];
  const allItems = useMemo(
    () => board?.sections.flatMap((section) => section.items) ?? [],
    [board],
  );
  const allItemIds = useMemo(() => allItems.map((item) => item.id), [allItems]);
  /** Budget roll-up of the whole trip (EDITOR_V2_PLAN.md Phase 4.1). */
  const tripExpenses = useMemo(() => expenseTotals(allItems), [allItems]);
  const itemReactionsQuery = useReactionsMap('ITEM', allItemIds);
  const itemReactions = itemReactionsQuery.data ?? {};
  const boardReactionsQuery = useReactionsMap('BOARD', board ? [board.id] : []);
  const boardReactions = boardReactionsQuery.data ?? {};
  const toggleItemReaction = useToggleReaction('ITEM');
  const toggleBoardReaction = useToggleReaction('BOARD');

  const [likeOverride, setLikeOverride] = useState<{ liked: boolean; count: number } | null>(null);
  const [saveOverride, setSaveOverride] = useState<{ saved: boolean; count: number } | null>(null);

  const liked = likeOverride?.liked ?? board?.liked ?? false;
  const likeCount = likeOverride?.count ?? board?.likeCount ?? 0;
  const saved = saveOverride?.saved ?? board?.saved ?? false;
  const saveCount = saveOverride?.count ?? board?.saveCount ?? 0;

  const likeMutation = useMutation({
    mutationFn: (boardId: string) => api.toggleBoardLike(boardId),
    onSettled: async () => {
      setLikeOverride(null);
      await queryClient.invalidateQueries({ queryKey: queryKeys.board(id) });
    },
  });
  const likePending = likeMutation.isPending;

  const saveMutation = useMutation({
    mutationFn: (boardId: string) => api.toggleBoardSave(boardId),
    onSettled: async () => {
      setSaveOverride(null);
      await queryClient.invalidateQueries({ queryKey: queryKeys.board(id) });
    },
  });
  const savePending = saveMutation.isPending;

  const copyMutation = useMutation({
    mutationFn: (boardId: string) => api.copyBoard(boardId),
    onSuccess: (copy) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.boards.all() });
      router.push(`/board/${copy.id}`);
    },
    onError: (err) => {
      if (err instanceof ApiError && err.status === 401) {
        router.push('/(auth)/sign-in');
        return;
      }
      Alert.alert(
        UI_MESSAGES.BOARDS.COPY_FAILED,
        err instanceof ApiError ? err.message : UI_MESSAGES.COMMON.GENERIC_ERROR,
      );
    },
  });
  const copyPending = copyMutation.isPending;

  const handleCopy = () => {
    if (!board || copyPending) return;
    copyMutation.mutate(board.id);
  };

  const completion = useMutation({
    mutationFn: (boardId: string) => collaborationApi.completeBoard(boardId),
    onSuccess: ({ completedAt }) => {
      patchBoard((current) => ({ ...current, completedAt }));
      setShowTripOptions(false);
      setWorkspaceOpen(false);
      setSelectMode(false);
      void queryClient.invalidateQueries({ queryKey: boardKey });
      void queryClient.invalidateQueries({ queryKey: queryKeys.boards.mine() });
    },
    onError: (error) => rollback(error.message),
  });

  const handleCompleteBoard = () => {
    if (!board || !isAdmin || board.completedAt || completion.isPending) return;
    Alert.alert('Complete this trip?', 'The board, itinerary and budget become read-only. Travelers can still chat or duplicate the board.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Complete trip', onPress: () => completion.mutate(board.id) },
    ]);
  };

  const handleLike = () => {
    if (!board || likePending) return;
    const next = !liked;
    setLikeOverride({ liked: next, count: Math.max(0, likeCount + (next ? 1 : -1)) });
    likeMutation.mutate(board.id);
  };

  const handleSave = () => {
    if (!board || savePending) return;
    const next = !saved;
    setSaveOverride({ saved: next, count: Math.max(0, saveCount + (next ? 1 : -1)) });
    saveMutation.mutate(board.id);
  };

  const handleShare = () => {
    if (!board) return;
    setSharing(true);
    track('clickShareBoard', { boardId: board.id });
  };

  const handleDeleteBoard = () => {
    if (!board || !isAdmin) return;
    Alert.alert('Delete board', `Delete "${board.title}"? This cannot be undone.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.deleteBoard(board.id);
            router.back();
          } catch (err) {
            showToast(
              err instanceof ApiError
                ? err.message
                : UI_MESSAGES.BOARDS.DELETE_FAILED,
              'error',
            );
          }
        },
      },
    ]);
  };

  /** Tick a checklist row in place; the cache updates before the PATCH. */
  const handleToggleChecklist = (item: BoardItem, entryId: string) => {
    const meta = itemMetadata(item, 'CHECKLIST');
    if (!meta || !board) return;
    const nextMeta = {
      ...meta,
      items: meta.items.map((entry) =>
        entry.id === entryId ? { ...entry, done: !entry.done } : entry,
      ),
    };
    patchBoard((current) => upsertItem(current, { ...item, metadata: nextMeta }));
    api
      .updateItem(board.id, item.sectionId, item.id, { metadata: nextMeta })
      .catch((err: Error) => {
        patchBoard((current) => upsertItem(current, item));
        showToast(
          err instanceof ApiError ? err.message : UI_MESSAGES.BOARDS.SAVE_ITEM_FAILED,
          'error',
        );
      });
  };

  /**
   * Append a day, or insert one after `insertAfter` (Phase 4.2 "insert day
   * before/after"). The API updates the order and inserts the day together.
   */
  const handleAddSection = async (title: string) => {
    if (!board) return;
    const at =
      insertAfter === null
        ? undefined
        : Math.min(insertAfter + 1, board.sections.length);
    try {
      const section = await api.createSection(board.id, title, at);
      setDayFilter(section.id);
      await queryClient.invalidateQueries({ queryKey: boardKey });
    } catch (err) {
      rollback(
        err instanceof ApiError ? err.message : UI_MESSAGES.BOARDS.SAVE_FAILED,
      );
    } finally {
      setInsertAfter(null);
    }
  };

  /** Tint a day header (`#RRGGBB`), or clear it with an empty value. */
  const handleSectionColor = async (section: BoardSection, color: string) => {
    if (!board) return;
    setColorSection(null);
    patchBoard((current) =>
      normalizeBoard({
        ...current,
        sections: current.sections.map((row) =>
          row.id === section.id ? { ...row, color: color || null } : row,
        ),
      }),
    );
    try {
      await api.updateSection(board.id, section.id, { color });
      track('clickChangeColorIconButton', { sectionId: section.id });
    } catch (err) {
      rollback(
        err instanceof ApiError ? err.message : UI_MESSAGES.BOARDS.SAVE_FAILED,
      );
    }
  };

  const toggleSectionCollapsed = (sectionId: string) => {
    track('clickCollapseDay', { sectionId });
    setCollapsedSections((current) => {
      const next = new Set(current);
      if (next.has(sectionId)) next.delete(sectionId);
      else next.add(sectionId);
      return next;
    });
  };

  const handleOpenChat = async () => {
    if (!board || chatOpening) return;
    setChatOpening(true);
    try {
      const conv = await api.getBoardConversation(board.id);
      // Reading here clears the badge immediately; the chat screen confirms it
      // server-side and broadcasts the read to the other members.
      queryClient.setQueryData<ConversationSummary[]>(
        queryKeys.conversations(),
        (current) =>
          current ? markConversationRead(current, conv.id) : current,
      );
      router.push(`/chat/${conv.id}`);
      track('clickOpenTripRoom', { boardId: board.id });
    } catch (err) {
      showToast(
        err instanceof ApiError
          ? err.message
          : UI_MESSAGES.COMMON.GENERIC_ERROR,
        'error',
      );
    } finally {
      setChatOpening(false);
    }
  };

  /** Open the catalog page for a place stop (same destination as the stop menu). */
  const openPlaceDetails = (item: BoardItem) => {
    if (!board || !item.placeId || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(item.placeId)) return;
    const date = sectionDateValue(board.startDate, board.sections.findIndex((section) => section.id === item.sectionId)) ?? item.date?.slice(0, 10);
    router.push({ pathname: '/catalog', params: { place: item.placeId, ...(date ? { date } : {}) } });
  };

  const handleMessageCreator = async () => {
    if (!board || !viewer || board.owner.id === viewer.id || creatorChatOpening) return;
    setCreatorChatOpening(true);
    try {
      const conversation = await api.createDirectConversation(board.owner.id);
      await queryClient.invalidateQueries({ queryKey: queryKeys.conversations() });
      router.push(`/chat/${conversation.id}`);
    } catch (err) {
      showToast(
        err instanceof ApiError ? err.message : UI_MESSAGES.COMMON.GENERIC_ERROR,
        'error',
      );
    } finally {
      setCreatorChatOpening(false);
    }
  };

  const handleRenameSection = async (title: string) => {
    if (!board || !renameSection || !title.trim()) return;
    const sectionId = renameSection.id;
    const nextTitle = title.trim();
    setRenameSection(null);
    patchBoard((current) => ({
      ...current,
      sections: current.sections.map((section) =>
        section.id === sectionId ? { ...section, title: nextTitle } : section,
      ),
    }));
    try {
      await api.updateSection(board.id, sectionId, { title: nextTitle });
      track('clickRenameDay', { sectionId });
    } catch (err) {
      rollback(
        err instanceof ApiError ? err.message : UI_MESSAGES.BOARDS.SAVE_FAILED,
      );
    }
  };

  /**
   * Duplicates a day with all of its stops (EDITOR_V2_PLAN.md Phase 4.2).
   * The board is refetched afterwards so the copied stops land in the right
   * order on every day.
   */
  const handleDuplicateSection = async (sectionId: string) => {
    if (!board) return;
    try {
      await api.duplicateSection(board.id, sectionId);
      await queryClient.invalidateQueries({ queryKey: queryKeys.board(board.id) });
      track('clickDuplicateDay', { sectionId });
      showToast(UI_MESSAGES.BOARDS.DAY_DUPLICATED, 'success');
    } catch (err) {
      rollback(
        err instanceof ApiError
          ? err.message
          : UI_MESSAGES.BOARDS.DUPLICATE_DAY_FAILED,
      );
    }
  };

  /**
   * Copies a day with all of its stops into another board (the source board
   * keeps the day) — EDITOR_V2_PLAN.md Phase 4.2.
   */
  const handleCopyDayToBoard = async (targetBoardId: string) => {
    if (!board || !copyDaySection) return;
    setCopyingToBoard(targetBoardId);
    try {
      await api.copySectionToBoard(board.id, copyDaySection.id, targetBoardId);
      await queryClient.invalidateQueries({ queryKey: queryKeys.boards.mine() });
      const target = (myBoardsQuery.data ?? []).find((b) => b.id === targetBoardId);
      setCopyDaySection(null);
      showToast(
        UI_MESSAGES.BOARDS.DAY_COPIED(target?.title ?? ''),
        'success',
      );
    } catch (err) {
      showToast(
        err instanceof ApiError
          ? err.message
          : UI_MESSAGES.BOARDS.COPY_DAY_FAILED,
        'error',
      );
    } finally {
      setCopyingToBoard(null);
    }
  };

  const handleDeleteSection = (sectionId: string) => {
    if (!board) return;
    Alert.alert('Delete day', 'Delete this day and all of its stops?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          const boardId = board.id;
          patchBoard((current) => removeSectionInBoard(current, sectionId));
          setDayFilter((current) => current === sectionId ? null : current);
          try {
            await api.deleteSection(boardId, sectionId);
            track('clickDeleteDay', { sectionId });
          } catch (err) {
            rollback(
              err instanceof ApiError
                ? err.message
                : UI_MESSAGES.BOARDS.DELETE_FAILED,
            );
          }
        },
      },
    ]);
  };

  /** Persist section ordering — drag end and the up/down controls share it. */
  const handleReorderSections = async (orderedSectionIds: string[]) => {
    if (!board) return;
    patchBoard((current) => reorderSectionsInBoard(current, orderedSectionIds));
    try {
      await api.reorderSections(board.id, orderedSectionIds);
      track('clickRearrangeSections', { count: orderedSectionIds.length });
    } catch (err) {
      rollback(
        err instanceof ApiError ? err.message : UI_MESSAGES.BOARDS.SAVE_FAILED,
      );
    }
  };

  const handleMoveSection = (sectionId: string, direction: -1 | 1) => {
    if (!board) return;
    const ids = board.sections.map((s) => s.id);
    const index = ids.indexOf(sectionId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target]!, ids[index]!];
    void handleReorderSections(ids);
  };

  /** Persist a section's ordering — drag end and the up/down controls share it. */
  const handleReorderItems = async (
    sectionId: string,
    orderedItemIds: string[],
  ) => {
    if (!board) return;
    patchBoard((current) =>
      reorderSectionItems(current, sectionId, orderedItemIds),
    );
    try {
      await api.reorderItems(board.id, sectionId, orderedItemIds);
    } catch (err) {
      rollback(
        err instanceof ApiError ? err.message : UI_MESSAGES.BOARDS.SAVE_FAILED,
      );
    }
  };

  /** Cross-day move from the action sheet or a drag across a day header. */
  const handleMoveItemToDay = async (
    item: BoardItem,
    toSectionId: string,
    position?: number,
  ) => {
    if (!board) return;
    const target = board.sections.find((section) => section.id === toSectionId);
    if (!target || target.id === item.sectionId) return;
    const slot = position ?? target.items.length;
    patchBoard((current) =>
      moveItemToSection(current, item.id, toSectionId, slot),
    );
    try {
      await api.moveItem(board.id, item.id, toSectionId, slot);
      track('clickMenuMoveBlock', { itemId: item.id, sectionId: toSectionId });
    } catch (err) {
      rollback(
        err instanceof ApiError ? err.message : UI_MESSAGES.BOARDS.SAVE_FAILED,
      );
    }
  };

  /** Apply the row the item modal just created/updated (no refetch). */
  const handleSavedItem = (saved: BoardItem) => {
    hapticFeedback('success');
    patchBoard((current) => upsertItem(current, saved));
    if (!board?.sections.some((section) => section.id === saved.sectionId)) void queryClient.invalidateQueries({ queryKey: boardKey });
    track('clickSaveStopChanges', { itemId: saved.id, type: saved.type });
  };

  const handleVisitPlacement = async (item: BoardItem, placement: VisitPlacement) => {
    if (!board || movingVisit.current) return false;
    movingVisit.current = true;
    const target = board.sections.find((section) => placement.sectionId ? section.id === placement.sectionId : section.isUnscheduled);
    if (target) {
      const index = target.items.filter((stop) => stop.id !== item.id).findIndex((stop) => stop.id === placement.beforeId);
      patchBoard((current) => moveItemToSection(current, item.id, target.id, index < 0 ? target.items.length : index));
    }
    try {
      await api.moveItem(board.id, item.id, { ...placement, expectedSectionId: item.sectionId, expectedPosition: item.position });
      hapticFeedback('medium');
      await queryClient.invalidateQueries({ queryKey: boardKey });
      return true;
    } catch (error) {
      rollback(error instanceof ApiError ? error.message : UI_MESSAGES.BOARDS.SAVE_FAILED);
      return false;
    } finally { movingVisit.current = false; }
  };

  /**
   * Home for a canvas insert: the day frame under the point, else the first
   * day, else a day created on demand — every item needs a section.
   */
  const resolveCanvasSection = async (
    sectionId: string | null,
  ): Promise<string | null> => {
    if (!board) return null;
    if (sectionId) return sectionId;
    if (board.sections[0]) return board.sections[0].id;
    try {
      const created = await api.createSection(
        board.id,
        board.boardType === 'ITINERARY'
          ? UI_MESSAGES.BOARDS.CANVAS_FIRST_DAY
          : UI_MESSAGES.BOARDS.CANVAS_FIRST_SECTION,
      );
      patchBoard((current) => addSection(current, { ...created, items: [] }));
      return created.id;
    } catch (err) {
      showToast(
        err instanceof ApiError
          ? err.message
          : UI_MESSAGES.BOARDS.CANVAS_INSERT_FAILED,
        'error',
      );
      return null;
    }
  };

  /** Radial menu → Place / Note: the shared item form, preset and positioned. */
  const handleAddCanvasItem = async (
    type: 'PLACE' | 'NOTE',
    point: CanvasInsertPoint,
  ) => {
    if (!board) return;
    const sectionId = await resolveCanvasSection(point.sectionId);
    if (!sectionId) return;
    setItemModal({
      mode: 'create',
      sectionId,
      type,
      canvasPoint: { x: point.x, y: point.y },
    });
  };

  /** Radial menu → Image: pick, downscale, upload, then place the card. */
  const handleAddCanvasImage = async (point: CanvasInsertPoint) => {
    if (!board) return;
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        showToast(UI_MESSAGES.BOARDS.CANVAS_IMAGE_DENIED, 'error');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.8,
      });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      const prepared = await prepareImageForUpload(asset);
      const { url } = await api.uploadImage({
        uri: prepared.uri,
        name: asset.fileName ?? 'canvas.jpg',
        type: asset.mimeType ?? 'image/jpeg',
      });
      const sectionId = await resolveCanvasSection(point.sectionId);
      if (!sectionId) return;
      const created = await api.createItem(board.id, sectionId, {
        type: 'IMAGE',
        title: UI_MESSAGES.BOARDS.CANVAS_IMAGE_TITLE,
        imageUrl: url,
        canvasX: point.x,
        canvasY: point.y,
      });
      patchBoard((current) => upsertItem(current, created));
      showToast(UI_MESSAGES.BOARDS.CANVAS_ADDED, 'success');
    } catch (err) {
      showToast(
        err instanceof ApiError
          ? err.message
          : UI_MESSAGES.BOARDS.CANVAS_INSERT_FAILED,
        'error',
      );
    }
  };

  /** Radial menu → Day: a new section with its frame at the tapped point. */
  const handleAddCanvasDay = async (point: CanvasInsertPoint) => {
    if (!board) return;
    try {
      const created = await api.createSection(
        board.id,
        UI_MESSAGES.BOARDS.CANVAS_DAY_TITLE(board.sections.length + 1),
      );
      const withFrame = await api.updateSectionFrame(board.id, created.id, {
        canvasX: Math.min(point.x, CANVAS_WORLD - FRAME_W),
        canvasY: Math.min(point.y, CANVAS_WORLD - FRAME_H),
        canvasW: FRAME_W,
        canvasH: FRAME_H,
      });
      patchBoard((current) => addSection(current, { ...withFrame, items: [] }));
      showToast(UI_MESSAGES.BOARDS.CANVAS_ADDED, 'success');
    } catch (err) {
      showToast(
        err instanceof ApiError
          ? err.message
          : UI_MESSAGES.BOARDS.CANVAS_INSERT_FAILED,
        'error',
      );
    }
  };

  /**
   * Canvas gesture end — every node the gesture touched is patched locally and
   * persisted in one batch request, so a multi-node move is a single write and
   * the server emits one `canvas:nodes` broadcast.
   */
  const handleCanvasNodes = async (patches: CanvasNodePatch[]) => {
    if (!board || patches.length === 0) return false;
    const bodies = patches.map((patch) => ({
      id: patch.id,
      ...(patch.x !== undefined ? { canvasX: patch.x } : {}),
      ...(patch.y !== undefined ? { canvasY: patch.y } : {}),
      ...(patch.w !== undefined ? { canvasW: patch.w } : {}),
      ...(patch.h !== undefined ? { canvasH: patch.h } : {}),
      ...(patch.rotation !== undefined ? { rotation: patch.rotation } : {}),
      ...(patch.zIndex !== undefined ? { zIndex: patch.zIndex } : {}),
    }));
    patchBoard((current) =>
      bodies.reduce(
        (next, body) => setItemGeometry(next, body.id, body),
        current,
      ),
    );
    try {
      await api.updateCanvasNodes(board.id, patches);
      track('clickCanvasMoveNode', { count: patches.length });
      return true;
    } catch (err) {
      rollback(
        err instanceof ApiError ? err.message : UI_MESSAGES.BOARDS.SAVE_FAILED,
      );
      return false;
    }
  };

  /** Day frame moved on the canvas — its stops move with it (one batch above). */
  const handleCanvasFrame = async (
    sectionId: string,
    frame: BoardSectionFrame,
  ) => {
    if (!board) return;
    patchBoard((current) => setSectionFrame(current, sectionId, frame));
    try {
      await api.updateSectionFrame(board.id, sectionId, frame);
    } catch (err) {
      rollback(
        err instanceof ApiError ? err.message : UI_MESSAGES.BOARDS.SAVE_FAILED,
      );
    }
  };

  /** Duplicate a stop next to its original (canvas toolbar). */
  const handleDuplicateItem = async (item: BoardItem) => {
    if (!board) return;
    try {
      const copy = await api.createItem(board.id, item.sectionId, {
        type: item.type,
        title: `${item.title} (copy)`,
        description: item.description ?? undefined,
        imageUrl: item.imageUrl ?? undefined,
        url: item.url ?? undefined,
        placeId: item.placeId ?? undefined,
        lat: item.lat ?? undefined,
        lng: item.lng ?? undefined,
        startTime: item.startTime ?? undefined,
        position: item.position + 1,
        canvasX: item.canvasX != null ? item.canvasX + 24 : undefined,
        canvasY: item.canvasY != null ? item.canvasY + 24 : undefined,
        canvasW: item.canvasW ?? undefined,
        canvasH: item.canvasH ?? undefined,
        rotation: item.rotation,
        zIndex: item.zIndex + 1,
        metadata: item.metadata ?? undefined,
      });
      patchBoard((current) => upsertItem(current, copy));
      track('clickDuplicateStop', { itemId: copy.id });
      showToast('Stop duplicated', 'success');
    } catch (err) {
      rollback(
        err instanceof ApiError ? err.message : UI_MESSAGES.BOARDS.SAVE_FAILED,
      );
    }
  };

  const handleDeleteItem = (item: BoardItem) => {
    if (!board) return;
    Alert.alert('Delete stop', `Delete "${item.title}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          const boardId = board.id;
          patchBoard((current) => removeItemFromBoard(current, item.id));
          try {
            await api.deleteItem(boardId, item.sectionId, item.id);
            track('clickDeleteStop', { itemId: item.id });
          } catch (err) {
            rollback(
              err instanceof ApiError
                ? err.message
                : UI_MESSAGES.BOARDS.DELETE_FAILED,
            );
          }
        },
      },
    ]);
  };

  const handleMoveItem = (sectionId: string, itemId: string, direction: -1 | 1) => {
    if (!board) return;
    const section = board.sections.find((s) => s.id === sectionId);
    if (!section) return;
    const ids = section.items.map((i) => i.id);
    const index = ids.indexOf(itemId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target]!, ids[index]!];
    void handleReorderItems(sectionId, ids);
  };

  const openPlaceSheet = (sectionId?: string) => {
    if (!board || !canEdit || placeSave) return;
    track('clickAddStop');
    if (!sectionId) {
      setShowAddSection(true);
      return;
    }
    setCollapsedSections((current) => {
      if (!current.has(sectionId)) return current;
      const next = new Set(current);
      next.delete(sectionId);
      return next;
    });
    setPlaceAddError(undefined);
    setPlacePicker({ kind: 'catalog', dayId: sectionId });
  };
  const handleQuickAddItem = () => openPlaceSheet(gridDay?.id);

  const addCatalogPlace = async (section: BoardSection | null, place: CatalogPlace) => {
    if (!board || !canEdit || addingPlace.current) return;
    addingPlace.current = true;
    setPlaceSave({ dayId: section?.id ?? null, placeId: place.id });
    setPlaceAddError(undefined);
    try {
      const detail = place.providerReference ? null : await api.getCatalogPlace(place.id).catch(() => null);
      const photos = place.providerReference ? [] : await api.getCatalogPhotos(place.id).catch(() => []);
      const photo = photos.find((entry) => entry.primary || entry.publicUrl === place.primaryImageUrl);
      const saved = await api.createItem(board.id, section?.id ?? null, {
        type: 'PLACE',
        title: place.name,
        description: place.shortDescription ?? place.formattedAddress ?? undefined,
        imageUrl: photo?.publicUrl ?? undefined,
        placeId: place.id,
        placeCategory: place.category.name,
        lat: place.latitude,
        lng: place.longitude,
        metadata: boardPlaceMetadata(place.formattedAddress ?? '', detail?.tags?.join(', ') ?? ''),
        visit: {
          city: place.city.name, country: place.country?.name ?? null,
          providerAttribution: place.attribution?.join(', ') ?? null,
          openingHours: detail?.openingHours ?? null,
          photoCredit: photo ? { attribution: photo.attribution, sourceUrl: photo.sourceUrl, licenseUrl: photo.licenseUrl } : null,
        },
      });
      handleSavedItem(saved);
      setDayFilter(section?.id ?? null);
      setPlacePicker(null);
      showToast(UI_MESSAGES.BOARDS.MAP_PLACE_ADDED, 'success');
    } catch (error) {
      const message = error instanceof ApiError ? error.message : UI_MESSAGES.BOARDS.SAVE_ITEM_FAILED;
      setPlaceAddError(message);
    } finally {
      addingPlace.current = false;
      setPlaceSave(null);
    }
  };

  /** Toggle one stop in the multi-select set. */
  const toggleSelect = useCallback((item: BoardItem) => {
    if (selectedIds.size >= 50 && !selectedIds.has(item.id)) {
      showToast(UI_MESSAGES.BOARDS.BATCH_SELECTION_LIMIT, 'error');
      return;
    }
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(item.id)) next.delete(item.id);
      else if (next.size < 50) next.add(item.id);
      return next;
    });
  }, [selectedIds, showToast]);

  /**
   * Copy a stop into one of my boards (features.md §4 — "Save an individual
   * item into one of my boards"). The original board keeps the stop.
   */
  const handleSaveStopToBoard = useCallback(
    async (item: BoardItem, boardId: string) => {
      try {
        await api.saveItemToBoard(item.id, boardId);
        await queryClient.invalidateQueries({ queryKey: queryKeys.boards.mine() });
        await queryClient.invalidateQueries({ queryKey: queryKeys.board(boardId) });
        const target = (myBoardsQuery.data ?? []).find((b) => b.id === boardId);
        track('clickSaveToBoard', { itemId: item.id, boardId });
        showToast(
          UI_MESSAGES.BOARDS.STOP_SAVED(target?.title ?? ''),
          'success',
        );
      } catch {
        showToast(UI_MESSAGES.BOARDS.SAVE_STOP_FAILED, 'error');
      }
    },
    [queryClient, myBoardsQuery.data, showToast],
  );

  /**
   * Publish this user's pointer while dragging a card on the canvas. The
   * gateway throttles the relay; clients drop stale cursors.
   */
  const handleCursorMove = useCallback(
    (cursor: { x: number; y: number; nodeId: string | null }) => {
      const socket = liveRef.current?.socket;
      if (!socket || !id) return;
      socket.emit('board:cursor', {
        boardId: id,
        x: cursor.x,
        y: cursor.y,
        nodeId: cursor.nodeId,
      });
    },
    [id],
  );

  /** Leave multi-select and drop the selection. */
  const exitSelectMode = useCallback(() => {
    setSelectMode(false);
    setSelectedIds(new Set());
  }, []);

  const batchMutation = useMutation({
    mutationFn: async (operation:
      | { mode: 'move' | 'copy'; itemIds: string[]; sectionId: string }
      | { mode: 'delete'; itemIds: string[] }
    ) => {
      if (operation.mode === 'delete') {
        await api.bulkDeleteItems(id, operation.itemIds);
      } else {
        const items = operation.itemIds.map((itemId) => ({ itemId, sectionId: operation.sectionId }));
        await api.batchMoveItems(id, operation.mode === 'move' ? { moves: items } : { copies: items });
      }
    },
    onSuccess: async (_, { mode, itemIds }) => {
      await queryClient.invalidateQueries({ queryKey: boardKey });
      const events = { move: 'clickBatchMoveStops', copy: 'clickBatchCopyStops', delete: 'clickBatchDeleteStops' } as const;
      track(events[mode], { count: itemIds.length });
      exitSelectMode();
    },
    onError: (_, { mode }) => {
      const messages = {
        move: UI_MESSAGES.BOARDS.BATCH_MOVE_FAILED,
        copy: UI_MESSAGES.BOARDS.BATCH_COPY_FAILED,
        delete: UI_MESSAGES.BOARDS.BATCH_DELETE_FAILED,
      };
      showToast(messages[mode], 'error');
    },
  });

  const confirmBatchDelete = () => {
    const itemIds = [...selectedIds];
    Alert.alert(
      UI_MESSAGES.BOARDS.BATCH_DELETE_TITLE,
      UI_MESSAGES.BOARDS.BATCH_DELETE_CONFIRM(itemIds.length),
      [
        { text: UI_MESSAGES.COMMON.CANCEL, style: 'cancel' },
        {
          text: UI_MESSAGES.BOARDS.DELETE_SELECTED,
          style: 'destructive',
          onPress: () => batchMutation.mutate({ mode: 'delete', itemIds }),
        },
      ],
    );
  };

  // Realtime
  const liveRef = useRef<{ socket: Socket; handlers: { event: string; remove: () => void }[] } | null>(null);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;

    getBoardSocket()
      .then((socket) => {
        if (cancelled) return;
        const join = () => {
          socket.timeout(5000).emit('board:join', { boardId: id }, (error: Error | null, res?: { ok: boolean }) => {
            if (cancelled) return;
            const connected = !error && Boolean(res?.ok);
            setJoined(connected);
            if (connected) void queryClient.invalidateQueries({ queryKey: queryKeys.board(id) });
          });
        };
        const disconnect = () => setJoined(false);

        const onChange = (event: BoardChangeEvent) => {
          if (event.boardId !== id) return;
          if (event.type === 'checklist:changed') {
            void queryClient.invalidateQueries({ queryKey: queryKeys.boardChecklists(event.boardId) });
            return;
          }
          if (event.type === 'announcement:changed') {
            void queryClient.invalidateQueries({ queryKey: queryKeys.boardAnnouncements(event.boardId) });
            return;
          }
          if (event.type === 'note:changed') {
            void queryClient.invalidateQueries({ queryKey: queryKeys.boardNotes(event.boardId) });
            return;
          }
          if (event.type === 'budget:changed' || event.type === 'itinerary:changed') {
            if (event.type === 'budget:changed') void queryClient.invalidateQueries({ queryKey: queryKeys.boardBudget(event.boardId) });
            void queryClient.invalidateQueries({ queryKey: queryKeys.boardItinerary(event.boardId) });
            return;
          }
          if (event.type === 'board:removed') {
            setDeleted(true);
            return;
          }
          if (event.type === 'board:updated' || event.type === 'section:created') {
            void queryClient.invalidateQueries({ queryKey: queryKeys.board(event.boardId) });
            return;
          }
          if (event.type === 'items:moved' || event.type === 'items:removed' || event.type === 'item:moved') {
            // A bulk operation touches many rows at once — one refetch keeps
            // every day gapless instead of patching rows one by one.
            void queryClient.invalidateQueries({ queryKey: queryKeys.board(event.boardId) });
            return;
          }
          queryClient.setQueryData<BoardDetail>(
            queryKeys.board(event.boardId),
            (current) => (current ? applyBoardChange(current, event) : current),
          );
          if (event.type !== 'canvas:nodes') void queryClient.invalidateQueries({ queryKey: queryKeys.boardItinerary(event.boardId) });
        };
        const onPresence = (payload: BoardPresenceEvent) => {
          setEditors(payload.activeUserIds);
        };

        const onCursor = (payload: {
          boardId: string;
          userId: string;
          x: number;
          y: number;
          nodeId?: string | null;
        }) => {
          setCursors((current) => {
            const next = current.filter(
              (cursor) =>
                cursor.userId !== payload.userId &&
                Date.now() - cursor.at < CURSOR_TTL_MS,
            );
            next.push({
              userId: payload.userId,
              name: memberName(payload.userId),
              x: payload.x,
              y: payload.y,
              nodeId: payload.nodeId ?? null,
              at: Date.now(),
            });
            return next;
          });
        };

        const onReaction = (payload: {
          targetType: string;
          targetId: string;
          counts: { emoji: string; count: number }[];
        }) => {
          if (payload.targetType === 'MESSAGE') return;
          queryClient.setQueriesData<Record<string, ReactionSummary>>(
            { queryKey: queryKeys.reactions() },
            (current) =>
              current && current[payload.targetId]
                ? {
                    ...current,
                    [payload.targetId]: {
                      counts: payload.counts,
                      // Counts are shared; `mine` stays viewer-local.
                      mine: current[payload.targetId]!.mine,
                    },
                  }
                : current,
          );
        };

        socket.on('connect', join);
        socket.on('disconnect', disconnect);
        socket.on('board:change', onChange);
        socket.on('board:presence', onPresence);
        socket.on('board:cursor', onCursor);
        socket.on('reaction:changed', onReaction);
        liveRef.current = {
          socket,
          handlers: [
            { event: 'connect', remove: () => socket.off('connect', join) },
            { event: 'disconnect', remove: () => socket.off('disconnect', disconnect) },
            { event: 'board:change', remove: () => socket.off('board:change', onChange) },
            { event: 'board:presence', remove: () => socket.off('board:presence', onPresence) },
            { event: 'board:cursor', remove: () => socket.off('board:cursor', onCursor) },
            { event: 'reaction:changed', remove: () => socket.off('reaction:changed', onReaction) },
          ],
        };
        if (socket.connected) join();
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      const live2 = liveRef.current;
      liveRef.current = null;
      if (!live2) return;
      if (live2.socket.connected) live2.socket.emit('board:leave', { boardId: id });
      for (const h of live2.handlers) h.remove();
    };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const notFound = query.error instanceof ApiError && query.error.status === 404;
  const actionSection = actionItem
    ? board?.sections.find((section) => section.id === actionItem.sectionId)
    : undefined;
  const actionIndex =
    actionItem && actionSection
      ? actionSection.items.findIndex((item) => item.id === actionItem.id)
      : -1;
  const dateRange = board ? formatRange(board.startDate, board.endDate) : null;
  const startsAt = board?.startDate ? new Date(`${board.startDate.slice(0, 10)}T${board.startTime ?? '00:00'}:00`).getTime() : 0;
  // Ignore a stale filter (e.g. days were deleted while one was selected).
  const safeDayFilter = activeDay?.id ?? null;

  // Floating menu actions by permission.
  const floatActions: FloatingAction[] = !board
    ? []
    : canEdit
      ? [
          { key: 'add', icon: 'add' as const, label: 'Add stop', onPress: handleQuickAddItem },
          { key: 'day', icon: 'sunny-outline' as const, label: 'Add day', onPress: () => setShowAddSection(true) },
          {
            key: 'select',
            icon: 'checkmark-circle-outline' as const,
            label: UI_MESSAGES.BOARDS.SELECT_STOPS,
            onPress: () => {
              setTab('itinerary');
              setDayFilter(gridDay?.id ?? null);
              setWorkspaceOpen(true);
              setSelectMode(true);
            },
          },
          { key: 'members', icon: 'people-outline' as const, label: 'Members', onPress: () => setShowMembers(true) },
          { key: 'chat', icon: 'chatbubble-outline' as const, label: 'Board chat', badge: boardChatUnread, onPress: () => void handleOpenChat() },
          { key: 'edit', icon: 'create-outline' as const, label: 'Edit board', onPress: () => router.push({ pathname: '/board/edit', params: { id: board.id } }) },
          { key: 'copy', icon: 'copy-outline' as const, label: 'Duplicate board', onPress: handleCopy },
          ...(board.role === 'OWNER'
            ? [
              { key: 'complete', icon: 'checkmark-circle-outline' as const, label: 'Complete trip', onPress: handleCompleteBoard },
              { key: 'delete', icon: 'trash-outline' as const, label: 'Delete board', onPress: handleDeleteBoard, danger: true },
            ]
            : []),
        ]
      : board.role
        ? [
            { key: 'chat', icon: 'chatbubble-outline' as const, label: 'Board chat', badge: boardChatUnread, onPress: () => void handleOpenChat() },
            { key: 'members', icon: 'people-outline' as const, label: 'Members', onPress: () => setShowMembers(true) },
            { key: 'copy', icon: 'copy-outline' as const, label: 'Duplicate board', onPress: handleCopy },
            ...(isAdmin ? [{ key: 'delete', icon: 'trash-outline' as const, label: 'Delete board', onPress: handleDeleteBoard, danger: true }] : []),
            { key: 'save', icon: saved ? 'bookmark' : 'bookmark-outline' as const, label: saved ? 'Unsave' : 'Save', onPress: handleSave },
          ]
        : [
            { key: 'copy', icon: 'copy-outline' as const, label: copyPending ? '…' : 'Copy board', onPress: handleCopy },
            { key: 'save', icon: saved ? 'bookmark' : 'bookmark-outline' as const, label: saved ? 'Unsave' : 'Save', onPress: handleSave },
            { key: 'share', icon: 'share-outline' as const, label: 'Share', onPress: () => void handleShare() },
          ];

  if (board?.boardType === 'ITINERARY' && board.sections.length) {
    floatActions.unshift({
      key: 'journal',
      icon: 'book-outline',
      label: 'Trip journal',
      onPress: () => router.push({
        pathname: '/board/[id]/journal',
        params: { id: board.id, ...(gridDay ? { day: gridDay.id } : {}) },
      }),
    });
  }

  if (viewer && board?.visibility === 'PUBLIC' && board.owner.id !== viewer.id) {
    floatActions.push({
      key: 'report',
      icon: 'flag-outline',
      label: UI_MESSAGES.REPORTS.TITLE,
      onPress: () => setReportOpen(true),
    });
  }

  const editorRows: EditorRow[] = useMemo(
    () =>
      !board
        ? []
        : board.sections
            .map((section, index) => ({ section, index }))
            .filter(({ section }) => safeDayFilter === null || section.id === safeDayFilter)
            .flatMap(({ section, index }) => {
              const rows: EditorRow[] = [
                { kind: 'day', key: `day-${section.id}`, section, index },
              ];
              // A collapsed day contributes only its header to the drag list.
              if (collapsedSections.has(section.id)) return rows;
              rows.push(
                ...section.items.map((item, itemIndex) => ({
                  kind: 'item' as const,
                  key: item.id,
                  item,
                  sectionId: section.id,
                  isLast: itemIndex === section.items.length - 1,
                })),
              );
              return rows;
            }),
    [board, safeDayFilter, collapsedSections],
  );

  /**
   * One list, one scroll owner. A stop dropped past a day header moves to that
   * day via PATCH /boards/:id/items/:itemId/move; a drop inside its own day is
   * a plain reorder. Both patch the cache before the request is sent.
   */
  const handleDragEnd = ({ data, to }: { data: EditorRow[]; to: number }) => {
    if (!board) return;
    const dragged = data[to];
    if (!dragged) return;

    // Day headers are draggable too: reorder them by their own order in the
    // dropped list, then let the day's stops follow their header.
    if (dragged.kind === 'day') {
      const sectionIds = data
        .filter((row): row is Extract<EditorRow, { kind: 'day' }> => row.kind === 'day')
        .map((row) => row.section.id);
      const current = board.sections.map((section) => section.id);
      if (sectionIds.length > 1 && sectionIds.join() !== current.join()) {
        void handleReorderSections(sectionIds);
      }
      return;
    }

    let target: Extract<EditorRow, { kind: 'day' }> | null = null;
    for (let cursor = to; cursor >= 0; cursor -= 1) {
      const row = data[cursor];
      if (row?.kind === 'day') {
        target = row;
        break;
      }
    }
    if (!target) return;

    const targetId = target.section.id;
    const ordered = data
      .filter(
        (row): row is Extract<EditorRow, { kind: 'item' }> =>
          row.kind === 'item' && (row.sectionId === targetId || row.key === dragged.key),
      )
      .map((row) => row.item.id);

    if (dragged.sectionId === targetId) {
      const current = target.section.items.map((item) => item.id);
      if (ordered.join() !== current.join()) {
        void handleReorderItems(targetId, ordered);
      }
    } else {
      const position = Math.max(0, ordered.indexOf(dragged.item.id));
      void handleMoveItemToDay(dragged.item, targetId, position);
    }
  };

  const dayNavigation = board && board.sections.length > 0 ? (
    <View style={styles.dayChipWrap}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dayChipRow}>
        <Chip label="All days" active={safeDayFilter === null} onPress={() => setDayFilter(null)} />
        {board.sections.map((section, index) => (
          <Chip
            key={section.id}
            label={`Day ${index + 1}`}
            active={safeDayFilter === section.id}
            onPress={() => setDayFilter(section.id)}
          />
        ))}
      </ScrollView>
    </View>
  ) : null;

  const header = board ? (
    <>
      {/* ── Hero ── */}
      <View style={[styles.hero, { backgroundColor: theme.backgroundElement }]}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, !reducedMotion && { transform: [{ scale: coverScale }, { translateY: coverShift }] }]}>
          <Image source={board.coverImageUrl ? { uri: board.coverImageUrl } : boardCoverPlaceholder} placeholder={boardCoverPlaceholder} placeholderContentFit="cover" style={StyleSheet.absoluteFill} contentFit="cover" transition={200} />
        </Animated.View>
        <View style={[styles.heroScrim, { backgroundColor: 'rgba(0,0,0,0.12)' }]} />
        <View style={[styles.heroScrimLower, { backgroundColor: 'rgba(0,0,0,0.34)' }]} />
        <View style={[styles.heroScrimBase, { backgroundColor: 'rgba(0,0,0,0.52)' }]} />

        {/* Top controls */}
        <View style={styles.heroControls}>
          <GlassButton onPress={goBack} accessibilityLabel="Go back" tint="#17181AD9">
            <Ionicons name={Platform.OS === 'android' ? 'arrow-back' : 'chevron-back'} size={22} color={theme.onImage} />
          </GlassButton>
          <View style={styles.heroRightControls}>
            <Pressable onPress={() => (canEdit ? setShowMembers(true) : void handleShare())}>
              <View style={styles.avatarStack}>
                <Avatar uri={board.owner.avatarUrl} name={board.owner.name} size={30} />
                {members.slice(0, 3).map((m, i) => (
                  <View key={m.userId} style={[styles.stackOverlap, { marginLeft: -10, zIndex: 10 - i }]}>
                    <Avatar uri={m.user.avatarUrl} name={m.user.name} size={30} online />
                  </View>
                ))}
              </View>
            </Pressable>
            <GlassButton onPress={() => void handleShare()} accessibilityLabel="Share board" tint="#17181AD9">
              <Ionicons name="share-outline" size={20} color={theme.onImage} />
            </GlassButton>
            {board.coverCredit ? (
              <GlassButton onPress={() => setShowCoverCredit(true)} accessibilityLabel="Cover photo credit" tint="#17181AD9">
                <Ionicons name="information-circle-outline" size={20} color={theme.onImage} />
              </GlassButton>
            ) : null}
          </View>
        </View>

        {/* Title block */}
        <View style={styles.heroBody}>
          <View style={styles.badgeRow}>
            {joined ? (
              <View style={[styles.pill, { backgroundColor: 'rgba(14,116,83,0.9)' }]}>
                <View style={styles.liveDot} />
                <ThemedText type="smallBold" style={styles.pillTextOn}>
                  {editors.length > 0 ? `Live · ${editors.length + 1} viewing` : 'Live'}
                </ThemedText>
              </View>
            ) : null}
            {dateRange ? (
              <View style={[styles.pill, { backgroundColor: 'rgba(0,0,0,0.55)' }]}>
                <Ionicons name="calendar-outline" size={12} color="#fff" />
                <ThemedText type="smallBold" style={styles.pillTextOn}>{dateRange}</ThemedText>
              </View>
            ) : null}
            {board.category ? (
              <View style={[styles.pill, { backgroundColor: 'rgba(0,0,0,0.55)' }]}>
                <Ionicons name="pricetag-outline" size={12} color="#fff" />
                <ThemedText type="smallBold" style={styles.pillTextOn}>{board.category.name}</ThemedText>
              </View>
            ) : board.boardType === 'ITINERARY' ? (
              <View style={[styles.pill, { backgroundColor: 'rgba(0,0,0,0.55)' }]}>
                <Ionicons name="map-outline" size={12} color="#fff" />
                <ThemedText type="smallBold" style={styles.pillTextOn}>Itinerary</ThemedText>
              </View>
            ) : null}
            {tripExpenses ? (
              <Pressable
                onPress={() => setBudgetOpen(true)}
                accessibilityLabel={UI_MESSAGES.BOARDS.BUDGET_TITLE}
                style={[styles.pill, { backgroundColor: 'rgba(0,0,0,0.55)' }]}
              >
                <Ionicons name="cash-outline" size={12} color="#fff" />
                <ThemedText type="smallBold" style={styles.pillTextOn}>
                  {tripExpenses.mixed
                    ? UI_MESSAGES.BOARDS.EXPENSE_COUNT(tripExpenses.count)
                    : formatMoney(tripExpenses.total, tripExpenses.currency)}
                </ThemedText>
              </Pressable>
            ) : null}
          </View>

          <ThemedText style={styles.heroTitle}>{deleted ? 'Board' : board.title}</ThemedText>
          {board.startTime || board.endTime ? (
            <ThemedText type="small" style={styles.breadcrumbText}>
              {[board.startTime && `Starts ${board.startTime}`, board.endTime && `Ends ${board.endTime}`].filter(Boolean).join(' · ')}
            </ThemedText>
          ) : null}

          <Pressable style={styles.breadcrumb} onPress={() => router.push(`/user/${board.owner.id}`)}>
            {board.destination ? (
              <>
                <Ionicons name="location-outline" size={14} color="rgba(255,255,255,0.9)" />
                <ThemedText type="small" style={styles.breadcrumbText}>{board.destination}</ThemedText>
                <ThemedText type="small" style={styles.breadcrumbSep}>·</ThemedText>
              </>
            ) : null}
            <ThemedText type="small" style={styles.breadcrumbText}>
              Curated by {board.owner.name.split(' ')[0]}
            </ThemedText>
          </Pressable>
          {viewer?.id !== board.owner.id ? (
            <Pressable
              onPress={() => void handleMessageCreator()}
              disabled={creatorChatOpening}
              accessibilityRole="button"
              accessibilityLabel={`Message ${board.owner.name}`}
              style={({ pressed }) => [
                styles.creatorMessage,
                { backgroundColor: 'rgba(255,255,255,0.18)', borderColor: 'rgba(255,255,255,0.32)' },
                pressed && { opacity: 0.8 },
              ]}
            >
              {creatorChatOpening ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Ionicons name="chatbubble-ellipses-outline" size={15} color="#fff" />
              )}
              <ThemedText type="smallBold" style={styles.breadcrumbText}>Message creator</ThemedText>
            </Pressable>
          ) : null}
        </View>
      </View>

      {deleted ? (
        <View style={styles.deletedCard}>
          <ThemedText type="subtitle">This board was deleted</ThemedText>
          <ThemedText themeColor="textSecondary" style={styles.centerText}>
            It was removed by a collaborator while you were viewing it.
          </ThemedText>
        </View>
      ) : (
        <>
          {showOverview && !board.completedAt && !board.archivedAt && startsAt > 0 ? (
            <UpcomingCountdown key={startsAt} startsAt={startsAt} />
          ) : null}
          {/* ── Stats + like/save row ── */}
          <View style={[styles.statStrip, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }, Shadows.card]}>
            <Pressable onPress={handleLike} disabled={likePending} style={styles.statBtn}>
              <Ionicons name={liked ? 'heart' : 'heart-outline'} size={18} color={liked ? theme.danger : theme.textSecondary} />
              <ThemedText type="smallBold" themeColor={likeCount ? 'text' : 'textSecondary'}>{likeCount}</ThemedText>
            </Pressable>
            <View style={[styles.statDivider, { backgroundColor: theme.borderSubtle }]} />
            <Pressable onPress={handleSave} disabled={savePending} style={styles.statBtn}>
              <Ionicons name={saved ? 'bookmark' : 'bookmark-outline'} size={16} color={saved ? theme.golden : theme.textSecondary} />
              <ThemedText type="smallBold" themeColor={saveCount ? 'text' : 'textSecondary'}>{saveCount}</ThemedText>
            </Pressable>
            <View style={[styles.statDivider, { backgroundColor: theme.borderSubtle }]} />
            <View style={styles.statBtn}>
              <Ionicons name="cube-outline" size={15} color={theme.textSecondary} />
              <ThemedText type="smallBold" themeColor="textSecondary">{board.itemCount}</ThemedText>
            </View>
            <View style={[styles.statDivider, { backgroundColor: theme.borderSubtle }]} />
            <View style={styles.statBtn}>
              <Ionicons name="people-outline" size={15} color={theme.textSecondary} />
              <ThemedText type="smallBold" themeColor="textSecondary">{board.memberCount}</ThemedText>
            </View>
          </View>

          <View style={styles.boardReactionRow}>
            <ReactionBar
              summary={boardReactions[board.id]}
              onReact={(emoji) =>
                toggleBoardReaction.mutate({ targetId: board.id, emoji })
              }
              targetType="BOARD"
              targetId={board.id}
            />
          </View>

          {board.description ? (
            <ThemedText type="small" themeColor="textSecondary" style={styles.description}>
              {board.description}
            </ThemedText>
          ) : null}

          {/* ── Tabs ── */}
          <SegmentedTabs
            value={tab}
            onChange={(key) => {
              setTab(key);
              if (key === 'canvas') track('viewCanvas', { boardId: board.id });
              else if (key === 'itinerary') track('viewItinerary', { boardId: board.id });
              else if (key === 'map') track('viewMap', { boardId: board.id });
            }}
            counts={{ places: allItems.length }}
            showCanvas={false}
          />

          {/* Day selector — filters the same single list, no second scroll view. */}
          {tab === 'itinerary' ? (
            <>
              {board.role ? (
                <View style={styles.workspaceActions}>
                  <PillButton
                    label="Open board"
                    onPress={() => setShowOverview(false)}
                    icon={<Ionicons name="create-outline" size={17} color={theme.onPrimary} />}
                  />
                </View>
              ) : null}
              {dayNavigation}
            </>
          ) : null}
        </>
      )}
    </>
  ) : null;

  const footer = board && !deleted ? (
    <View>
      {/* First-run tips (EDITOR_V2_PLAN.md Phase 5) — one per board state. */}
      {canEdit && board.sections.length === 0 ? (
        <FirstRunTip tipId="board-first-day" text={UI_MESSAGES.BOARDS.TIP_FIRST_DAY} />
      ) : null}
      {canEdit && board.sections.length > 0 && allItems.length === 0 ? (
        <FirstRunTip tipId="board-first-stop" text={UI_MESSAGES.BOARDS.TIP_FIRST_STOP} />
      ) : null}
      {board.memberCount > 1 ? (
        <FirstRunTip tipId="trip-room" text={UI_MESSAGES.BOARDS.TIP_TRIP_ROOM} icon="chatbubbles-outline" />
      ) : null}
      {board.sections.length === 0 ? (
        <View style={[styles.emptyCard, { borderColor: theme.borderSubtle }]}>
          <Ionicons name="calendar-outline" size={28} color={theme.textSecondary} />
          <ThemedText themeColor="textSecondary" style={styles.centerText}>
            No days yet. {canEdit ? 'Tap “Add day” to start planning.' : ''}
          </ThemedText>
        </View>
      ) : canEdit ? (
        <Pressable
          onPress={() => setShowAddSection(true)}
          style={[styles.addDayBtn, styles.addDayBtnInline, { borderColor: theme.primary }]}
        >
          <Ionicons name="add" size={18} color={theme.primary} />
          <ThemedText type="smallBold" style={{ color: theme.primary }}>Add another day</ThemedText>
        </Pressable>
      ) : null}
      <BoardComments boardId={board.id} />
    </View>
  ) : null;

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
        {editingItinerary && board ? (
          <View style={[styles.workspaceHeader, { borderColor: theme.borderSubtle }]}>
            <ScreenHeader
              title="Trip itinerary"
              subtitle={board.title}
              showBack={false}
              actions={
                <PillButton
                  compact
                  variant="secondary"
                  label="Done"
                  disabled={batchMutation.isPending}
                  onPress={() => {
                    exitSelectMode();
                    setWorkspaceOpen(false);
                  }}
                />
              }
            />
            <View style={styles.workspaceActions}>
              <PillButton label={board.sections.length ? 'Add stop' : 'Add day'} compact onPress={handleQuickAddItem} />
              {board.sections.length > 0 ? (
                <PillButton compact variant="secondary" label="Add day" onPress={() => setShowAddSection(true)} />
              ) : null}
              {allItems.length > 0 && !selectMode ? (
                <PillButton compact variant="secondary" label={UI_MESSAGES.BOARDS.SELECT_STOPS} onPress={() => setSelectMode(true)} />
              ) : null}
              {tripExpenses ? (
                <PillButton compact variant="ghost" label="Budget" onPress={() => setBudgetOpen(true)} />
              ) : null}
            </View>
            {dayNavigation}
          </View>
        ) : null}
        {query.isLoading && !board ? (
          <View style={styles.center}>
            <LoadingSection for="board" />
          </View>
        ) : notFound ? (
          <View style={styles.center}>
            <ThemedText type="subtitle">Board not found</ThemedText>
            <ThemedText themeColor="textSecondary" style={styles.centerText}>
              It may have been deleted or you don&apos;t have access to it.
            </ThemedText>
            <Pressable onPress={() => router.back()} style={[styles.primaryButton, { backgroundColor: theme.primary }]}>
              <ThemedText type="smallBold" style={{ color: theme.onPrimary }}>Go back</ThemedText>
            </Pressable>
          </View>
        ) : query.isError && !board ? (
          <View style={styles.center}>
            <ThemedText themeColor="textSecondary" style={styles.centerText}>
              Couldn&apos;t load this board. Check that the API is running.
            </ThemedText>
            <Pressable onPress={() => query.refetch()} style={[styles.primaryButton, { backgroundColor: theme.primary }]}>
              <ThemedText type="smallBold" style={{ color: theme.onPrimary }}>Retry</ThemedText>
            </Pressable>
          </View>
        ) : board ? (
          showTravel ? (
            <NativeTravelWorkspace board={board} editable={!!canEdit} tab={travelTab} setTab={setTravelTab}
              travelers={[
                { id: board.owner.id, name: board.owner.name, avatarUrl: board.owner.avatarUrl },
                ...members
                  .filter((member) => member.userId !== board.owner.id)
                  .map((member) => ({ id: member.userId, name: member.user.name, avatarUrl: member.user.avatarUrl })),
              ]}
              focusedId={mapFocus}
              onBack={goBack}
              onMembers={() => setShowMembers(true)} onShare={() => setSharing(true)}
              onEditDetails={() => router.push({ pathname: '/board/edit', params: { id: board.id } })}
              onAdd={(sectionId) => {
                setPlaceAddError(undefined);
                setPlacePicker({ kind: 'catalog', dayId: sectionId ?? null });
              }}
              onRecommend={(place) => { setPlaceAddError(undefined); setPlacePicker({ kind: 'recommended', place }); }}
              onAddDay={() => setShowAddSection(true)}
              onReorderDays={(ids) => void handleReorderSections(ids)}
              onReorder={(sectionId, ids) => void handleReorderItems(sectionId, ids)}
              onOpen={(item) => setVisitId(item.id)}
              onItemMenu={(item) => setActionItem(item)}
              onRenameDay={(section) => setRenameSection({ id: section.id, title: section.title })}
              onDeleteDay={(section) => handleDeleteSection(section.id)}
              onColorDay={(section) => setColorSection(section)}
              onDuplicateDay={(section) => void handleDuplicateSection(section.id)}
              onAnnouncements={() => setShowAnnouncements(true)}
              onOptions={() => setShowTripOptions(true)} onCopy={handleCopy} copying={copyPending}
              onFullMap={() => router.push({ pathname: '/board/[id]/map', params: { id: board.id, ...(mapFocus ? { focus: mapFocus } : {}) } })}
              renderCanvas={() => <BoardCanvas items={allItems.filter(isDestination)} sections={board.sections}
                travelBoardId={board.id} travelerId={viewer?.id} canEdit={!!canEdit} onOpenItem={(item) => setVisitId(item.id)}
                onOpenSection={(sectionId) => { setDayFilter(sectionId); setTravelTab('itinerary'); }}
                onCommitNodes={handleCanvasNodes} onCommitFrame={(sectionId, frame) => void handleCanvasFrame(sectionId, frame)}
                onMoveToSection={(item, sectionId) => void handleMoveItemToDay(item, sectionId)}
                onDuplicateItem={(item) => void handleDuplicateItem(item)} onDeleteItem={handleDeleteItem}
                onAddPlace={() => { setPlaceAddError(undefined); setPlacePicker({ kind: 'catalog', dayId: null }); }} />}
            />
          ) : showBoardGrid ? (
            <ItineraryWorkspace
              board={board}
              dateRange={dateRange}
              selectedDay={gridDay?.id ?? null}
              actions={[
                {
                  key: 'reorder',
                  label: 'Manage days and stops',
                  onPress: () => {
                    setDayFilter(gridDay?.id ?? null);
                    setWorkspaceOpen(true);
                  },
                },
                ...floatActions.filter((action) => !['add', 'select', 'members'].includes(action.key)),
                { key: 'overview', label: 'Board overview', onPress: () => setShowOverview(true) },
                ...(tripExpenses ? [{ key: 'budget', label: 'Trip budget', onPress: () => setBudgetOpen(true) }] : []),
              ]}
              places={recommendations.data?.filter((place) => !allItems.some((item) => item.placeId === place.id)).slice(0, 8) ?? []}
              placesLoading={recommendations.isPending}
              placesFailed={recommendations.isError}
              onRetryPlaces={() => void recommendations.refetch()}
              onBack={() => router.back()}
              onDay={setDayFilter}
              onMap={() => router.push({
                pathname: '/board/[id]/map',
                params: { id: board.id, ...(gridDay ? { day: gridDay.id } : {}) },
              })}
              onMembers={() => setShowMembers(true)}
              onShare={() => void handleShare()}
              onAdd={handleQuickAddItem}
              onStop={setActionItem}
              onReorder={(sectionId, ids) => void handleReorderItems(sectionId, ids)}
              onPlace={(place) => {
                if (placeSave) return;
                setPlaceAddError(undefined);
                setPlacePicker({ kind: 'recommended', place });
              }}
            />
          ) : tab === 'itinerary' && !deleted ? (
            <DraggableFlatList
              data={editorRows}
              keyExtractor={(row) => row.key}
              renderItem={({ item: row, drag, isActive }) => {
                if (row.kind === 'day') {
                  const date = sectionDate(board.startDate, row.index);
                  const collapsed = collapsedSections.has(row.section.id);
                  const dayExpenses = expenseTotals(row.section.items);
                  return (
                    <View style={[styles.dayBlock, isActive && { opacity: 0.85 }]}>
                      <View style={styles.dayHeaderRow}>
                        <Pressable
                          onPress={() => toggleSectionCollapsed(row.section.id)}
                          hitSlop={8}
                          accessibilityRole="button"
                          accessibilityLabel={
                            collapsed ? 'Expand day' : 'Collapse day'
                          }
                          style={styles.collapseBtn}
                        >
                          <Ionicons
                            name={collapsed ? 'chevron-forward' : 'chevron-down'}
                            size={16}
                            color={theme.textSecondary}
                          />
                        </Pressable>
                        <Pressable
                          onLongPress={canEdit ? drag : undefined}
                          delayLongPress={220}
                          disabled={!canEdit}
                          accessibilityLabel={`${row.section.title}. Long press to reorder days.`}
                          style={styles.dayHeader}
                        >
                          <View
                            style={[
                              styles.dayTag,
                              {
                                backgroundColor: row.section.color
                                  ? `${row.section.color}33`
                                  : theme.primaryContainer,
                              },
                            ]}
                          >
                            <Ionicons
                              name="sunny-outline"
                              size={12}
                              color={row.section.color ?? theme.primaryDark}
                            />
                            <ThemedText
                              type="smallBold"
                              style={{ color: row.section.color ?? theme.primaryDark }}
                            >
                              {dayLabel(row.index)}
                            </ThemedText>
                          </View>
                          <View style={styles.dayHeaderText}>
                            <ThemedText type="subtitle" style={styles.dayTitle}>{row.section.title}</ThemedText>
                            {date ? (
                              <ThemedText type="small" themeColor="textSecondary">{date}</ThemedText>
                            ) : null}
                            {dayExpenses ? (
                              <View style={styles.expenseRow}>
                                <Ionicons name="cash-outline" size={12} color={theme.golden} />
                                <ThemedText
                                  type="small"
                                  style={[styles.expenseText, { color: theme.golden }]}
                                >
                                  {dayExpenses.mixed
                                    ? UI_MESSAGES.BOARDS.EXPENSE_COUNT(dayExpenses.count)
                                    : formatMoney(dayExpenses.total, dayExpenses.currency)}
                                </ThemedText>
                              </View>
                            ) : null}
                          </View>
                          {collapsed ? (
                            <View style={[styles.stopCount, { backgroundColor: theme.backgroundElement }]}>
                              <ThemedText type="small" themeColor="textSecondary" style={{ fontSize: 11 }}>
                                {row.section.items.length}
                              </ThemedText>
                            </View>
                          ) : null}
                          {canEdit ? (
                            <Ionicons name="reorder-three-outline" size={18} color={theme.textSecondary} />
                          ) : null}
                        </Pressable>
                      </View>

                      {canEdit ? (
                        <View style={styles.sectionControls}>
                          <Pressable
                            onPress={() => openPlaceSheet(row.section.id)}
                            style={[styles.sectionCtl, { backgroundColor: theme.primary }]}
                          >
                            <Ionicons name="add" size={14} color={theme.onPrimary} />
                            <ThemedText type="smallBold" style={{ color: theme.onPrimary }}>Add stop</ThemedText>
                          </Pressable>
                          <Pressable
                            onPress={() => setRenameSection({ id: row.section.id, title: row.section.title })}
                            hitSlop={6}
                            accessibilityLabel="Rename day"
                            style={[styles.sectionIcon, { backgroundColor: theme.backgroundElement }]}
                          >
                            <Ionicons name="create-outline" size={14} color={theme.textSecondary} />
                          </Pressable>
                          <Pressable
                            onPress={() => {
                              setInsertAfter(row.index);
                              setShowAddSection(true);
                            }}
                            hitSlop={6}
                            accessibilityLabel="Insert day after this one"
                            style={[styles.sectionIcon, { backgroundColor: theme.backgroundElement }]}
                          >
                            <Ionicons name="add-circle-outline" size={14} color={theme.textSecondary} />
                          </Pressable>
                          <Pressable
                            onPress={() => setColorSection(row.section)}
                            hitSlop={6}
                            accessibilityLabel="Day colour"
                            style={[styles.sectionIcon, { backgroundColor: theme.backgroundElement }]}
                          >
                            <Ionicons name="color-palette-outline" size={14} color={theme.textSecondary} />
                          </Pressable>
                          <Pressable
                            onPress={() => void handleDuplicateSection(row.section.id)}
                            hitSlop={6}
                            accessibilityLabel="Duplicate day"
                            style={[styles.sectionIcon, { backgroundColor: theme.backgroundElement }]}
                          >
                            <Ionicons name="copy-outline" size={14} color={theme.textSecondary} />
                          </Pressable>
                          <Pressable
                            onPress={() => setCopyDaySection(row.section)}
                            hitSlop={6}
                            accessibilityLabel="Copy day to another board"
                            style={[styles.sectionIcon, { backgroundColor: theme.backgroundElement }]}
                          >
                            <Ionicons name="albums-outline" size={14} color={theme.textSecondary} />
                          </Pressable>
                          <Pressable
                            onPress={() => handleMoveSection(row.section.id, -1)}
                            disabled={row.index === 0}
                            hitSlop={6}
                            accessibilityLabel="Move day up"
                            style={[styles.sectionIcon, { backgroundColor: theme.backgroundElement }]}
                          >
                            <Ionicons name="chevron-up" size={14} color={theme.textSecondary} style={row.index === 0 ? { opacity: 0.35 } : undefined} />
                          </Pressable>
                          <Pressable
                            onPress={() => handleMoveSection(row.section.id, 1)}
                            disabled={row.index === board.sections.length - 1}
                            hitSlop={6}
                            accessibilityLabel="Move day down"
                            style={[styles.sectionIcon, { backgroundColor: theme.backgroundElement }]}
                          >
                            <Ionicons
                              name="chevron-down"
                              size={14}
                              color={theme.textSecondary}
                              style={row.index === board.sections.length - 1 ? { opacity: 0.35 } : undefined}
                            />
                          </Pressable>
                          <View style={{ flex: 1 }} />
                          <Pressable
                            onPress={() => handleDeleteSection(row.section.id)}
                            hitSlop={6}
                            accessibilityLabel="Delete day"
                            style={[styles.sectionIcon, { backgroundColor: theme.backgroundElement }]}
                          >
                            <Ionicons name="trash-outline" size={14} color={theme.danger} />
                          </Pressable>
                        </View>
                      ) : null}

                      {row.section.items.length === 0 && !collapsed ? (
                        <ThemedText type="small" themeColor="textSecondary" style={styles.noStops}>
                          No stops for this day.
                        </ThemedText>
                      ) : null}
                    </View>
                  );
                }

                return (
                  <View style={styles.stopRowWrap}>
                    <StopCard
                      item={row.item}
                      isLast={row.isLast}
                      canEdit={!!canEdit}
                      drag={canEdit ? drag : undefined}
                      isActive={isActive}
                      onActions={setActionItem}
                      reactions={itemReactions[row.item.id]}
                      selected={selectedIds.has(row.item.id)}
                      onSelect={selectMode && !batchMutation.isPending ? toggleSelect : undefined}
                      onToggleCheck={canEdit ? handleToggleChecklist : undefined}
                      onReact={(emoji) =>
                        toggleItemReaction.mutate({ targetId: row.item.id, emoji })
                      }
                    />
                  </View>
                );
              }}
              onDragEnd={handleDragEnd}
              ListHeaderComponent={editingItinerary ? null : header}
              ListFooterComponent={footer}
              contentContainerStyle={styles.scrollContent}
              containerStyle={styles.list}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              autoscrollThreshold={60}
              autoscrollSpeed={140}
              onScrollOffsetChange={editingItinerary || reducedMotion ? undefined : (offset) => coverScroll.setValue(offset)}
            />
          ) : tab === 'canvas' && !deleted && board.boardType === 'FREEFORM' ? (
            <View style={styles.canvasScreen}>
              <View style={[styles.canvasBar, { borderColor: theme.borderSubtle }]}>
                <Pressable
                  onPress={() => router.back()}
                  hitSlop={8}
                  accessibilityLabel="Go back"
                  style={[styles.canvasBarBtn, { backgroundColor: theme.backgroundElement }]}
                >
                  <Ionicons name="chevron-back" size={20} color={theme.text} />
                </Pressable>
                <View style={styles.canvasBarText}>
                  <ThemedText type="smallBold" numberOfLines={1}>{board.title}</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    {`Canvas · ${allItems.length} ${allItems.length === 1 ? 'card' : 'cards'}`}
                  </ThemedText>
                </View>
                <Pressable
                  onPress={() => setTab('itinerary')}
                  style={[styles.canvasBarBtn, { backgroundColor: theme.backgroundElement }]}
                >
                  <Ionicons name="list-outline" size={18} color={theme.text} />
                </Pressable>
              </View>
              <BoardCanvas
                items={allItems}
                sections={board?.sections ?? []}
                canEdit={!!canEdit}
                onOpenItem={setActionItem}
                onOpenSection={(sectionId) => {
                  const index = board?.sections.findIndex((s) => s.id === sectionId) ?? -1;
                  setTab('itinerary');
                  if (index >= 0) setDayFilter(board.sections[index]!.id);
                }}
                onCommitNodes={(patches) => void handleCanvasNodes(patches)}
                onCommitFrame={(sectionId, frame) => void handleCanvasFrame(sectionId, frame)}
                onMoveToSection={(item, sectionId) => void handleMoveItemToDay(item, sectionId)}
                onDuplicateItem={(item) => void handleDuplicateItem(item)}
                onDeleteItem={handleDeleteItem}
                onAddPlace={(point) => void handleAddCanvasItem('PLACE', point)}
                onAddNote={(point) => void handleAddCanvasItem('NOTE', point)}
                onAddImage={(point) => void handleAddCanvasImage(point)}
                onAddDay={(point) => void handleAddCanvasDay(point)}
                cursors={cursors}
                onCursorMove={handleCursorMove}
              />
              {canEdit && allItems.length > 0 ? (
                <View style={styles.canvasTip}>
                  <FirstRunTip
                    tipId="canvas-arrange"
                    text={UI_MESSAGES.BOARDS.TIP_CANVAS_ARRANGE}
                    icon="move-outline"
                  />
                </View>
              ) : null}
            </View>
          ) : (
            <Animated.ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false} onScroll={reducedMotion ? undefined : coverOnScroll} scrollEventThrottle={16}>
              {header}

              {!deleted && tab === 'places' ? (
                allItems.length === 0 ? (
                  <View style={[styles.emptyCard, { borderColor: theme.borderSubtle }]}>
                    <Ionicons name="location-outline" size={28} color={theme.textSecondary} />
                    <ThemedText themeColor="textSecondary" style={styles.centerText}>No places yet.</ThemedText>
                  </View>
                ) : (
                  <View style={styles.placesGrid}>
                    {allItems.map((item) => {
                      const meta = TYPE_META[item.type] ?? TYPE_META.PLACE;
                      return (
                        <View key={item.id} style={styles.placeCell}>
                          <Pressable
                            onPress={() =>
                              item.lat != null && item.lng != null
                                ? void Linking.openURL(mapsUrl(item.lat, item.lng))
                                : item.url
                                  ? void Linking.openURL(item.url)
                                  : undefined
                            }
                            style={[styles.placeCard, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}
                          >
                            {item.imageUrl ? (
                              <Image source={{ uri: item.imageUrl }} style={styles.placeImage} contentFit="cover" transition={150} />
                            ) : (
                              <View style={[styles.placeImage, styles.placeImageEmpty, { backgroundColor: theme.backgroundElement }]}>
                                <Ionicons name={meta.icon} size={22} color={theme.textSecondary} />
                              </View>
                            )}
                            <View style={styles.placeBody}>
                              <ThemedText type="smallBold" numberOfLines={1}>{item.title}</ThemedText>
                              <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                                {meta.label}
                              </ThemedText>
                            </View>
                          </Pressable>
                        </View>
                      );
                    })}
                  </View>
                )
              ) : null}

              {!deleted && tab === 'map' ? (
                <View style={styles.mapPanel}>
                  <View style={[styles.mapDissolve, { backgroundColor: theme.info }]}>
                    <View style={styles.mapInner}>
                      <Ionicons name="map" size={34} color={theme.onImage} />
                      <ThemedText type="smallBold" style={{ color: theme.onImage, marginTop: Spacing.two }}>
                        {mappedItems.length} mapped {mappedItems.length === 1 ? 'place' : 'places'}
                      </ThemedText>
                      {mappedItems.length > 0 ? (
                        <Pressable
                          onPress={() => router.push({ pathname: '/board/[id]/map', params: { id: board.id } })}
                          style={[styles.mapBtn, { backgroundColor: theme.surfaceCard }]}
                        >
                          <ThemedText type="smallBold">Open interactive map</ThemedText>
                        </Pressable>
                      ) : (
                        <ThemedText type="small" style={{ color: 'rgba(255,255,255,0.85)', textAlign: 'center' }}>
                          Add stops with coordinates to see them here.
                        </ThemedText>
                      )}
                    </View>
                  </View>
                </View>
              ) : null}

              {!deleted ? <BoardComments boardId={board.id} /> : null}
            </Animated.ScrollView>
          )
        ) : null}
      </SafeAreaView>

      {/* Floating action menu */}
      {board && !deleted && !selectMode && !editingItinerary && !showBoardGrid && !showTravel ? (
        <FloatingActionMenu actions={floatActions} trigger={canEdit ? 'add' : 'ellipsis-horizontal'} />
      ) : null}

      {/* Bulk move/copy/delete of the selected stops */}
      {board && !deleted && canEdit && selectMode ? (
        <StopSelectionBar
          count={selectedIds.size}
          busy={batchMutation.isPending}
          days={board.sections.map((section) => ({ id: section.id, title: section.title }))}
          onMove={(sectionId) => batchMutation.mutate({ mode: 'move', itemIds: [...selectedIds], sectionId })}
          onCopy={(sectionId) => batchMutation.mutate({ mode: 'copy', itemIds: [...selectedIds], sectionId })}
          onDelete={confirmBatchDelete}
          onCancel={exitSelectMode}
        />
      ) : null}

      {showAddSection ? (
        <AddSectionModal
          visible
          initialTitle={`Day ${(board ? orderedTripDays(board.sections).length : 0) + 1}`}
          heading={
            insertAfter === null
              ? 'New day'
              : `Insert day after Day ${insertAfter + 1}`
          }
          onClose={() => {
            setShowAddSection(false);
            setInsertAfter(null);
          }}
          onAdd={handleAddSection}
        />
      ) : null}
      {board?.visibility === 'PUBLIC' && reportOpen ? (
        <BoardReportSheet boardId={board.id} onClose={() => setReportOpen(false)} />
      ) : null}
      {colorSection ? (
        <SectionColorModal
          section={colorSection}
          onClose={() => setColorSection(null)}
          onPick={(color) => void handleSectionColor(colorSection, color)}
        />
      ) : null}
      {renameSection ? (
        <AddSectionModal
          visible
          heading="Rename day"
          initialTitle={renameSection.title}
          onClose={() => setRenameSection(null)}
          onAdd={handleRenameSection}
        />
      ) : null}
      {board && actionItem ? (
        <StopActionSheet
          visible
          item={actionItem}
          days={board.sections.map((section) => ({ id: section.id, title: section.title }))}
          canEdit={!!canEdit}
          canMoveUp={actionIndex > 0}
          canMoveDown={actionIndex >= 0 && actionIndex < (actionSection?.items.length ?? 0) - 1}
          onClose={() => setActionItem(null)}
          onEdit={(item) => setItemModal({ mode: 'edit', sectionId: item.sectionId, item })}
          onMove={(direction) => handleMoveItem(actionItem.sectionId, actionItem.id, direction)}
          onMoveToDay={(toSectionId) => void handleMoveItemToDay(actionItem, toSectionId)}
          onDelete={handleDeleteItem}
          myBoards={(myBoardsQuery.data ?? []).map((b) => ({ id: b.id, title: b.title }))}
          onSaveToBoard={(item, boardId) => void handleSaveStopToBoard(item, boardId)}
          onShowOnMap={(item) =>
            router.push({
              pathname: '/board/[id]/map',
              params: { id: board.id, focus: item.id, day: item.sectionId },
            })
          }
          onOpenPlace={actionItem.placeId && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(actionItem.placeId) ? (placeId) => {
            const date = sectionDateValue(board.startDate, board.sections.findIndex((section) => section.id === actionItem.sectionId)) ?? actionItem.date?.slice(0, 10);
            router.push({ pathname: '/catalog', params: { place: placeId, ...(date ? { date } : {}) } });
          } : undefined}
          onNotes={(item) => { setNotePlace(item); setShowNotes(true); }}
          onChecklist={() => setShowChecklists(true)}
        />
      ) : null}
      {board && canEdit && placePicker?.kind === 'catalog' && (placeDay || placePicker.dayId === null) && !deleted ? (
        <BoardPlaceSheet
          key={placeDay?.id ?? 'unscheduled'}
          day={placeDay?.title ?? 'Unscheduled'}
          destination={destination}
          pendingPlaceId={placeSave?.placeId}
          error={placeAddError}
          onClose={() => setPlacePicker(null)}
          onAdd={(place) => void addCatalogPlace(placeDay ?? null, place)}
          onNewItem={() => {
            setPlacePicker(null);
            setItemModal({ mode: 'create', sectionId: placeDay?.id ?? null, type: placeDay ? undefined : 'PLACE' });
          }}
        />
      ) : null}
      {board && visit && !deleted && <TravelVisitDetails key={visit.id} board={board} item={visit} editable={!!canEdit}
        close={() => setVisitId(null)} saved={() => setVisitId(null)}
        showMap={() => { setMapFocus(visit.id); setTravelTab('map'); setVisitId(null); }}
        showPlace={() => { setVisitId(null); openPlaceDetails(visit); }}
        remove={() => { setVisitId(null); handleDeleteItem(visit); }} move={handleVisitPlacement} />}
      {board && canEdit && placePicker?.kind === 'recommended' && !deleted ? (
        <BoardPlaceDaySheet
          board={board}
          place={placePicker.place}
          currentDayId={gridDay?.id}
          pendingDayId={placeSave?.dayId}
          error={placeAddError}
          onClose={() => setPlacePicker(null)}
          onAdd={(day) => void addCatalogPlace(day, placePicker.place)}
        />
      ) : null}
      {board && itemModal ? (
        <ItemFormModal
          visible
          boardId={board.id}
          sectionId={itemModal.sectionId}
          tripCurrency={board.currency}
          sectionTitle={board.sections.find((section) => section.id === itemModal.sectionId)?.title}
          item={itemModal.mode === 'edit' ? itemModal.item : null}
          initialType={itemModal.mode === 'create' ? itemModal.type : undefined}
          canvasPoint={itemModal.mode === 'create' ? itemModal.canvasPoint : null}
          showDate
          fixedDate={sectionDateValue(board.startDate, board.sections.findIndex((section) => section.id === itemModal.sectionId))}
          onClose={() => setItemModal(null)}
          onSaved={handleSavedItem}
        />
      ) : null}
      {board?.role && showMembers ? <BoardMembersSheet boardId={board.id} creatorId={board.owner.id} viewerId={viewer?.id} manage={isAdmin && canEdit} onClose={() => setShowMembers(false)} /> : null}
      {board?.role && viewer?.id && showChecklists ? <BoardChecklistSheet
        boardId={board.id}
        viewerId={viewer.id}
        members={members}
        canManageShared={canEdit}
        completed={Boolean(board.completedAt)}
        experienceType={board.experienceType}
        activityPreferences={board.activityPreferences}
        onClose={() => setShowChecklists(false)}
      /> : null}
      {board?.role && viewer?.id && showAnnouncements ? <BoardAnnouncementsSheet
        boardId={board.id}
        viewerId={viewer.id}
        editable={canEdit}
        completed={Boolean(board.completedAt)}
        onClose={() => setShowAnnouncements(false)}
      /> : null}
      {board?.role && viewer?.id && showNotes ? <BoardNotesSheet
        key={notePlace?.id ?? 'board-notes'}
        boardId={board.id}
        viewerId={viewer.id}
        sections={board.sections}
        editable={canEdit}
        completed={Boolean(board.completedAt)}
        initialItemId={notePlace?.id ?? null}
        onClose={() => { setShowNotes(false); setNotePlace(null); }}
      /> : null}
      {board && showTripOptions && <AppSheet expanded title="Board menu" onClose={() => setShowTripOptions(false)}>
        {board.role && viewer ? <BoardNotificationPreference boardId={board.id} viewerId={viewer.id} /> : null}
        <View style={styles.sheetActions}>
          {canEdit && (
            <ActionRow icon="create-outline" label="Edit board details" description="Title, cover, destination and dates"
              onPress={() => { setShowTripOptions(false); router.push({ pathname: '/board/edit', params: { id: board.id } }); }} />
          )}
          {board.role && viewer && (
            <ActionRow icon="chatbubble-outline" label="Trip chat" description={boardChatUnread ? `${boardChatUnread} unread messages` : 'Talk with travelers on this board'} badge={boardChatUnread}
              onPress={() => { setShowTripOptions(false); void handleOpenChat(); }} />
          )}
          {board.role && (
            <ActionRow icon="people-outline" label="Travelers" description="Invite people and manage access"
              onPress={() => { setShowTripOptions(false); setShowMembers(true); }} />
          )}
          {canEdit && (
            <ActionRow icon="list-outline" label="Full editor" description="Manage every day, stop, checklist and note"
              onPress={() => { setShowTripOptions(false); setTab('itinerary'); setWorkspaceOpen(true); }} />
          )}
          {board.role && viewer && (
            <ActionRow icon="checkmark-done-outline" label="Checklists" description="Packing lists and shared tasks"
              onPress={() => { setShowTripOptions(false); setShowChecklists(true); }} />
          )}
          {board.role && viewer && (
            <ActionRow icon="megaphone-outline" label="Announcements" description="Post updates for everyone on the board"
              onPress={() => { setShowTripOptions(false); setShowAnnouncements(true); }} />
          )}
          {board.role && viewer && (
            <ActionRow icon="document-text-outline" label="Board notes" description="Shared notes for the whole trip"
              onPress={() => { setShowTripOptions(false); setNotePlace(null); setShowNotes(true); }} />
          )}
          <ActionRow icon="eye-outline" label="Board overview" description="View the public board page"
            onPress={() => { setShowTripOptions(false); setShowOverview(true); }} />
          <ActionRow icon="copy-outline" label="Duplicate board" description="Make a copy you can edit"
            onPress={() => { setShowTripOptions(false); handleCopy(); }} />
          {isAdmin && !board.completedAt && (
            <ActionRow icon="checkmark-circle-outline" label="Complete trip" description="Lock the board, itinerary and budget"
              onPress={() => { setShowTripOptions(false); handleCompleteBoard(); }} />
          )}
          {isAdmin && (
            <ActionRow icon="trash-outline" label="Delete board" description="Remove the board and its stops" danger
              onPress={() => { setShowTripOptions(false); handleDeleteBoard(); }} />
          )}
        </View>
      </AppSheet>}
      {board && sharing ? <BoardShareSheet id={board.id} title={board.title} onClose={() => setSharing(false)} /> : null}
      {showCoverCredit && board?.coverCredit ? (
        <TravelPhotoCredit credit={board.coverCredit} close={() => setShowCoverCredit(false)} />
      ) : null}
      {board ? (
        <BudgetSheet
          visible={budgetOpen}
          items={allItems}
          onClose={() => setBudgetOpen(false)}
        />
      ) : null}
      {board ? (
        <BoardPickerModal
          visible={copyDaySection != null}
          heading={UI_MESSAGES.BOARDS.COPY_DAY_TITLE}
          boards={(myBoardsQuery.data ?? [])
            .filter((b) => b.id !== board.id && canEditBoard(b))
            .map((b) => ({ id: b.id, title: b.title }))}
          emptyText={UI_MESSAGES.BOARDS.NO_OTHER_BOARDS}
          busyBoardId={copyingToBoard}
          onClose={() => setCopyDaySection(null)}
          onPick={(targetBoardId) => void handleCopyDayToBoard(targetBoardId)}
        />
      ) : null}
    </View>
  );
}

function UpcomingCountdown({ startsAt }: { startsAt: number }) {
  const theme = useTheme();
  const [finished, setFinished] = useState(() => startsAt <= Date.now());
  if (finished) return null;
  return <View style={[styles.countdown, { borderColor: theme.borderSubtle }]}>
    <ThemedText type="smallBold">Starts in</ThemedText>
    <Countdown to={startsAt} size="sm" variant="inline" units={['days', 'hours', 'minutes']} onComplete={() => setFinished(true)} />
  </View>;
}

const styles = StyleSheet.create({
  countdown: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, padding: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  screen: { flex: 1 },
  safe: { flex: 1, width: '100%', alignSelf: 'center', maxWidth: MaxContentWidth },
  list: { flex: 1 },
  scrollContent: { paddingBottom: 140 },
  canvasScreen: { flex: 1 },
  canvasTip: {
    position: 'absolute',
    left: Spacing.three,
    right: Spacing.three,
    bottom: Spacing.three,
  },
  canvasBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  canvasBarBtn: {
    width: 36,
    height: 36,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  canvasBarText: { flex: 1, gap: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.four, gap: Spacing.three },
  centerText: { textAlign: 'center' },
  primaryButton: { borderRadius: Radius.full, paddingHorizontal: Spacing.five, paddingVertical: Spacing.two + Spacing.half },
  deletedCard: { alignItems: 'center', padding: Spacing.five, gap: Spacing.two, marginTop: Spacing.four },

  // Hero
  hero: {
    width: '100%',
    aspectRatio: 4 / 3,
    justifyContent: 'space-between',
    overflow: 'hidden',
    borderBottomLeftRadius: Radius.xl,
    borderBottomRightRadius: Radius.xl,
  },
  heroScrim: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
  },
  // Stacked translucent bands stand in for a vertical gradient that keeps
  // the title legible over any cover photo (no gradient dependency).
  heroScrimLower: { position: 'absolute', left: 0, right: 0, top: '44%', bottom: 0 },
  heroScrimBase: { position: 'absolute', left: 0, right: 0, top: '68%', bottom: 0 },
  heroControls: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
  },
  heroRightControls: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  avatarStack: { flexDirection: 'row', alignItems: 'center' },
  stackOverlap: {},
  heroBody: { padding: Spacing.three, gap: Spacing.two },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.one + Spacing.half },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    paddingHorizontal: Spacing.two + Spacing.half,
    paddingVertical: Spacing.one,
    borderRadius: Radius.full,
  },
  pillTextOn: { color: '#fff', fontSize: 11 },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#4FB98C' },
  heroTitle: { color: '#fff', fontSize: 30, lineHeight: 36, fontWeight: '800', letterSpacing: -0.8 },
  breadcrumb: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one, flexWrap: 'wrap' },
  creatorMessage: {
    alignSelf: 'flex-start',
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    marginTop: Spacing.one,
    paddingHorizontal: Spacing.two + Spacing.half,
    borderWidth: 1,
    borderRadius: Radius.full,
  },
  breadcrumbText: { color: 'rgba(255,255,255,0.92)', fontWeight: '600' },
  breadcrumbSep: { color: 'rgba(255,255,255,0.6)' },

  // Stat bar
  statBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.four,
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.three,
  },
  statStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-evenly',
    marginTop: Spacing.three,
    marginHorizontal: Spacing.three,
    paddingVertical: Spacing.two + Spacing.half,
    paddingHorizontal: Spacing.two,
    borderRadius: Radius.full,
    borderWidth: 1,
  },
  statDivider: { width: StyleSheet.hairlineWidth, height: 18 },
  statBtn: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  description: { paddingHorizontal: Spacing.three, paddingTop: Spacing.two, lineHeight: 20 },
  boardReactionRow: { paddingHorizontal: Spacing.three, paddingTop: Spacing.two },

  // Tabs
  segment: {
    flexDirection: 'row',
    margin: Spacing.three,
    padding: Spacing.half,
    borderRadius: Radius.full,
    gap: Spacing.one,
  },
  segmentItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.two,
    borderRadius: Radius.full,
  },

  // Sections / days
  sections: { paddingHorizontal: Spacing.three, gap: Spacing.five },
  dayBlock: { gap: Spacing.two, paddingHorizontal: Spacing.three, paddingTop: Spacing.four },
  dayHeaderRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.one },
  collapseBtn: { paddingTop: 3, paddingHorizontal: 2 },
  stopCount: {
    minWidth: 22,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: Radius.full,
    alignItems: 'center',
  },
  swatchRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
    paddingVertical: Spacing.two,
  },
  swatch: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stopRowWrap: { paddingHorizontal: Spacing.three },
  dayChipWrap: { paddingHorizontal: Spacing.three, paddingTop: Spacing.two },
  workspaceHeader: { borderBottomWidth: StyleSheet.hairlineWidth, paddingBottom: Spacing.two },
  workspaceActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  dayHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two },
  dayTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.one + 1,
    borderRadius: Radius.full,
  },
  dayChipRow: { gap: Spacing.two, paddingRight: Spacing.two, paddingBottom: Spacing.one },
  dayHeaderText: { flex: 1, gap: 2 },
  expenseRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  expenseText: { fontSize: 12, fontWeight: '700' },
  dayTitle: { fontSize: 20, lineHeight: 26, fontWeight: '800', letterSpacing: -0.4 },
  sectionControls: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.two,
    paddingLeft: Spacing.one,
  },
  sectionCtl: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    paddingHorizontal: Spacing.three - 2,
    paddingVertical: Spacing.half + 2,
    borderRadius: Radius.full,
  },
  sectionIcon: {
    width: 28,
    height: 28,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noStops: { paddingLeft: Spacing.four, paddingVertical: Spacing.two },
  addDayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.one,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderRadius: Radius.lg,
    paddingVertical: Spacing.three,
  },
  addDayBtnInline: { marginHorizontal: Spacing.three, marginTop: Spacing.four },

  // Timeline
  timeline: { gap: 0 },
  timelineRow: { flexDirection: 'row', gap: Spacing.two },
  timeCol: { width: 20, alignItems: 'center', paddingTop: Spacing.two + Spacing.one },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 2,
  },
  line: { width: 2, flex: 1, marginTop: 2, borderRadius: 1 },
  itemCardWrap: { flex: 1, paddingBottom: Spacing.three },
  itemCard: {
    borderRadius: Radius.lg,
    borderWidth: 1,
    padding: Spacing.two + Spacing.half,
    gap: Spacing.one + Spacing.half,
  },
  itemTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  typeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    paddingHorizontal: Spacing.two,
    paddingVertical: 3,
    borderRadius: Radius.full,
  },
  typeBadgeText: { fontSize: 11, fontWeight: '800', letterSpacing: 0.2 },
  timePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: Spacing.two,
    paddingVertical: 3,
    borderRadius: Radius.full,
  },
  itemBody: { flexDirection: 'row', gap: Spacing.two },
  itemThumb: { width: 62, height: 62, borderRadius: Radius.md },
  itemBodyText: { flex: 1, gap: 2 },
  itemTitle: { fontSize: 15, lineHeight: 20, fontWeight: '700' },
  itemDescription: { lineHeight: 18 },
  chipRow: { flexDirection: 'row', gap: Spacing.one + Spacing.half, flexWrap: 'wrap' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    paddingHorizontal: Spacing.two + Spacing.half,
    paddingVertical: Spacing.one,
    borderRadius: Radius.full,
  },
  chipText: { fontSize: 12, fontWeight: '600' },
  itemActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    marginTop: Spacing.one,
    paddingTop: Spacing.one + Spacing.half,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  actionTile: {
    width: 28,
    height: 28,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Places grid
  placesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: Spacing.three,
    gap: Spacing.two,
  },
  placeCell: { width: '48%', flexGrow: 1 },
  placeCard: { borderRadius: Radius.lg, borderWidth: 1, overflow: 'hidden' },
  placeImage: { width: '100%', aspectRatio: 16 / 10 },
  placeImageEmpty: { alignItems: 'center', justifyContent: 'center' },
  placeBody: { padding: Spacing.two + Spacing.half, gap: 2 },

  // Map panel
  mapPanel: { paddingHorizontal: Spacing.three },
  mapDissolve: { borderRadius: Radius.xl, overflow: 'hidden' },
  mapInner: { alignItems: 'center', justifyContent: 'center', padding: Spacing.five, gap: Spacing.one },
  mapBtn: {
    marginTop: Spacing.three,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two + Spacing.half,
    borderRadius: Radius.full,
  },

  emptyCard: {
    margin: Spacing.three,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: Radius.lg,
    padding: Spacing.five,
    alignItems: 'center',
    gap: Spacing.two,
  },

  // Modals
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: Spacing.four },
  modalCard: { borderRadius: Radius.xl, padding: Spacing.four, gap: Spacing.three, maxHeight: '80%' },
  modalTitle: { marginBottom: Spacing.one },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.three },
  modalCancelBtn: { paddingVertical: Spacing.two, paddingHorizontal: Spacing.three },
  modalPrimaryBtn: { borderRadius: Radius.full, paddingVertical: Spacing.two, paddingHorizontal: Spacing.four, alignItems: 'center' },
  input: {
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + Spacing.half,
    fontSize: 16,
  },
  sheetActions: { gap: Spacing.two },
});
