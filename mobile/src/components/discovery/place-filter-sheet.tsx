import { AppSheet } from '@/components/ui/app-sheet';
import { Ionicons } from '@/components/ui/brand-icons';
import { PillButton } from '@/components/ui/pill-button';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { hapticFeedback } from '@/lib/haptics';
import { Pressable, StyleSheet, View } from 'react-native';

export interface PlaceFilterOption {
  value: string;
  label: string;
}

export function PlaceFilterSheet({
  visible,
  options,
  value,
  onChange,
  onClose,
}: {
  visible: boolean;
  options: readonly PlaceFilterOption[];
  value: string | null;
  onChange: (value: string | null) => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const rows = [{ value: '', label: 'All places' }, ...options];

  return (
    <AppSheet visible={visible} title="Filter places" onClose={onClose}>
      <View style={styles.list} accessibilityRole="radiogroup">
        {rows.map((option, index) => {
          const selected = (value ?? '') === option.value;
          return (
            <Pressable
              key={option.value || 'all'}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              onPress={() => {
                if (selected) return;
                hapticFeedback('selection');
                onChange(option.value || null);
              }}
              style={({ pressed }) => [
                styles.row,
                index < rows.length - 1 && { borderBottomColor: theme.borderSubtle, borderBottomWidth: StyleSheet.hairlineWidth },
                pressed && { backgroundColor: theme.backgroundElement },
              ]}
            >
              <View style={styles.copy}>
                <ThemedText type={selected ? 'smallBold' : 'small'}>{option.label}</ThemedText>
                {index === 0 ? <ThemedText type="small" themeColor="textSecondary">Browse every category</ThemedText> : null}
              </View>
              <Ionicons
                name={selected ? 'checkmark-circle' : 'ellipse-outline'}
                size={22}
                color={selected ? theme.primary : theme.textSecondary}
              />
            </Pressable>
          );
        })}
      </View>
      <PillButton label="Show places" onPress={onClose} />
    </AppSheet>
  );
}

const styles = StyleSheet.create({
  list: { marginHorizontal: -Spacing.four },
  row: { minHeight: 58, paddingHorizontal: Spacing.four, paddingVertical: Spacing.two, flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  copy: { flex: 1, gap: 2 },
});
