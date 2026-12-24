import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { StyleSheet, Switch, View } from 'react-native';
import type { BoardNotificationSettings } from '@travel-board/shared';
import { ThemedText } from '@/components/themed-text';
import { Ionicons } from '@/components/ui/brand-icons';
import { LoadingSection } from '@/components/ui/loading-section';
import { PillButton } from '@/components/ui/pill-button';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { collaborationApi } from '@/lib/api';
import { hapticFeedback } from '@/lib/haptics';

export function BoardNotificationPreference({
  boardId,
  viewerId,
}: {
  boardId: string;
  viewerId: string;
}) {
  const theme = useTheme();
  const client = useQueryClient();
  const key = ['board-notifications', boardId, viewerId] as const;
  const query = useQuery({
    queryKey: key,
    queryFn: () => collaborationApi.boardNotifications(boardId),
  });
  const save = useMutation({
    mutationFn: (muted: boolean) =>
      collaborationApi.updateBoardNotifications(boardId, muted),
    onMutate: async (muted) => {
      await client.cancelQueries({ queryKey: key });
      const previous = client.getQueryData<BoardNotificationSettings>(key);
      client.setQueryData(key, { muted });
      hapticFeedback('selection');
      return previous;
    },
    onError: (_, __, previous) => client.setQueryData(key, previous),
    onSettled: () => client.invalidateQueries({ queryKey: key }),
  });
  if (query.isPending) return <LoadingSection for="form" compact />;
  if (query.isError)
    return (
      <PillButton
        variant="ghost"
        label="Retry notification settings"
        onPress={() => void query.refetch()}
      />
    );
  return (
    <View style={styles.wrap}>
      <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
        <View style={[styles.iconBox, { backgroundColor: theme.backgroundElement }]}>
          <Ionicons name="notifications-off-outline" size={19} color={theme.text} />
        </View>
        <View style={styles.copy}>
          <ThemedText type="smallBold">Mute board push alerts</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Messages and in-app updates stay available.
          </ThemedText>
        </View>
        <Switch
          accessibilityLabel="Mute board push alerts"
          value={query.data.muted}
          disabled={save.isPending}
          onValueChange={(muted) => save.mutate(muted)}
          trackColor={{ false: theme.backgroundSelected, true: theme.primary }}
        />
      </View>
      {save.error ? (
        <ThemedText type="small" themeColor="danger" accessibilityRole="alert">
          {save.error.message}
        </ThemedText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.two },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.xl,
    padding: Spacing.three,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copy: { flex: 1, gap: 2 },
});
