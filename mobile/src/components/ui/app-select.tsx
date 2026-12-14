import { StyleSheet, View } from 'react-native';
import { Select } from '@/components/panelui/select';
import { ThemedText } from '@/components/themed-text';
import { hapticFeedback } from '@/lib/haptics';

export function AppSelect<T extends string>({ label, value, options, onChange, disabled, hideLabel }: {
  label: string;
  value?: T;
  options: readonly { value: T; label: string; disabled?: boolean }[];
  onChange: (value: T) => void;
  disabled?: boolean;
  hideLabel?: boolean;
}) {
  return (
    <View style={styles.field}>
      {hideLabel ? null : <ThemedText type="smallBold">{label}</ThemedText>}
      <Select
        accessibilityLabel={label}
        placeholder={label}
        presentation="overlay"
        value={value}
        disabled={disabled}
        searchable={options.length > 7}
        triggerClassName="min-h-12 rounded-xl"
        onValueChange={(next) => {
          if (disabled) return;
          const match = options.find((option) => option.value === next && !option.disabled);
          if (!match || match.value === value) return;
          hapticFeedback('selection');
          onChange(match.value);
        }}
      >
        {options.map((option) => <Select.Item key={option.value} {...option} />)}
      </Select>
    </View>
  );
}

const styles = StyleSheet.create({ field: { minWidth: 0, gap: 6 } });
