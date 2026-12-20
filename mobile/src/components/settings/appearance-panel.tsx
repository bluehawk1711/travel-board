import { ThemedText } from '@/components/themed-text';
import { Ionicons } from '@/components/ui/brand-icons';
import { ToggleRow } from '@/components/ui/toggle-row';
import { Radius, Spacing } from '@/constants/theme';
import { useResolvedScheme, useTheme } from '@/hooks/use-theme';
import { hapticFeedback } from '@/lib/haptics';
import type { ThemeMode } from '@/lib/theme-store';
import { BRAND_COLORS, UI_MESSAGES } from '@travel-board/shared';
import { Pressable, StyleSheet, View } from 'react-native';

const AP = UI_MESSAGES.SETTINGS.APPEARANCE;

const CURRENCIES = [
  { code: 'USD', symbol: '$' },
  { code: 'EUR', symbol: '€' },
  { code: 'GBP', symbol: '£' },
  { code: 'JPY', symbol: '¥' },
  { code: 'INR', symbol: '₹' },
] as const;

const THEME_MODES = ['SYSTEM', 'LIGHT', 'DARK'] as const;

const THEME_LABELS: Record<ThemeMode, string> = {
  SYSTEM: AP.THEME_SYSTEM,
  LIGHT: AP.THEME_LIGHT,
  DARK: AP.THEME_DARK,
};

const THEME_SUMMARIES: Record<ThemeMode, string> = {
  SYSTEM: AP.THEME_SUMMARY_SYSTEM,
  LIGHT: AP.THEME_SUMMARY_LIGHT,
  DARK: AP.THEME_SUMMARY_DARK,
};

type Palette = {
  card: string;
  border: string;
  divider: string;
  tile: string;
  selectedRow: string;
  radioBorder: string;
  track: string;
  accent: string;
};

export interface AppearancePanelProps {
  themeMode: ThemeMode;
  currency: string;
  hapticsEnabled: boolean;
  reduceMotion: boolean;
  saving?: boolean;
  error?: string | null;
  onThemeChange: (mode: ThemeMode) => void;
  onCurrencyChange: (code: string) => void;
  onHapticsChange: (enabled: boolean) => void;
  onReduceMotionChange: (enabled: boolean) => void;
}

function ThemePreview({ mode, accent, border }: { mode: ThemeMode; accent: string; border: string }) {
  if (mode === 'SYSTEM') {
    return (
      <View style={[styles.preview, styles.systemPreview, { borderColor: border }]}>
        <View style={[styles.systemHalf, { backgroundColor: '#F4F0E9' }]}>
          <View style={[styles.previewPill, { backgroundColor: '#1D1C1A', width: 18 }]} />
          <View style={[styles.previewLine, { backgroundColor: '#D7D1C6', width: '72%' }]} />
        </View>
        <View style={[styles.systemHalf, styles.systemHalfRight, { backgroundColor: '#1D1C1A' }]}>
          <View style={[styles.previewPill, { backgroundColor: '#F4F0E9', width: 18 }]} />
          <View style={[styles.previewLine, { backgroundColor: '#3D3A36', width: '72%' }]} />
        </View>
      </View>
    );
  }
  const dark = mode === 'DARK';
  return (
    <View
      style={[
        styles.preview,
        {
          backgroundColor: dark ? '#1D1C1A' : '#F5F1EA',
          borderColor: border,
        },
      ]}
    >
      <View style={styles.previewTop}>
        <View
          style={[
            styles.previewPill,
            {
              backgroundColor: dark ? '#F4F0E9' : '#FFFFFF',
              borderColor: dark ? 'transparent' : '#E7E1D7',
              borderWidth: dark ? 0 : 1,
            },
          ]}
        />
        <View style={[styles.previewDot, { backgroundColor: accent }]} />
      </View>
      <View style={[styles.previewLine, { backgroundColor: dark ? '#3D3A36' : '#DAD4C9', width: '46%' }]} />
      <View style={[styles.previewLine, { backgroundColor: dark ? '#3D3A36' : '#DAD4C9', width: '70%' }]} />
    </View>
  );
}

