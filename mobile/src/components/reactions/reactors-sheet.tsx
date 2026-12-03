import { Ionicons } from '@/components/ui/brand-icons';
import { useQuery } from '@tanstack/react-query';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { ThemedText } from '@/components/themed-text';
import { Radius, Shadows, Spacing } from '@/constants/theme';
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
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.overlay} onPress={onClose}>
        <Pressable
          style={[styles.sheet, { backgroundColor: theme.background }, Shadows.nav]}
          onPress={(event) => event.stopPropagation()}
        >
          <View style={styles.head}>
            <ThemedText type="subtitle">Reactions</ThemedText>
            <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Close">
              <Ionicons name="close" size={20} color={theme.textSecondary} />
            </Pressable>
          </View>

          {query.isPending ? (
            <ActivityIndicator color={theme.textSecondary} style={styles.loader} />
          ) : groups.length === 0 ? (
            <View style={styles.empty}>
              <Ionicons name="happy-outline" size={24} color={theme.textSecondary} />
              <ThemedText type="small" themeColor="textSecondary">
                No reactions yet
              </ThemedText>
            </View>
          ) : (
            <ScrollView style={styles.list} showsVerticalScrollIndicator={false}>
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
            </ScrollView>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.42)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.four,
  },
  sheet: {
    width: '100%',
    maxWidth: 380,
    maxHeight: '72%',
    borderRadius: Radius.xl,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  loader: { paddingVertical: Spacing.four },
  empty: { alignItems: 'center', gap: Spacing.one, paddingVertical: Spacing.four },
  list: { flexGrow: 0 },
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
