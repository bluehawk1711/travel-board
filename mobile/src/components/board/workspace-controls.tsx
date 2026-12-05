import type { ReactNode } from 'react';
import { Linking, StyleSheet, View, type TextInputProps } from 'react-native';
import type { TripCoverCredit } from '@travel-board/shared';
import { AppSheet } from '@/components/ui/app-sheet';
import { ThemedText } from '@/components/themed-text';
import { Chip, PillButton } from '@/components/ui/pill-button';
import { ThemedInput } from '@/components/ui/themed-input';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export function TripField({ label, ...props }: TextInputProps & { label: string }) {
  const theme = useTheme();
  return <View style={tripStyles.field}>
    <ThemedText type="smallBold">{label}</ThemedText>
    <ThemedInput {...props} accessibilityLabel={label} style={[
      tripStyles.input, { backgroundColor: theme.backgroundElement, borderColor: theme.borderSubtle }, props.multiline && tripStyles.multiline,
    ]} />
  </View>;
}

export function TripChoices<T extends string>({ label, value, options, onChange, disabled = false }: {
  label: string; value: T; options: { value: T; label: string }[];
  onChange: (value: T) => void; disabled?: boolean;
}) {
  return <View style={tripStyles.field}>
    <ThemedText type="smallBold">{label}</ThemedText>
    <View style={tripStyles.wrap}>
      {options.map((option) => <Chip key={option.value} label={option.label} active={value === option.value} onPress={() => onChange(option.value)} disabled={disabled} />)}
    </View>
  </View>;
}

export function TripPanel({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return <View style={[tripStyles.panel, { borderColor: theme.borderSubtle, backgroundColor: theme.surfaceCard }]}>{children}</View>;
}

export function TripError({ children }: { children?: string | null }) {
  return children ? <ThemedText accessibilityRole="alert" type="small" themeColor="danger">{children}</ThemedText> : null;
}

export function TravelPhotoCredit({ credit, close }: { credit: TripCoverCredit; close: () => void }) {
  return <AppSheet title="Photo credit" onClose={close}>
    <ThemedText type="small">{credit.attribution}</ThemedText>
    <View style={tripStyles.wrap}>
      <PillButton variant="secondary" label="Photo source" onPress={() => void Linking.openURL(credit.sourceUrl)} />
      <PillButton variant="ghost" label="License" onPress={() => void Linking.openURL(credit.licenseUrl)} />
    </View>
  </AppSheet>;
}

export const tripStyles = StyleSheet.create({
  stack: { gap: Spacing.three },
  field: { gap: Spacing.one },
  wrap: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Spacing.two },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  split: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  grow: { flex: 1 },
  input: { borderWidth: StyleSheet.hairlineWidth, borderRadius: Radius.md, minHeight: 48, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
  multiline: { minHeight: 88, textAlignVertical: 'top' },
  panel: { borderWidth: StyleSheet.hairlineWidth, borderRadius: Radius.xl, padding: Spacing.three, gap: Spacing.two },
});
