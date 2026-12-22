import { LoadingSection } from '@/components/ui/loading-section';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BoardMasonry } from '@/components/board-masonry';
import { myBoardCardModel, type BoardCardModel } from '@/components/board-card';
import { ScreenHeader } from '@/components/premium/screen-header';
import { AppSelect } from '@/components/ui/app-select';
import { EmptySection } from '@/components/ui/empty-section';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import { UI_MESSAGES } from '@travel-board/shared';
import { queryKeys } from '@/lib/query-keys';

type Scope = 'mine' | 'saved';

/**
 * All boards — every board the signed-in user owns or collaborates on, plus
 * the boards they saved. Reached from the bottom tab bar.
 */
export default function BoardsScreen() {
  const theme = useTheme();
  const router = useRouter();
  const [scope, setScope] = useState<Scope>('mine');

  const mineQuery = useQuery({
    queryKey: queryKeys.boards.mine(),
    queryFn: api.getMyBoards,
  });
  const savedQuery = useQuery({
    queryKey: queryKeys.savedBoards(),
    queryFn: api.getSavedBoards,
  });

  const boards = useMemo(
    () => (scope === 'mine' ? (mineQuery.data ?? []).filter((board) => board.role) : savedQuery.data ?? []),
    [scope, mineQuery.data, savedQuery.data],
  );
  const cards = useMemo<BoardCardModel[]>(
    () => boards.map((board, index) => myBoardCardModel(board, index)),
    [boards],
  );

  const loading = scope === 'mine' ? mineQuery.isLoading : savedQuery.isLoading;
  const failed = scope === 'mine' ? mineQuery.isError : savedQuery.isError;

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: theme.background }]}
      edges={['top', 'left', 'right']}
    >
      <ScreenHeader variant="large" title={UI_MESSAGES.BOARDS.ALL_TITLE} titleSize={24} />

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <AppSelect label="Board collection" hideLabel value={scope} onChange={setScope}
          options={[{ value: 'mine', label: UI_MESSAGES.BOARDS.FILTER_MINE }, { value: 'saved', label: UI_MESSAGES.BOARDS.FILTER_SAVED }]} />

        {failed ? (
          <EmptySection icon="cloud-offline-outline" title={UI_MESSAGES.BOARDS.LOAD_FAILED}
            action="Try again" onAction={() => void (scope === 'mine' ? mineQuery : savedQuery).refetch()} />
        ) : loading ? (
          <LoadingSection for="boards" />
        ) : cards.length === 0 ? (
          <EmptySection icon={scope === 'mine' ? 'grid-outline' : 'bookmark-outline'}
            title={scope === 'mine' ? UI_MESSAGES.BOARDS.EMPTY_MINE : UI_MESSAGES.BOARDS.EMPTY_SAVED}
            action={scope === 'mine' ? UI_MESSAGES.BOARDS.CREATE_FIRST : undefined}
            onAction={() => router.push('/board/create')} />
        ) : (
          <BoardMasonry
            cards={cards}
            onPress={(id) => router.push(
              scope === 'mine'
                ? { pathname: '/board/[id]', params: { id, entry: 'editor' } }
                : `/board/${id}`,
            )}
          />
        )}

        {/* Room for the floating bottom bar. */}
        <View style={styles.footerSpace} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, width: '100%', alignSelf: 'center', maxWidth: MaxContentWidth },
  content: { paddingHorizontal: Spacing.three, gap: Spacing.two },
  footerSpace: { height: 120 },
});
