import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Keyboard, Pressable, StyleSheet, View } from 'react-native';
import { canEditBoard, UI_MESSAGES } from '@travel-board/shared';

import { AppSheet } from '@/components/ui/app-sheet';
import { ThemedText } from '@/components/themed-text';
import { Ionicons } from '@/components/ui/brand-icons';
import { LoadingSection } from '@/components/ui/loading-section';
import { Chip, PillButton } from '@/components/ui/pill-button';
import { ThemedInput } from '@/components/ui/themed-input';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, ApiError } from '@/lib/api';
import type { BoardDetail } from '@/lib/board-types';
import { queryKeys } from '@/lib/query-keys';
import { useToastStore } from '@/lib/toast-store';
import type { MyBoard, PlaceResult } from '@/lib/types';

export function AddToBoardModal({ visible, place, onClose }: {
  visible: boolean;
  place: PlaceResult | null;
  onClose: () => void;
}) {
  const theme = useTheme();
  const router = useRouter();
  const queryClient = useQueryClient();
  const showToast = useToastStore((state) => state.showToast);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [dayChoice, setDayChoice] = useState<BoardDetail | null>(null);
  const [creatingBoard, setCreatingBoard] = useState(false);
  const [newBoardTitle, setNewBoardTitle] = useState('');
  const [createdBoard, setCreatedBoard] = useState<BoardDetail | null>(null);
  const [addedBoard, setAddedBoard] = useState<BoardDetail | null>(null);
  const [duplicate, setDuplicate] = useState<BoardDetail | null>(null);
  const [boardSearch, setBoardSearch] = useState('');
  const boards = useQuery({
    queryKey: queryKeys.boards.mine(),
    queryFn: api.getMyBoards,
    enabled: visible,
  });
  const editable = (boards.data ?? [])
    .filter((board) => !board.archivedAt && canEditBoard(board))
    .filter((board) => {
      const q = boardSearch.trim().toLowerCase();
      return !q || `${board.title} ${board.destination ?? ''}`.toLowerCase().includes(q);
    });

  function close() {
    Keyboard.dismiss();
    setCreatingBoard(false);
    setNewBoardTitle('');
    setDayChoice(null);
    setCreatedBoard(null);
    setAddedBoard(null);
    setDuplicate(null);
    setBoardSearch('');
    onClose();
  }

  async function savePlace(board: BoardDetail, sectionId?: string) {
    if (!place) return;
    const catalog = place.catalogPlace;
    let selectedLocation = place.location;
    let selectedName = place.name;
    let selectedAddress = place.formattedAddress;
    if (!selectedLocation && place.providerReference) {
      const details = await api.getProviderPlaceDetails(
        place.providerReference,
        place.providerReference.sessionId,
      );
      if (!details.location) throw new ApiError(UI_MESSAGES.BOARDS.SAVE_ITEM_FAILED, 503);
      selectedLocation = {
        lat: details.location.latitude,
        lng: details.location.longitude,
      };
      selectedName = details.name || selectedName;
      selectedAddress = details.formattedAddress || selectedAddress;
    }
    const photos = catalog && !place.providerReference ? await api.getCatalogPhotos(catalog.id).catch(() => []) : [];
    const photo = photos.find(({ primary, publicUrl }) => primary || publicUrl === catalog?.primaryImageUrl);
    const target = sectionId ?? board.sections[0]?.id ?? (
      await api.createSection(board.id, board.boardType === 'ITINERARY' ? 'Day 1' : 'Saved')
    ).id;
    await api.createItem(board.id, target, {
      type: 'PLACE',
      title: selectedName,
      description: place.catalogPlace?.shortDescription ?? selectedAddress ?? undefined,
      imageUrl: photo?.publicUrl,
      placeCategory: place.catalogPlace?.category.name,
      placeId: place.placeId,
      lat: selectedLocation?.lat,
      lng: selectedLocation?.lng,
      visit: catalog ? {
        city: catalog.city.name, country: catalog.country?.name,
        providerAttribution: place.attribution?.join(', ') ?? null,
        photoCredit: photo ? { sourceUrl: photo.sourceUrl, licenseUrl: photo.licenseUrl, attribution: photo.attribution } : null,
      } : undefined,
    });
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.board(board.id) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.boards.mine() }),
    ]);
    showToast(UI_MESSAGES.BOARDS.SAVED_TO_BOARD(board.title), 'success');
    setAddedBoard(board);
  }

  async function run(id: string, action: () => Promise<void>) {
    if (!place || busyId) return;
    setBusyId(id);
    try {
      await action();
    } catch (error) {
      showToast(error instanceof ApiError ? error.message : UI_MESSAGES.BOARDS.SAVE_ITEM_FAILED, 'error');
    } finally {
      setBusyId(null);
    }
  }

  function hasPlace(detail: BoardDetail) {
    if (!place) return false;
    const ids = [place.placeId, place.catalogPlace?.id].filter(Boolean);
    return detail.sections.some((section) => section.items.some((item) => item.placeId != null && ids.includes(item.placeId)));
  }

  function chooseBoard(board: MyBoard) {
    if (board.id === dayChoice?.id && !duplicate) {
      setDayChoice(null);
      return;
    }
    setDuplicate(null);
    void run(board.id, async () => {
      const detail = await api.getBoard(board.id);
      if (detail.sections.length > 1) setDayChoice(detail);
      if (hasPlace(detail)) {
        setDuplicate(detail);
        return;
      }
      if (detail.sections.length <= 1) await savePlace(detail);
    });
  }

  function createAndSave() {
    if (!newBoardTitle.trim()) return;
    Keyboard.dismiss();
    void run('new', async () => {
      let board = createdBoard;
      if (!board) {
        board = await api.createBoard({
          title: newBoardTitle.trim(),
          dayCount: 1,
          boardType: 'ITINERARY',
          visibility: 'PRIVATE',
        });
        setCreatedBoard(board);
        void queryClient.invalidateQueries({ queryKey: queryKeys.boards.mine() });
      }
      await savePlace(board);
    });
  }

  if (addedBoard) {
    return (
      <AppSheet visible={visible} title={UI_MESSAGES.BOARDS.SAVE_TO_BOARD} onClose={close}>
        <View style={[styles.addedCard, { backgroundColor: theme.successContainer, borderColor: theme.borderSubtle }]}>
          <Ionicons name="checkmark-circle" size={26} color={theme.success} />
          <View style={styles.boardTitle}>
            <ThemedText type="smallBold">Added to {addedBoard.title}</ThemedText>
            {place ? <ThemedText type="small" themeColor="textSecondary">{place.name}</ThemedText> : null}
          </View>
        </View>
        <PillButton
          label="View Board"
          onPress={() => {
            const id = addedBoard.id;
            close();
            router.push({ pathname: '/board/[id]', params: { id } });
          }}
        />
        <PillButton label="Done" variant="secondary" onPress={close} />
      </AppSheet>
    );
  }

  return (
    <AppSheet visible={visible} title={UI_MESSAGES.BOARDS.SAVE_TO_BOARD} onClose={close}>
      {place ? <ThemedText type="small" themeColor="textSecondary">{place.name}</ThemedText> : null}
      {duplicate ? (
        <View style={[styles.addedCard, { backgroundColor: theme.warningContainer, borderColor: theme.borderSubtle }]}>
          <Ionicons name="information-circle-outline" size={24} color={theme.warning} />
          <View style={styles.boardTitle}>
            <ThemedText type="smallBold">Already on {duplicate.title}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              View the existing stop or add another visit.
            </ThemedText>
          </View>
        </View>
      ) : null}
      {duplicate ? (
        <View style={styles.duplicateActions}>
          <PillButton
            variant="secondary"
            label="View existing"
            onPress={() => {
              const id = duplicate.id;
              close();
              router.push({ pathname: '/board/[id]', params: { id } });
            }}
          />
          <PillButton
            label={dayChoice && dayChoice.sections.length > 1 ? 'Choose a day' : 'Add another visit'}
            loading={busyId === duplicate.id}
            disabled={busyId !== null}
            onPress={() => {
              const target = duplicate;
              if (dayChoice && dayChoice.sections.length > 1) {
                setDuplicate(null);
                return;
              }
              setDuplicate(null);
              void run(target.id, () => savePlace(target));
            }}
          />
        </View>
      ) : null}
      {!creatingBoard && !duplicate && !addedBoard && (
        <ThemedInput
          accessibilityLabel="Search boards"
          placeholder="Search boards"
          value={boardSearch}
          onChangeText={setBoardSearch}
          style={[styles.input, { backgroundColor: theme.backgroundElement, borderColor: theme.borderSubtle, color: theme.text }]}
        />
      )}
      {!creatingBoard && !duplicate && (boards.isPending ? <LoadingSection for="boards" /> : boards.isError ? (
        <PillButton label="Retry boards" variant="ghost" onPress={() => void boards.refetch()} />
      ) : editable.length === 0 ? (
        <ThemedText type="small" themeColor="textSecondary">
          {boardSearch.trim() ? 'No boards match that search.' : UI_MESSAGES.BOARDS.NO_BOARDS_YET}
        </ThemedText>
      ) : editable.map((board) => (
        <View key={board.id} style={styles.boardGroup}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: dayChoice?.id === board.id, disabled: busyId !== null }}
            onPress={() => chooseBoard(board)}
            disabled={busyId !== null}
            style={({ pressed }) => [styles.boardRow, { backgroundColor: pressed ? theme.backgroundSelected : theme.backgroundElement, borderColor: theme.borderSubtle }]}
          >
            <Ionicons name="grid-outline" size={21} color={theme.text} />
            <View style={styles.boardTitle}>
              <ThemedText type="smallBold" numberOfLines={1}>{board.title}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>{board.destination ?? (board.visibility === 'PRIVATE' ? 'Private' : 'Public')}</ThemedText>
            </View>
            <Ionicons name={dayChoice?.id === board.id ? 'chevron-up' : 'chevron-forward'} size={18} color={theme.textSecondary} />
          </Pressable>
          {dayChoice?.id === board.id && !duplicate ? (
            <View style={styles.days}>
              <ThemedText type="small" themeColor="textSecondary">{UI_MESSAGES.BOARDS.SAVE_TO_DAY}</ThemedText>
              <View style={styles.dayChoices}>
                {dayChoice.sections.map((day) => (
                  <Chip key={day.id} label={day.title} active={false} disabled={busyId !== null} onPress={() => void run(board.id, () => savePlace(dayChoice, day.id))} />
                ))}
              </View>
            </View>
          ) : null}
        </View>
      )))}
      {creatingBoard && !addedBoard ? (
        <View style={styles.create}>
          <ThemedInput
            accessibilityLabel={UI_MESSAGES.BOARDS.BOARD_TITLE_PLACEHOLDER}
            style={[styles.input, { backgroundColor: theme.backgroundElement, borderColor: theme.borderSubtle }]}
            placeholder={UI_MESSAGES.BOARDS.BOARD_TITLE_PLACEHOLDER}
            value={newBoardTitle}
            onChangeText={setNewBoardTitle}
            maxLength={120}
            editable={!busyId && !createdBoard}
            autoFocus
            onSubmitEditing={createAndSave}
            returnKeyType="done"
          />
          <PillButton label={UI_MESSAGES.BOARDS.CREATE_AND_SAVE} loading={busyId === 'new'} disabled={busyId !== null || !newBoardTitle.trim()} onPress={createAndSave} />
          <PillButton label="Back to boards" variant="ghost" disabled={busyId !== null} onPress={() => { Keyboard.dismiss(); setCreatingBoard(false); }} />
        </View>
      ) : (
        <PillButton label={UI_MESSAGES.BOARDS.NEW_BOARD_INLINE} variant="secondary" disabled={busyId !== null} onPress={() => setCreatingBoard(true)} icon={<Ionicons name="add" size={21} color={theme.text} />} />
      )}
    </AppSheet>
  );
}

const styles = StyleSheet.create({
  boardGroup: { gap: Spacing.two },
  boardRow: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.three,
    minHeight: 56, padding: Spacing.three, borderRadius: Radius.lg, borderWidth: StyleSheet.hairlineWidth,
  },
  boardTitle: { flex: 1, gap: Spacing.half },
  days: { gap: Spacing.two, paddingHorizontal: Spacing.two },
  dayChoices: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  create: { gap: Spacing.two },
  input: { minHeight: 48, borderWidth: StyleSheet.hairlineWidth, borderRadius: Radius.lg, paddingHorizontal: Spacing.three },
  addedCard: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, padding: Spacing.three, borderRadius: Radius.lg, borderWidth: StyleSheet.hairlineWidth },
  duplicateActions: { gap: Spacing.two },
});
