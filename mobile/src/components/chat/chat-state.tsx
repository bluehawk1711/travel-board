import { Ionicons } from '@/components/ui/brand-icons';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export function ChatState({
  title,
  description,
  action,
  onAction,
  error = false,
}: {
  title: string;
  description: string;
  action?: string;
  onAction?: () => void;
  error?: boolean;
}) {
  const theme = useTheme();
  return (
    <View style={styles.state}>
      <View style={[styles.icon, { backgroundColor: theme.chatMuted }]}>
        <Ionicons
          name={error ? 'cloud-offline-outline' : 'chatbubbles-outline'}
          size={30}
          color={theme.chatAccent}
        />
      </View>
      <ThemedText style={styles.title}>{title}</ThemedText>
      <ThemedText themeColor="textSecondary" style={styles.description}>
        {description}
      </ThemedText>
      {action && onAction ? (
        <Pressable
          accessibilityRole="button"
          onPress={onAction}
          style={({ pressed }) => [
            styles.action,
            { backgroundColor: theme.chatAccent },
            pressed && { opacity: 0.7 },
          ]}
        >
          <ThemedText type="smallBold" style={{ color: theme.chatOnAccent }}>
            {action}
          </ThemedText>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  state: {
    alignItems: 'center',
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.six,
    gap: Spacing.two,
  },
  icon: {
    width: 68,
    height: 68,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.two,
  },
  title: {
    fontSize: 20,
    lineHeight: 28,
    fontWeight: '700',
    textAlign: 'center',
  },
  description: {
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
    maxWidth: 300,
  },
  action: {
    marginTop: Spacing.two,
    minHeight: 46,
    borderRadius: 24,
    paddingHorizontal: Spacing.four,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
