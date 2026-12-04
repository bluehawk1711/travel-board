import DateTimePicker from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@/components/ui/brand-icons';
import { IconButton } from '@/components/ui/icon-button';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useResolvedScheme, useTheme } from '@/hooks/use-theme';

function parseDate(value: string) {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day);
}

export function calendarValue(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function CalendarField({ label, value, onChange, minimum, maximum, clearable = true }: {
  label: string; value: string; onChange: (value: string) => void; minimum?: string; maximum?: string; clearable?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const theme = useTheme();
  const scheme = useResolvedScheme();
  const selected = value ? parseDate(value) : new Date();
  const minimumDate = minimum ? parseDate(minimum) : undefined;
  const maximumDate = maximum ? parseDate(maximum) : undefined;
  const initial = minimumDate && selected < minimumDate ? minimumDate : maximumDate && selected > maximumDate ? maximumDate : selected;

  return (
    <View style={styles.field}>
      <ThemedText type="smallBold">{label}</ThemedText>
      <View style={[styles.control, { borderColor: theme.borderSubtle, backgroundColor: theme.backgroundElement }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={`${label}, ${value || 'choose a date'}`} onPress={() => setOpen((current) => !current)} style={styles.trigger}>
          <Ionicons name="calendar-outline" color={theme.textSecondary} size={18} />
          <ThemedText numberOfLines={1} type="small" themeColor={value ? 'text' : 'textSecondary'}>
            {value ? selected.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : 'Choose date'}
          </ThemedText>
        </Pressable>
        {clearable && value ? <IconButton icon="close" label={`Clear ${label.toLowerCase()}`} onPress={() => { setOpen(false); onChange(''); }} /> : null}
      </View>
      {open ? <DateTimePicker
        value={initial}
        mode="date"
        display={Platform.OS === 'ios' ? 'inline' : 'default'}
        minimumDate={minimumDate}
        maximumDate={maximumDate}
        themeVariant={scheme}
        onChange={(event, next) => {
          if (Platform.OS === 'android' || event.type === 'dismissed') setOpen(false);
          if (event.type === 'set' && next) onChange(calendarValue(next));
        }}
      /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { flex: 1, minWidth: 0, gap: Spacing.one },
  control: { minHeight: 48, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: Radius.md },
  trigger: { flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.two, gap: Spacing.two },
});
