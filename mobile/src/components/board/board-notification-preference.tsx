import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Switch, View } from 'react-native';
import type { BoardNotificationSettings } from '@travel-board/shared';
import { ThemedText } from '@/components/themed-text';
import { LoadingSection } from '@/components/ui/loading-section';
import { PillButton } from '@/components/ui/pill-button';
import { tripStyles } from '@/components/board/workspace-controls';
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
    <View style={tripStyles.stack}>
      <View style={tripStyles.row}>
        <View style={tripStyles.grow}>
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
