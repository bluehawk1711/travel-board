import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@/components/ui/brand-icons';
import { IconButton } from '@/components/ui/icon-button';
import { DatePickerSheet, dateValue, parseDateValue } from '@/components/ui/date-picker-sheet';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export function calendarValue(date: Date) {
  return dateValue(date);
}

export function CalendarField({ label, value, onChange, minimum, maximum, clearable = true }: {
  label: string; value: string; onChange: (value: string) => void; minimum?: string; maximum?: string; clearable?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const theme = useTheme();
  const selected = value ? parseDateValue(value) : new Date();

  return (
    <View style={styles.field}>
      <ThemedText type="smallBold">{label}</ThemedText>
      <View style={[styles.control, { borderColor: theme.borderSubtle, backgroundColor: theme.backgroundElement }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={`${label}, ${value || 'choose a date'}`} onPress={() => setOpen(true)} style={styles.trigger}>
          <Ionicons name="calendar-outline" color={theme.textSecondary} size={18} />
          <ThemedText numberOfLines={1} type="small" themeColor={value ? 'text' : 'textSecondary'}>
            {value ? selected.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : 'Choose date'}
          </ThemedText>
        </Pressable>
        {clearable && value ? <IconButton icon="close" label={`Clear ${label.toLowerCase()}`} onPress={() => onChange('')} /> : null}
      </View>
      <DatePickerSheet
        visible={open}
        title={label}
        value={value}
        minimum={minimum}
        maximum={maximum}
        onApply={({ date }) => { onChange(date); setOpen(false); }}
        onClose={() => setOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  field: { flex: 1, minWidth: 0, gap: Spacing.one },
  control: { minHeight: 48, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: Radius.md },
  trigger: { flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.two, gap: Spacing.two },
});
