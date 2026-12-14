import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { TimePicker } from '@/components/panelui/time-picker';
import { IconButton } from '@/components/ui/icon-button';
import { PillButton } from '@/components/ui/pill-button';
import { ThemedText } from '@/components/themed-text';

export function ClockField({ label, value, onChange }: {
  label: string;
  value: string;
  onChange: (time: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [hour, minute] = (value || '09:00').split(':').map(Number);
  return <View style={styles.field}>
    <View style={styles.row}>
      <ThemedText type="smallBold" style={styles.label}>{label}</ThemedText>
      <PillButton compact variant="secondary" label={expanded ? 'Done' : value || 'Set time'} onPress={() => {
        if (expanded && !value) onChange('09:00');
        setExpanded(!expanded);
      }} />
      {value ? <IconButton icon="close" label={`Clear ${label.toLowerCase()}`} onPress={() => { setExpanded(false); onChange(''); }} /> : null}
    </View>
    {expanded ? <TimePicker
      presentation="inline"
      readout="compact"
      hourCycle={24}
      minuteStep={1}
      value={{ hour, minute }}
      onValueChange={(time) => onChange(`${String(time.hour).padStart(2, '0')}:${String(time.minute).padStart(2, '0')}`)}
    /> : null}
  </View>;
}

const styles = StyleSheet.create({
  field: { gap: 8 },
  row: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  label: { flex: 1 },
});
