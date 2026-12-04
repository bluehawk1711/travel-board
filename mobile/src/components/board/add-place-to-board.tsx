import { LoadingSection } from '@/components/ui/loading-section';
import { ThemedInput } from '@/components/ui/themed-input';
import { Ionicons } from '@/components/ui/brand-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { UI_MESSAGES } from '@travel-board/shared';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, ApiError } from '@/lib/api';
import { queryKeys } from '@/lib/query-keys';
import { useToastStore } from '@/lib/toast-store';
import type { MyBoard, PlaceResult } from '@/lib/types';

export function AddToBoardModal({
  visible,
  place,
  onClose,
}: {
  visible: boolean;
  place: PlaceResult | null;
  onClose: () => void;
}) {
  const theme = useTheme();
  const queryClient = useQueryClient();
  const showToast = useToastStore((s) => s.showToast);
  const [busyId, setBusyId] = useState<string | null>(null);
  /** A board whose days are being chosen (itineraries with 2+ days). */
  const [dayChoice, setDayChoice] = useState<{
    boardId: string;
    days: { id: string; title: string }[];
  } | null>(null);
  /** Inline "new board" creation inside the picker (features.md §4). */
  const [creatingBoard, setCreatingBoard] = useState(false);
  const [newBoardTitle, setNewBoardTitle] = useState('');

  const boardsQuery = useQuery({
    queryKey: queryKeys.boards.mine(),
    queryFn: api.getMyBoards,
    enabled: visible,
  });

  /**
   * Save the pin. Itineraries with more than one day ask which day first
   * ("add to day from the map pin sheet"); everything else lands in the first
   * section, creating one on demand.
   */
  const pickBoard = async (board: MyBoard) => {
    if (!place || busyId) return;
    if (dayChoice?.boardId === board.id) {
      setDayChoice(null);
      return;
    }
    setBusyId(board.id);
    try {
      const detail = await api.getBoard(board.id);
      if (detail.sections.length > 1) {
        setDayChoice({
          boardId: board.id,
          days: detail.sections.map((section) => ({
            id: section.id,
            title: section.title,
          })),
        });
        return;
      }
      await addToBoard(board, detail.sections[0]?.id);
    } catch (err) {
      showToast(
        err instanceof ApiError ? err.message : UI_MESSAGES.COMMON.GENERIC_ERROR,
        'error',
      );
    } finally {
      setBusyId(null);
    }
  };

  const addToBoard = async (board: MyBoard, chosenSectionId?: string) => {
    if (!place || busyId) return;
    setBusyId(board.id);
    try {
      // Boards may not have a section yet — create the first one on demand.
      let sectionId = chosenSectionId;
      if (!sectionId) {
        const detail = await api.getBoard(board.id);
        sectionId = detail.sections[0]?.id;
      }
      if (!sectionId) {
        const created = await api.createSection(
          board.id,
          board.boardType === 'ITINERARY' ? 'Day 1' : 'Saved',
        );
        sectionId = created.id;
      }
      await api.createItem(board.id, sectionId, {
        type: 'PLACE',
        title: place.name,
        description: place.catalogPlace?.shortDescription ?? place.formattedAddress ?? undefined,
        imageUrl: place.catalogPlace?.primaryImageUrl ?? undefined,
        placeCategory: place.catalogPlace?.category.name,
        placeId: place.placeId,
        lat: place.location?.lat,
        lng: place.location?.lng,
      });
      await queryClient.invalidateQueries({ queryKey: queryKeys.board(board.id) });
      showToast(UI_MESSAGES.BOARDS.SAVED_TO_BOARD(board.title), 'success');
      onClose();
    } catch (err) {
      showToast(
        err instanceof ApiError ? err.message : UI_MESSAGES.COMMON.GENERIC_ERROR,
        'error',
      );
    } finally {
      setBusyId(null);
    }
  };

  /**
   * Create a board on the spot and drop the place into it — the picker must
   * never dead-end on "you have no boards yet" (features.md §4).
   */
  const createBoardAndSave = async () => {
    if (!place || busyId) return;
    const title = newBoardTitle.trim();
    if (!title) return;
    setBusyId('new');
    try {
      const board = await api.createBoard({
        title,
        boardType: 'ITINERARY',
        visibility: 'PRIVATE',
      });
      const section = await api.createSection(board.id, 'Day 1');
      await api.createItem(board.id, section.id, {
        type: 'PLACE',
        title: place.name,
        description: place.catalogPlace?.shortDescription ?? place.formattedAddress ?? undefined,
        imageUrl: place.catalogPlace?.primaryImageUrl ?? undefined,
        placeCategory: place.catalogPlace?.category.name,
        placeId: place.placeId,
        lat: place.location?.lat,
        lng: place.location?.lng,
      });
      await queryClient.invalidateQueries({ queryKey: queryKeys.boards.mine() });
      await queryClient.invalidateQueries({ queryKey: queryKeys.board(board.id) });
      setCreatingBoard(false);
      setNewBoardTitle('');
      showToast(UI_MESSAGES.BOARDS.SAVED_TO_BOARD(board.title), 'success');
      onClose();
    } catch (err) {
      showToast(
        err instanceof ApiError
          ? err.message
          : UI_MESSAGES.BOARDS.BOARD_CREATE_FAILED,
        'error',
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.modalOverlay} onPress={onClose}>
        <Pressable
          style={[styles.modalCard, { backgroundColor: theme.background }]}
          onPress={(e) => e.stopPropagation()}
        >
          <View style={styles.modalHead}>
            <ThemedText type="subtitle">{UI_MESSAGES.BOARDS.SAVE_TO_BOARD}</ThemedText>
            <Pressable onPress={onClose} hitSlop={8}>
              <Ionicons name="close" size={20} color={theme.textSecondary} />
            </Pressable>
          </View>

          {/* Inline create-new-board (features.md §4 — "Save to..." picker with
              create-new-board inline). */}
          {creatingBoard ? (
            <View style={styles.newBoardRow}>
              <ThemedInput
                style={[
                  styles.newBoardInput,
                  {
                    backgroundColor: theme.backgroundElement,
                    borderColor: theme.borderSubtle,
                    color: theme.text,
                  },
                ]}
                placeholder={UI_MESSAGES.BOARDS.BOARD_TITLE_PLACEHOLDER}
                placeholderTextColor={theme.textSecondary}
                value={newBoardTitle}
                onChangeText={setNewBoardTitle}
                autoFocus
                onSubmitEditing={() => void createBoardAndSave()}
                returnKeyType="done"
              />
              <Pressable
                onPress={() => void createBoardAndSave()}
                disabled={busyId !== null || newBoardTitle.trim() === ''}
                style={({ pressed }) => [
                  styles.newBoardBtn,
                  { backgroundColor: theme.primary },
                  pressed && { opacity: 0.8 },
                ]}
              >
                {busyId === 'new' ? (
                  <ActivityIndicator size="small" color={theme.onPrimary} />
                ) : (
                  <ThemedText type="smallBold" style={{ color: theme.onPrimary }}>
                    {UI_MESSAGES.BOARDS.CREATE_AND_SAVE}
                  </ThemedText>
                )}
              </Pressable>
            </View>
          ) : (
            <Pressable
              onPress={() => setCreatingBoard(true)}
              style={({ pressed }) => [
                styles.newBoardTrigger,
                {
                  backgroundColor: pressed
                    ? theme.backgroundElement
                    : theme.surfaceCard,
                  borderColor: theme.borderSubtle,
                },
              ]}
            >
              <Ionicons name="add-circle-outline" size={18} color={theme.primary} />
              <ThemedText type="smallBold" style={{ color: theme.primary }}>
                {UI_MESSAGES.BOARDS.NEW_BOARD_INLINE}
              </ThemedText>
            </Pressable>
          )}

          {boardsQuery.isPending ? (
            <LoadingSection for="boards" />
          ) : (boardsQuery.data ?? []).length === 0 ? (
            <ThemedText type="small" themeColor="textSecondary" style={{ textAlign: 'center' }}>
              {UI_MESSAGES.BOARDS.NO_BOARDS_YET}
            </ThemedText>
          ) : (
            <ScrollView style={styles.modalList} showsVerticalScrollIndicator={false}>
              {(boardsQuery.data ?? []).map((board) => (
                <View key={board.id} style={styles.boardGroup}>
                <Pressable
                  onPress={() => void pickBoard(board)}
                  disabled={busyId !== null}
                  style={({ pressed }) => [
                    styles.boardRow,
                    {
                      backgroundColor: pressed ? theme.backgroundElement : theme.surfaceCard,
                      borderColor: theme.borderSubtle,
                    },
                  ]}
                >
                  <View style={[styles.boardThumb, { backgroundColor: theme.backgroundElement }]}>
                    <Ionicons name="grid-outline" size={16} color={theme.primary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <ThemedText type="smallBold" numberOfLines={1}>
                      {board.title}
                    </ThemedText>
                    <ThemedText type="small" themeColor="textSecondary" numberOfLines={1} style={{ fontSize: 11 }}>
                      {board.destination ?? (board.visibility === 'PRIVATE' ? 'Private' : 'Public')} ·{' '}
                      {board.itemCount} items
                    </ThemedText>
                  </View>
                  {busyId === board.id ? (
                    <ActivityIndicator size="small" color={theme.primary} />
                  ) : (
                    <Ionicons
                      name={dayChoice?.boardId === board.id ? 'chevron-up' : 'add-circle-outline'}
                      size={20}
                      color={theme.primary}
                    />
                  )}
                </Pressable>
                {dayChoice?.boardId === board.id ? (
                  <View style={styles.dayChoiceRow}>
                    <ThemedText type="small" themeColor="textSecondary" style={{ fontSize: 11 }}>
                      {UI_MESSAGES.BOARDS.SAVE_TO_DAY}
                    </ThemedText>
                    {dayChoice.days.map((day) => (
                      <Pressable
                        key={day.id}
                        onPress={() => void addToBoard(board, day.id)}
                        disabled={busyId !== null}
                        style={[
                          styles.dayChip,
                          { backgroundColor: theme.primaryContainer },
                        ]}
                      >
                        <ThemedText
                          type="smallBold"
                          style={{ color: theme.primaryDark, fontSize: 12 }}
                        >
                          {day.title}
                        </ThemedText>
                      </Pressable>
                    ))}
                  </View>
                ) : null}
                </View>
              ))}
            </ScrollView>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
    padding: Spacing.three,
  },
  modalCard: {
    borderRadius: Radius.xl,
    padding: Spacing.four,
    gap: Spacing.three,
    maxHeight: '70%',
  },
  modalHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  newBoardTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderWidth: 1,
    borderRadius: Radius.lg,
    paddingHorizontal: Spacing.two + Spacing.half,
    paddingVertical: Spacing.two,
  },
  newBoardRow: { gap: Spacing.two, marginBottom: Spacing.two },
  newBoardInput: {
    borderWidth: 1,
    borderRadius: Radius.lg,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    fontSize: 15,
  },
  newBoardBtn: {
    borderRadius: Radius.lg,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + Spacing.half,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalList: { gap: Spacing.two },
  boardGroup: { gap: 0 },
  dayChoiceRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.one + Spacing.half,
    paddingLeft: Spacing.two,
    paddingBottom: Spacing.two,
  },
  dayChip: {
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.two + Spacing.half,
    paddingVertical: Spacing.one,
  },
  boardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderWidth: 1,
    borderRadius: Radius.lg,
    padding: Spacing.two + Spacing.half,
    marginBottom: Spacing.two,
  },
  boardThumb: {
    width: 40,
    height: 40,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