function SelectionMark({
  selected,
  palette,
}: {
  selected: boolean;
  palette: Palette;
}) {
  return (
    <View
      style={[
        styles.selectionMark,
        selected
          ? { backgroundColor: palette.accent, borderColor: palette.accent }
          : { borderColor: palette.radioBorder },
      ]}
    >
      {selected ? (
        <Ionicons name="checkmark" size={13} color={BRAND_COLORS.charcoal} />
      ) : null}
    </View>
  );
}

function SectionHeading({ title, hint }: { title: string; hint?: string }) {
  return (
    <View style={styles.sectionHeading}>
      <ThemedText style={styles.sectionTitle}>{title}</ThemedText>
      {hint ? (
        <ThemedText type="small" themeColor="textSecondary" style={styles.sectionHint}>
          {hint}
        </ThemedText>
      ) : null}
    </View>
  );
}

export function AppearancePanel({
  themeMode,
  currency,
  hapticsEnabled,
  reduceMotion,
  saving = false,
  error,
  onThemeChange,
  onCurrencyChange,
  onHapticsChange,
  onReduceMotionChange,
}: AppearancePanelProps) {
  const theme = useTheme();
  const dark = useResolvedScheme() === 'dark';
  const palette: Palette = {
    card: theme.surfaceCard,
    border: dark ? theme.borderSubtle : '#E8E2D8',
    divider: dark ? theme.borderSubtle : '#EFEAE1',
    tile: dark ? theme.backgroundElement : '#F1EFEA',
    selectedRow: dark ? theme.backgroundSelected : '#F5F1EA',
    radioBorder: dark ? '#4A4E57' : '#DCD5CA',
    track: dark ? theme.backgroundElement : '#E5E1DA',
    accent: theme.accent,
  };
  const selectedCurrency = currency || 'USD';

  return (
    <View style={styles.panel}>
      <View style={styles.section}>
        <SectionHeading title={AP.THEME} hint={THEME_SUMMARIES[themeMode]} />
        <View style={styles.themeRow} accessibilityRole="radiogroup">
          {THEME_MODES.map((mode) => {
            const selected = themeMode === mode;
            return (
              <Pressable
                key={mode}
                accessibilityRole="radio"
                accessibilityLabel={THEME_LABELS[mode]}
                accessibilityState={{ checked: selected, disabled: saving }}
                disabled={saving}
                onPress={() => {
                  if (selected) return;
                  hapticFeedback('selection');
                  onThemeChange(mode);
                }}
                style={({ pressed }) => [
                  styles.themeCard,
                  {
                    backgroundColor: palette.card,
                    borderColor: selected ? theme.text : palette.border,
                    borderWidth: selected ? 1.5 : 1,
                  },
                  pressed && styles.pressed,
                ]}
              >
                <ThemePreview mode={mode} accent={palette.accent} border={palette.border} />
                <View style={styles.themeMeta}>
                  <ThemedText type="smallBold" style={styles.themeLabel}>
                    {THEME_LABELS[mode]}
                  </ThemedText>
                  <SelectionMark selected={selected} palette={palette} />
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.section}>
        <SectionHeading title={AP.DISPLAY_CURRENCY} hint={AP.CURRENCY_HINT} />
        <View
          style={[
            styles.card,
            { backgroundColor: palette.card, borderColor: palette.border },
          ]}
          accessibilityRole="radiogroup"
        >
          {CURRENCIES.map((item, index) => {
            const selected = selectedCurrency === item.code;
            const name = AP.CURRENCY_NAMES[item.code];
            return (
              <Pressable
                key={item.code}
                accessibilityRole="radio"
                accessibilityLabel={`${item.code} ${name}`}
                accessibilityState={{ checked: selected, disabled: saving }}
                disabled={saving}
                onPress={() => {
                  if (selected) return;
                  hapticFeedback('selection');
                  onCurrencyChange(item.code);
                }}
                style={({ pressed }) => [
                  styles.currencyRow,
                  index > 0 && {
                    borderTopWidth: StyleSheet.hairlineWidth,
                    borderTopColor: palette.divider,
                  },
                  selected && { backgroundColor: palette.selectedRow },
                  pressed && styles.pressed,
                ]}
              >
                <View
                  style={[
                    styles.currencyIcon,
                    { backgroundColor: selected ? theme.text : palette.tile },
                  ]}
                >
                  <ThemedText
                    type="smallBold"
                    style={[
                      styles.currencySymbol,
                      { color: selected ? theme.background : theme.text },
                    ]}
                  >
                    {item.symbol}
                  </ThemedText>
                </View>
                <View style={styles.currencyCopy}>
                  <ThemedText type="smallBold" style={styles.currencyCode}>
                    {item.code}
                  </ThemedText>
                  <ThemedText
                    type="small"
                    themeColor="textSecondary"
                    style={styles.currencyName}
                    numberOfLines={1}
                  >
                    {name}
                  </ThemedText>
                </View>
                <SelectionMark selected={selected} palette={palette} />
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.section}>
        <SectionHeading title={AP.INTERACTION} />
        <View
          style={[
            styles.card,
            { backgroundColor: palette.card, borderColor: palette.border },
          ]}
        >
          <ToggleRow
            icon="phone-portrait-outline"
            title={AP.HAPTIC_FEEDBACK}
            description={AP.HAPTIC_FEEDBACK_HINT}
            value={hapticsEnabled}
            onValueChange={onHapticsChange}
            accent={palette.accent}
          />
          <View style={[styles.divider, { backgroundColor: palette.divider }]} />
          <ToggleRow
            icon="eye-off-outline"
            title={AP.REDUCE_MOTION}
            description={AP.REDUCE_MOTION_HINT}
            value={reduceMotion}
            onValueChange={onReduceMotionChange}
            accent={palette.accent}
          />
        </View>
      </View>

      {error ? (
        <ThemedText type="small" accessibilityRole="alert" style={{ color: theme.danger }}>
          {error}
        </ThemedText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: Spacing.four },
  section: { gap: Spacing.two + Spacing.half },
  sectionHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  sectionTitle: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  sectionHint: { fontSize: 12, lineHeight: 16, flexShrink: 1, textAlign: 'right' },

  themeRow: { flexDirection: 'row', gap: Spacing.two },
  themeCard: {
    flex: 1,
    borderRadius: Radius.lg,
    padding: Spacing.two,
    gap: Spacing.two,
  },
  preview: {
    height: 64,
    borderRadius: Radius.md + 2,
    borderWidth: 1,
    padding: Spacing.two,
    justifyContent: 'flex-end',
    gap: Spacing.one,
    overflow: 'hidden',
  },
  systemPreview: { flexDirection: 'row', padding: 0 },
  systemHalf: {
    flex: 1,
    padding: Spacing.two,
    justifyContent: 'flex-end',
    gap: Spacing.one,
  },
  systemHalfRight: { alignItems: 'flex-start' },
  previewTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 'auto',
  },
  previewPill: { height: 6, borderRadius: 3 },
  previewDot: { width: 7, height: 7, borderRadius: 4 },
  previewLine: { height: 4, borderRadius: 2 },
  themeMeta: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  themeLabel: { flex: 1, fontSize: 13.5 },

  selectionMark: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },

  card: {
    borderRadius: Radius.xl,
    borderWidth: 1,
    overflow: 'hidden',
  },

  currencyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.three + Spacing.half,
    paddingVertical: Spacing.three - Spacing.half,
    minHeight: 66,
  },
  currencyIcon: {
    width: 42,
    height: 42,
    borderRadius: Radius.md + 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  currencySymbol: { fontSize: 18, lineHeight: 22 },
  currencyCopy: { flex: 1, gap: 1 },
  currencyCode: { fontSize: 15, lineHeight: 20 },
  currencyName: { fontSize: 12, lineHeight: 16 },

  divider: { height: StyleSheet.hairlineWidth, marginHorizontal: Spacing.three + Spacing.half },

  pressed: { opacity: 0.82 },
});
