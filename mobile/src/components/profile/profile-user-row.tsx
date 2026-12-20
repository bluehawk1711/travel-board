import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { FollowUser } from '@/lib/types';

/** Compact person row shared by followers, following and follow requests. */
export function ProfileUserRow({
  user,
  onPress,
  trailing,
  subtitle,
}: {
  user: FollowUser;
  onPress?: () => void;
  trailing?: ReactNode;
  /** Overrides the default @username / home-base line. */
  subtitle?: string | null;
}) {
  const theme = useTheme();
  const handle = user.username ? `@${user.username}` : null;
  const secondary =
    subtitle ??
    [handle, user.bio?.trim() || user.homeBase?.trim()].filter(Boolean).join(' · ') ??
    '';

  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole={onPress ? 'button' : undefined}
        accessibilityLabel={user.name}
        disabled={!onPress}
        onPress={onPress}
        style={({ pressed }) => [styles.identity, pressed && styles.pressed]}
      >
        <Avatar name={user.name} uri={user.avatarUrl} size={46} />
        <View style={styles.copy}>
          <ThemedText type="smallBold" numberOfLines={1}>{user.name}</ThemedText>
          {secondary ? (
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={1} style={styles.sub}>
              {secondary}
            </ThemedText>
          ) : null}
        </View>
      </Pressable>
      {trailing ? <View style={styles.trailing}>{trailing}</View> : null}
      {onPress && !trailing ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Open ${user.name}`}
          onPress={onPress}
          hitSlop={12}
          style={styles.chevron}
        >
          <View style={{ width: 1, height: 1, backgroundColor: theme.borderSubtle }} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    minHeight: 62,
    paddingVertical: Spacing.one,
  },
  identity: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.two + 2, minWidth: 0 },
  copy: { flex: 1, gap: 1, minWidth: 0 },
  sub: { fontSize: 12, lineHeight: 16 },
  trailing: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  chevron: { padding: Spacing.one },
  pressed: { opacity: 0.7 },
});
