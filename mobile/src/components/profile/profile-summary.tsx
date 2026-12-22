import { Pressable, StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type ProfileStat = {
  label: string;
  value: number | null | undefined;
  onPress?: () => void;
};

function formatCount(value: number | null | undefined): string {
  const n = value ?? 0;
  if (n < 1000) return String(n);
  const k = n / 1000;
  return `${k >= 10 ? Math.round(k) : Math.round(k * 10) / 10}k`;
}

/**
 * Shared profile identity block: avatar on the left; name on the right with
 * the Boards / Followers / Following stats underneath. Bio and interest tags
 * follow below. Used by personal and public profile views.
 */
export function ProfileSummary({
  name,
  avatarUrl,
  homeBase,
  bio,
  interests = [],
  stats,
}: {
  name: string;
  avatarUrl?: string | null;
  homeBase?: string | null;
  bio?: string | null;
  interests?: readonly string[];
  stats: ProfileStat[];
}) {
  const theme = useTheme();
  return (
    <View style={styles.wrap}>
      <View style={styles.top}>
        <Avatar name={name} uri={avatarUrl} size={82} />
        <View style={styles.identity}>
          <ThemedText accessibilityRole="header" style={styles.name} numberOfLines={2}>
            {name}
          </ThemedText>
          {homeBase ? (
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
              {homeBase}
            </ThemedText>
          ) : null}
          <View style={styles.stats}>
            {stats.map((stat) => (
              <Pressable
                key={stat.label}
                accessibilityRole={stat.onPress ? 'button' : undefined}
                accessibilityLabel={`${stat.label}: ${formatCount(stat.value)}`}
                disabled={!stat.onPress}
                onPress={stat.onPress}
                style={({ pressed }) => [styles.stat, pressed && styles.pressed]}
              >
                <ThemedText style={styles.statValue}>{formatCount(stat.value)}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary" style={styles.statLabel}>
                  {stat.label}
                </ThemedText>
              </Pressable>
            ))}
          </View>
        </View>
      </View>

      {bio || interests.length > 0 ? (
        <View style={styles.copy}>
          {bio ? (
            <ThemedText type="small" themeColor="textSecondary" style={styles.bio}>
              {bio}
            </ThemedText>
          ) : null}
          {interests.length > 0 ? (
            <View style={styles.tags}>
              {interests.slice(0, 5).map((interest) => (
                <View
                  key={interest}
                  style={[styles.tag, { backgroundColor: theme.backgroundElement }]}
                >
                  <ThemedText type="small" themeColor="textSecondary" style={styles.tagText}>
                    {interest}
                  </ThemedText>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.three },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.three },
  identity: { flex: 1, minWidth: 0, gap: 2 },
  stats: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.four,
    marginTop: Spacing.two,
  },
  stat: { alignItems: 'flex-start', justifyContent: 'center', gap: 1 },
  statValue: { fontSize: 19, lineHeight: 23, fontWeight: '800', letterSpacing: -0.2 },
  statLabel: { fontSize: 11, lineHeight: 15 },
  copy: { gap: Spacing.one },
  name: { fontSize: 22, lineHeight: 27, fontWeight: '800', letterSpacing: -0.4 },
  bio: { lineHeight: 20 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.one, marginTop: 2 },
  tag: {
    paddingHorizontal: Spacing.two + 2,
    paddingVertical: 5,
    borderRadius: Radius.full,
  },
  tagText: { fontSize: 11, lineHeight: 15, fontWeight: '600' },
  pressed: { opacity: 0.65 },
});
