import { AppSheet } from '@/components/ui/app-sheet';
import { Ionicons } from '@/components/ui/brand-icons';
import { useQuery } from '@tanstack/react-query';
import { StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { LoadingSection } from '@/components/ui/loading-section';
import { EmptySection } from '@/components/ui/empty-section';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import { queryKeys } from '@/lib/query-keys';
import type { ReactionTarget } from '@/lib/types';

/**
 * "Who reacted" — the sheet behind a reaction count chip (Wanderlog's
 * `ReactionsBottomSheet`). One request per open, permission-checked server-side
 * with the same rules as the counts.
 */
export function ReactorsSheet({
  visible,
  targetType,
  targetId,
  onClose,
}: {
  visible: boolean;
  targetType: ReactionTarget;
  targetId: string | null;
  onClose: () => void;
}) {
  const theme = useTheme();

  const query = useQuery({
    queryKey: queryKeys.reactionReactors(targetType, targetId ?? ''),
    queryFn: () => api.getReactionReactors(targetType, String(targetId)),
    enabled: visible && Boolean(targetId),
  });

  const groups = query.data?.groups ?? [];

  return (
    <AppSheet visible={visible} title="Reactions" onClose={onClose}>
      {query.isPending ? (
        <LoadingSection for="reactions" compact />
      ) : query.isError ? (
        <EmptySection icon="cloud-offline-outline" title="Couldn't load reactions" action="Try again" onAction={() => void query.refetch()} />
      ) : groups.length === 0 ? (
        <View style={styles.empty}>
          <Ionicons name="happy-outline" size={24} color={theme.textSecondary} />
          <ThemedText type="small" themeColor="textSecondary">
            No reactions yet
          </ThemedText>
        </View>
      ) : (
        <View>
          {groups.map((group) => (
            <View key={group.emoji} style={styles.group}>
              <View style={styles.groupHead}>
                <ThemedText style={styles.groupEmoji}>{group.emoji}</ThemedText>
                <ThemedText type="smallBold" themeColor="textSecondary">
                  {group.users.length}
                </ThemedText>
              </View>
              {group.users.map((user) => (
                <View
                  key={`${group.emoji}:${user.id}`}
                  style={[
                    styles.userRow,
                    { borderColor: theme.borderSubtle },
                  ]}
                >
                  <Avatar uri={user.avatarUrl} name={user.name} size={30} />
                  <ThemedText type="smallBold" numberOfLines={1} style={styles.userName}>
                    {user.name}
                  </ThemedText>
                </View>
              ))}
            </View>
          ))}
        </View>
      )}
    </AppSheet>
  );
}

const styles = StyleSheet.create({
  empty: { alignItems: 'center', gap: Spacing.one, paddingVertical: Spacing.four },
  group: { gap: Spacing.one, marginBottom: Spacing.two },
  groupHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  groupEmoji: { fontSize: 18 },
  userRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.one,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  userName: { flex: 1 },
});
