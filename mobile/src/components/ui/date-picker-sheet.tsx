import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Calendar } from '@/components/panelui/calendar';
import { ThemedText } from '@/components/themed-text';
import { IconButton } from '@/components/ui/icon-button';
import { Chip, PillButton } from '@/components/ui/pill-button';
import { Radius, Shadows, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** `YYYY-MM-DD` from a local date. */
export function dateValue(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** Local date from `YYYY-MM-DD`; today when the value is empty or invalid. */
export function parseDateValue(value?: string | null): Date {
  if (!value) return new Date();
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) return new Date();
  return new Date(year, month - 1, day);
}

function shortDate(value?: string | null): string {
  if (!value) return 'Not set';
  return parseDateValue(value).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function startOfToday(): Date {
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  return now;
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

/**
 * Shared date picker modal. Use it for every date choice instead of the
 * native picker. Supports one date or a start–end range.
 */
export function DatePickerSheet({
  visible = true,
  title = 'Choose date',
  mode = 'single',
  value,
  endValue,
  minimum,
  maximum,
  onApply,
  onClose,
}: {
  visible?: boolean;
  title?: string;
  mode?: 'single' | 'range';
  /** `YYYY-MM-DD` — the single date, or the range start. */
  value?: string | null;
  /** `YYYY-MM-DD` range end. Range mode only. */
  endValue?: string | null;
  minimum?: string | null;
  maximum?: string | null;
  onApply: (next: { date: string; endDate?: string }) => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const [start, setStart] = useState<Date | undefined>(value ? parseDateValue(value) : undefined);
  const [end, setEnd] = useState<Date | undefined>(
    mode === 'range' && endValue ? parseDateValue(endValue) : undefined,
  );

  const reset = () => {
    setStart(value ? parseDateValue(value) : undefined);
    setEnd(mode === 'range' && endValue ? parseDateValue(endValue) : undefined);
  };

  const minDate = minimum ? parseDateValue(minimum) : undefined;
  const maxDate = maximum ? parseDateValue(maximum) : undefined;
  const today = startOfToday();

  const pickQuick = (date: Date) => {
    if (mode === 'range') {
      setStart(date);
      setEnd(undefined);
      return;
    }
    setStart(date);
  };

  const apply = () => {
    if (!start) return;
    if (mode === 'range') {
      const from = dateValue(start);
      const to = end ? dateValue(end) : from;
      onApply({ date: from, endDate: to < from ? from : to });
      return;
    }
    onApply({ date: dateValue(start) });
  };

  const startText = start ? dateValue(start) : null;
  const endText = end ? dateValue(end) : null;

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onShow={reset} onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable accessibilityLabel="Close date picker" style={StyleSheet.absoluteFill} onPress={onClose} />
        <View
          accessibilityViewIsModal
          style={[
            styles.card,
            { backgroundColor: theme.background, borderColor: theme.borderSubtle },
            Shadows.nav,
          ]}
        >
          <View style={styles.header}>
            <ThemedText type="subtitle" style={styles.title} numberOfLines={1}>
              {title}
            </ThemedText>
            <IconButton icon="close" label="Close" backgroundColor={theme.backgroundElement} onPress={onClose} />
          </View>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
            <View style={styles.quickRow}>
              <Chip label="Today" active={startText === dateValue(today)} onPress={() => pickQuick(today)} />
              <Chip
                label="Tomorrow"
                active={startText === dateValue(addDays(today, 1))}
                onPress={() => pickQuick(addDays(today, 1))}
              />
            </View>

            {mode === 'range' ? (
              <Calendar
                mode="range"
                selected={start ? { from: start, to: end } : undefined}
                onSelect={(next) => {
                  setStart(next?.from);
                  setEnd(next?.to);
                }}
                minDate={minDate}
                maxDate={maxDate}
                bordered={false}
              />
            ) : (
              <Calendar
                mode="single"
                selected={start}
                onSelect={(next) => setStart(next)}
                minDate={minDate}
                maxDate={maxDate}
                bordered={false}
              />
            )}

            <ThemedText type="small" themeColor="textSecondary">
              {mode === 'range'
                ? `${shortDate(startText)} → ${shortDate(endText ?? startText)}`
                : `Selected: ${shortDate(startText)}`}
            </ThemedText>
            <PillButton label="Apply" disabled={!start} onPress={apply} />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.three,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    maxHeight: '88%',
    borderRadius: Radius.xl,
    borderWidth: 1,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  title: { flex: 1 },
  body: { gap: Spacing.two },
  quickRow: { flexDirection: 'row', gap: Spacing.two },
});
