import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { DateTimePicker } from '@/components/panelui/date-time-picker';
import { ThemedText } from '@/components/themed-text';
import { IconButton } from '@/components/ui/icon-button';
import { Ionicons } from '@/components/ui/brand-icons';
import { PillButton } from '@/components/ui/pill-button';
import { useTheme } from '@/hooks/use-theme';

export function DateTimeField({ label, value, onChange }: {
  label: string;
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  const theme = useTheme();
  const [editing, setEditing] = useState<Date | null>(null);
  const selected = value ? new Date(value) : null;
  const display = selected?.toLocaleString(undefined, {
    month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
  });
  return <View style={styles.field}>
    <ThemedText type="smallBold">{label}</ThemedText>
    <View style={[styles.control, { borderColor: theme.borderSubtle, backgroundColor: theme.backgroundElement }]}>
      <Pressable
        style={styles.trigger}
        accessibilityRole="button"
        accessibilityLabel={display ? `${label}, ${display}` : label}
        accessibilityState={{ expanded: Boolean(editing) }}
        onPress={() => setEditing(editing ? null : selected ?? new Date())}
      >
        <Ionicons name="calendar-outline" size={18} color={theme.textSecondary} />
        <ThemedText type="small" themeColor={value ? 'text' : 'textSecondary'}>{display ?? 'Choose date and time'}</ThemedText>
      </Pressable>
      {value ? <IconButton icon="close" label={`Clear ${label.toLowerCase()}`} onPress={() => { setEditing(null); onChange(null); }} /> : null}
    </View>
    {editing ? <>
      <DateTimePicker presentation="inline" value={editing} onValueChange={setEditing} minuteStep={1} />
      <View style={styles.actions}>
        <PillButton variant="ghost" label="Cancel" onPress={() => setEditing(null)} />
        <PillButton label="Set date and time" onPress={() => { onChange(editing.toISOString()); setEditing(null); }} />
      </View>
    </> : null}
  </View>;
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  control: { minHeight: 48, borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, flexDirection: 'row', alignItems: 'center' },
  trigger: { flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 8 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'flex-end' },
});
