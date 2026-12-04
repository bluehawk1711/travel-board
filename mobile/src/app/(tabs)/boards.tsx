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
import { ThemedText } from '@/components/themed-text';
import { Chip, PillButton } from '@/components/ui/pill-button';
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
    () => (scope === 'mine' ? mineQuery.data ?? [] : savedQuery.data ?? []),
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
      <ScreenHeader variant="large" title={UI_MESSAGES.BOARDS.ALL_TITLE} />

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.chips}>
          <Chip
            label={UI_MESSAGES.BOARDS.FILTER_MINE}
            active={scope === 'mine'}
            onPress={() => setScope('mine')}
          />
          <Chip
            label={UI_MESSAGES.BOARDS.FILTER_SAVED}
            active={scope === 'saved'}
            onPress={() => setScope('saved')}
          />
        </View>

        {failed ? (
          <ThemedText themeColor="textSecondary" style={styles.centerText}>
            {UI_MESSAGES.BOARDS.LOAD_FAILED}
          </ThemedText>
        ) : loading ? (
          <LoadingSection for="boards" />
        ) : cards.length === 0 ? (
          <View style={styles.empty}>
            <ThemedText themeColor="textSecondary" style={styles.centerText}>
              {scope === 'mine'
                ? UI_MESSAGES.BOARDS.EMPTY_MINE
                : UI_MESSAGES.BOARDS.EMPTY_SAVED}
            </ThemedText>
            {scope === 'mine' ? (
              <PillButton
                label={UI_MESSAGES.BOARDS.CREATE_FIRST}
                onPress={() => router.push('/board/create')}
              />
            ) : null}
          </View>
        ) : (
          <BoardMasonry
            cards={cards}
            onPress={(id) => router.push(`/board/${id}`)}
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
  chips: { flexDirection: 'row', gap: Spacing.two, paddingBottom: Spacing.two },
  centerText: { textAlign: 'center', paddingVertical: Spacing.five },
  loader: { paddingVertical: Spacing.four },
  empty: { alignItems: 'center', gap: Spacing.three },
  footerSpace: { height: 120 },
});
