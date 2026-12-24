import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  currencyDigits, EXPENSE_CATEGORIES, formatMinor, orderedTripDays, TRIP_CURRENCIES,
  type ExpenseInput, type TripBudget, type TripBudgetDetail, type TripExpense,
} from '@travel-board/shared';
import { Ionicons } from '@/components/ui/brand-icons';
import { ThemedText } from '@/components/themed-text';
import { AppSheet } from '@/components/ui/app-sheet';
import { CalendarField } from '@/components/ui/calendar-field';
import { IconButton } from '@/components/ui/icon-button';
import { LoadingSection } from '@/components/ui/loading-section';
import { PillButton } from '@/components/ui/pill-button';
import { RangeSlider } from '@/components/ui/range-slider';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { workspaceApi } from '@/lib/api';
import type { BoardDetail } from '@/lib/board-types';
import { queryKeys } from '@/lib/query-keys';
import { useToastStore } from '@/lib/toast-store';
import { compactMoney, currencySymbol } from './budget-helpers';
import { ExpenseEditor } from './expense-editor';
import { TripChoices, TripError, TripField, TripPanel, tripStyles } from './workspace-controls';

type IconName = keyof typeof Ionicons.glyphMap;

const PRIMARY_CATEGORIES: { key: string; icon: IconName; weight: number }[] = [
  { key: 'Accommodation', icon: 'bed-outline', weight: 40 },
  { key: 'Food and drinks', icon: 'restaurant-outline', weight: 25 },
  { key: 'Transportation', icon: 'car-outline', weight: 20 },
  { key: 'Activities', icon: 'ticket-outline', weight: 15 },
];
const EXTRA_CATEGORIES = ['Shopping', 'Miscellaneous', 'Tickets'];
const CATEGORY_META: Record<string, { label: string; icon: IconName }> = {
  Accommodation: { label: 'Accommodation', icon: 'bed-outline' },
  'Food and drinks': { label: 'Food & drinks', icon: 'restaurant-outline' },
  Transportation: { label: 'Transportation', icon: 'car-outline' },
  Activities: { label: 'Activities & tickets', icon: 'ticket-outline' },
  Tickets: { label: 'Tickets', icon: 'ticket-outline' },
  Shopping: { label: 'Shopping', icon: 'bag-handle-outline' },
  Miscellaneous: { label: 'Miscellaneous', icon: 'ellipsis-horizontal-circle-outline' },
};
const CATEGORY_ORDER = ['Accommodation', 'Food and drinks', 'Transportation', 'Activities', 'Tickets', 'Shopping', 'Miscellaneous'];
const LIMIT_PRESETS = [25000, 60000, 100000, 150000];
const MIN_LIMIT = 10000;
const MAX_LIMIT = 200000;
const MAIN_CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'JPY'];
const ORDERED_CURRENCIES = [...TRIP_CURRENCIES].sort((a, b) => {
  const ai = MAIN_CURRENCIES.indexOf(a);
  const bi = MAIN_CURRENCIES.indexOf(b);
  return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi);
});
const QUICK_EXPENSES: { label: string; category: string; icon: IconName }[] = [
  { label: 'Stay', category: 'Accommodation', icon: 'bed-outline' },
  { label: 'Cab', category: 'Transportation', icon: 'car-outline' },
  { label: 'Food', category: 'Food and drinks', icon: 'restaurant-outline' },
  { label: 'Ticket', category: 'Tickets', icon: 'ticket-outline' },
];

function categoryLabel(name: string) {
  return CATEGORY_META[name]?.label ?? name;
}

function categoryIcon(name: string): IconName {
  return CATEGORY_META[name]?.icon ?? 'pricetag-outline';
}

function categoriesFor(data: TripBudgetDetail) {
  return [...new Set([...EXPENSE_CATEGORIES, ...data.settings.categoryLimits.map(({ category }) => category), ...data.expenses.map(({ category }) => category)])];
}

function categoryRank(name: string) {
  const index = CATEGORY_ORDER.indexOf(name);
  return index < 0 ? CATEGORY_ORDER.length : index;
}

function BudgetConfiguration({ budget, days, busy, error, onClose, onSave }: {
  budget: TripBudgetDetail; days: number; busy: boolean; error?: string; onClose: () => void; onSave: (value: TripBudget) => void;
}) {
  const theme = useTheme();
  const settings = budget.settings;
  const factor = 10 ** currencyDigits(settings.currency);
  const [currency, setCurrency] = useState(settings.currency);
  const [limit, setLimit] = useState(() => Math.max(0, Math.round(settings.limitMinor == null ? 60000 : settings.limitMinor / factor)));
  const [people, setPeople] = useState(() => Math.max(1, Math.min(100, settings.travelerCount ?? budget.travelers.length ?? 1)));
  const [limits, setLimits] = useState<Record<string, number>>(() => Object.fromEntries(settings.categoryLimits.map(({ category, amountMinor }) => [category, Math.max(0, Math.round(amountMinor / factor))])));
  const [visible, setVisible] = useState<string[]>(() => {
    const primary = PRIMARY_CATEGORIES.map((entry) => entry.key);
    const existing = Object.keys(limits).filter((key) => !primary.includes(key));
    return [...primary, ...existing];
  });
  const [newCategory, setNewCategory] = useState('');
  const [customOpen, setCustomOpen] = useState(false);
  const [invalid, setInvalid] = useState('');
  const currencyLocked = budget.expenses.length > 0;
  const money = (major: number) => formatMinor(Math.round(major * factor), currency);
  const minLimit = Math.min(MIN_LIMIT, Math.max(0, limit));
  const maxLimit = Math.max(MAX_LIMIT, limit);
  const allocated = Object.values(limits).reduce((sum, value) => sum + (value > 0 ? value : 0), 0);
  const overAllocated = limit > 0 && allocated > limit + 0.0001;
  const dailyTarget = days > 0 ? limit / days : limit;

  function addCategory(name: string) {
    const clean = name.trim();
    if (!clean || visible.length >= 40) return;
    if (!visible.some((entry) => entry.toLowerCase() === clean.toLowerCase())) {
      setVisible((current) => [...current, clean]);
      setLimits((current) => ({ ...current, [clean]: current[clean] ?? 0 }));
    }
  }

  function smartSplit() {
    let used = 0;
    const next = { ...limits };
    PRIMARY_CATEGORIES.forEach((entry, index) => {
      const share = index === PRIMARY_CATEGORIES.length - 1
        ? Math.max(0, limit - used)
        : Math.round((limit * entry.weight) / 100);
      used += share;
      next[entry.key] = share;
    });
    setLimits(next);
    setVisible((current) => [...PRIMARY_CATEGORIES.map((entry) => entry.key), ...current.filter((key) => !PRIMARY_CATEGORIES.some((entry) => entry.key === key))]);
    setInvalid('');
  }

  function save() {
    if (limit <= 0) {
      setInvalid('Choose a trip limit above zero.');
      return;
    }
    if (overAllocated) {
      setInvalid('Category limits cannot exceed the trip limit.');
      return;
    }
    if (!Number.isInteger(people) || people < 1 || people > 100) {
      setInvalid('Travelers must be between 1 and 100.');
      return;
    }
    setInvalid('');
    const limitMinor = Math.round(limit * factor);
    const categoryLimits = Object.entries(limits).flatMap(([category, amount]) => (
      amount > 0 ? [{ category: category.trim(), amountMinor: Math.round(amount * factor) }] : []
    ));
    onSave({
      currency,
      limitMinor,
      dailyLimitMinor: days > 0 ? Math.round(limitMinor / days) : null,
      travelerCount: people,
      categoryLimits,
    });
  }

  return <AppSheet
    expanded
    title="Budget settings"
    subtitle="Tap presets or drag sliders — no typing required"
    onClose={onClose}
  >
    <View style={styles.settingsBlock}>
      <ThemedText type="smallBold">Base currency</ThemedText>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.currencyRow}>
        {ORDERED_CURRENCIES.map((code) => {
          const active = code === currency;
          const disabled = currencyLocked && !active;
          return <Pressable
            key={code}
            accessibilityRole="button"
            accessibilityLabel={`Use ${code}`}
            accessibilityState={{ selected: active, disabled }}
            disabled={disabled}
            onPress={() => {
              setCurrency(code);
              setInvalid('');
            }}
            style={[styles.currencyTile, {
              backgroundColor: active ? theme.primary : theme.surfaceCard,
              borderColor: active ? theme.primary : theme.borderSubtle,
              opacity: disabled ? 0.4 : 1,
            }]}
          >
            <ThemedText style={[styles.currencySymbol, { color: active ? theme.onPrimary : theme.text }]}>{currencySymbol(code)}</ThemedText>
            <ThemedText type="small" style={{ color: active ? theme.onPrimary : theme.textSecondary, fontSize: 10 }}>{code}</ThemedText>
          </Pressable>;
        })}
      </ScrollView>
    </View>

    <View style={[styles.settingsCard, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
      <View style={styles.limitTop}>
        <View style={tripStyles.grow}>
          <ThemedText type="small" themeColor="textSecondary">Trip limit</ThemedText>
          <ThemedText style={[styles.limitValue, { color: theme.text }]}>{money(limit)}</ThemedText>
        </View>
        <View style={styles.stepper}>
          <IconButton icon="remove" label="Lower trip limit" size={32} iconSize={16} backgroundColor={theme.backgroundElement} disabled={limit <= minLimit} onPress={() => setLimit((value) => Math.max(minLimit, value - 1000))} />
          <IconButton icon="add" label="Raise trip limit" size={32} iconSize={16} backgroundColor={theme.backgroundElement} disabled={limit >= maxLimit} onPress={() => setLimit((value) => Math.min(maxLimit, value + 1000))} />
        </View>
      </View>
      <View style={styles.sliderBlock}>
        <RangeSlider value={limit} min={minLimit} max={maxLimit} step={1000} onChange={setLimit} label="Trip limit" fillColor={theme.text} trackColor={theme.backgroundElement} />
        <View style={styles.sliderEnds}>
          <ThemedText type="small" themeColor="textSecondary">{compactMoney(minLimit, currency)}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">{compactMoney(maxLimit, currency)}</ThemedText>
        </View>
      </View>
      <View style={styles.presetRow}>
        {LIMIT_PRESETS.map((preset) => {
          const active = Math.abs(limit - preset) < 0.5;
          return <Pressable
            key={preset}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => setLimit(preset)}
            style={[styles.presetChip, { backgroundColor: active ? theme.primary : theme.backgroundElement }]}
          >
            <ThemedText type="smallBold" style={{ color: active ? theme.onPrimary : theme.text }}>{compactMoney(preset, currency)}</ThemedText>
          </Pressable>;
        })}
      </View>
      <View style={[styles.cardDivider, { backgroundColor: theme.borderSubtle }]} />
      <View style={styles.settingLine}>
        <View style={tripStyles.grow}>
          <ThemedText type="smallBold">Daily target ({days} {days === 1 ? 'day' : 'days'})</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">Auto-calculated: {money(dailyTarget)} / day</ThemedText>
        </View>
        <View style={[styles.autoPill, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
          <ThemedText type="smallBold" themeColor="textSecondary">Auto</ThemedText>
        </View>
      </View>
      <View style={[styles.cardDivider, { backgroundColor: theme.borderSubtle }]} />
      <View style={styles.settingLine}>
        <View style={tripStyles.grow}>
          <ThemedText type="smallBold">Travelers</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">{money(limit / people)} per person</ThemedText>
        </View>
        <View style={styles.stepper}>
          <IconButton icon="remove" label="Fewer travelers" size={32} iconSize={16} backgroundColor={theme.backgroundElement} disabled={people <= 1} onPress={() => setPeople((value) => Math.max(1, value - 1))} />
          <ThemedText type="smallBold" style={styles.peopleValue}>{people}</ThemedText>
          <IconButton icon="add" label="More travelers" size={32} iconSize={16} backgroundColor={theme.backgroundElement} disabled={people >= 100} onPress={() => setPeople((value) => Math.min(100, value + 1))} />
        </View>
      </View>
    </View>

    <View style={styles.splitHeader}>
      <ThemedText type="smallBold">Category split</ThemedText>
      <Pressable accessibilityRole="button" accessibilityLabel="Smart split category limits" onPress={smartSplit} style={[styles.smartButton, { backgroundColor: theme.backgroundElement }]}>
        <Ionicons name="sparkles-outline" size={14} color={theme.text} />
        <ThemedText type="smallBold">Smart split</ThemedText>
      </Pressable>
    </View>

    <View style={[styles.settingsCard, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
      {visible.map((name, index) => {
        const amount = limits[name] ?? 0;
        const max = Math.max(limit, amount, 500);
        const percent = limit > 0 ? Math.round((amount / limit) * 100) : 0;
        return <View key={name}>
          {index > 0 ? <View style={[styles.cardDivider, { backgroundColor: theme.borderSubtle }]} /> : null}
          <View style={styles.categorySettingRow}>
            <View style={styles.categoryTitleRow}>
              <Ionicons name={categoryIcon(name)} size={16} color={theme.textSecondary} />
              <ThemedText type="smallBold" style={tripStyles.grow} numberOfLines={1}>{categoryLabel(name)}</ThemedText>
              <ThemedText type="smallBold" style={{ color: amount > limit && limit > 0 ? theme.danger : theme.text }}>
                {money(amount)}{limit > 0 ? ` (${percent}%)` : ''}
              </ThemedText>
            </View>
            <RangeSlider value={Math.min(amount, max)} min={0} max={max} step={500} onChange={(value) => setLimits((current) => ({ ...current, [name]: value }))} label={`${categoryLabel(name)} limit`} fillColor={theme.text} trackColor={theme.backgroundElement} />
          </View>
        </View>;
      })}
    </View>

    <View style={styles.otherWrap}>
      {EXTRA_CATEGORIES.filter((name) => !visible.includes(name)).map((name) => (
        <Pressable key={name} accessibilityRole="button" accessibilityLabel={`Add ${categoryLabel(name)} category`} onPress={() => addCategory(name)} style={[styles.addChip, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
          <Ionicons name="add" size={14} color={theme.text} />
          <ThemedText type="smallBold">{categoryLabel(name)}</ThemedText>
        </Pressable>
      ))}
      {!customOpen ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Add custom category" onPress={() => setCustomOpen(true)} style={[styles.addChip, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
          <Ionicons name="add" size={14} color={theme.text} />
          <ThemedText type="smallBold">Custom</ThemedText>
        </Pressable>
      ) : (
        <View style={styles.customRow}>
          <TripField label="Custom category" value={newCategory} onChangeText={setNewCategory} maxLength={80} />
          <View style={styles.customActions}>
            <PillButton compact variant="secondary" label="Cancel" onPress={() => { setCustomOpen(false); setNewCategory(''); }} />
            <PillButton compact label="Add category" disabled={!newCategory.trim() || visible.length >= 40} onPress={() => { addCategory(newCategory); setNewCategory(''); setCustomOpen(false); }} />
          </View>
        </View>
      )}
    </View>

    <TripError>{invalid || error}</TripError>
    <View style={styles.allocatedRow}>
      <View style={tripStyles.grow}>
        <ThemedText type="small" themeColor="textSecondary">Allocated</ThemedText>
        <ThemedText type="smallBold" style={{ color: overAllocated ? theme.danger : theme.text }}>
          {money(allocated)}{limit > 0 ? ` / ${money(limit)}` : ''}
        </ThemedText>
      </View>
      <PillButton
        label="Save budget"
        backgroundColor={theme.accent}
        leadingIcon={<Ionicons name="checkmark" size={16} color={theme.onAccent} />}
        loading={busy}
        onPress={save}
      />
    </View>
  </AppSheet>;
}

export function TravelBudget({ board, editable }: { board: BoardDetail; editable: boolean }) {
  const theme = useTheme();
  const client = useQueryClient();
  const showToast = useToastStore((state) => state.showToast);
  const key = queryKeys.boardBudget(board.id);
  const data = useQuery({ queryKey: key, queryFn: () => workspaceApi.budget(board.id), enabled: Boolean(board.role) });
  const [panel, setPanel] = useState<'settings' | 'expense'>();
  const [expense, setExpense] = useState<TripExpense>();
  const [initialCategory, setInitialCategory] = useState<string>();
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [date, setDate] = useState('');
  const close = () => setPanel(undefined);
  const finished = () => {
    close();
    void client.invalidateQueries({ queryKey: key });
    void client.invalidateQueries({ queryKey: queryKeys.boardItinerary(board.id) });
  };
  const save = useMutation({ mutationFn: (value: ExpenseInput) => workspaceApi.expense(board.id, value, expense?.id), onSuccess: finished });
  const remove = useMutation({ mutationFn: (id: string) => workspaceApi.removeExpense(board.id, id), onSuccess: finished });
  const configure = useMutation({
    mutationFn: (value: TripBudget) => workspaceApi.configureBudget(board.id, value),
    onSuccess: () => {
      finished();
      showToast('Budget saved', 'success');
    },
  });
  const showExpense = (item?: TripExpense, preset?: string) => {
    setExpense(item);
    setInitialCategory(preset);
    save.reset();
    remove.reset();
    setPanel('expense');
  };
  if (!board.role) return <TripPanel><ThemedText type="subtitle">Budget is private</ThemedText><ThemedText type="small">Trip members can view expenses.</ThemedText></TripPanel>;
  if (data.isPending) return <LoadingSection for="board" />;
  if (!data.data) return <TripPanel><TripError>{data.error?.message}</TripError><PillButton label="Retry budget" onPress={() => void data.refetch()} /></TripPanel>;
  const budget = data.data;
  const { settings, summary } = budget;
  const money = (amount: number) => formatMinor(amount, settings.currency);
  const dayCount = Math.max(1, orderedTripDays(board.sections).length);
  const travelerTotal = settings.travelerCount ?? Math.max(1, budget.travelers.length);
  const hasLimit = settings.limitMinor != null && settings.limitMinor > 0;
  const limitMinor = settings.limitMinor ?? 0;
  const actualPct = hasLimit ? Math.round((summary.actual * 100) / limitMinor) : 0;
  const plannedPct = hasLimit ? Math.round((summary.planned * 100) / limitMinor) : 0;
  const usedPct = hasLimit ? Math.round((summary.estimate * 100) / limitMinor) : 0;
  const actualWidth = hasLimit ? Math.min(100, (summary.actual / limitMinor) * 100) : 0;
  const plannedWidth = hasLimit ? Math.min(100 - actualWidth, (summary.planned / limitMinor) * 100) : 0;
  const leftAmount = hasLimit ? limitMinor - summary.estimate : summary.uncommitted;
  const badge = hasLimit && leftAmount !== null
    ? (leftAmount >= 0 ? `${money(leftAmount)} left` : `${money(-leftAmount)} over`)
    : editable ? 'Set a limit' : null;
  const visible = budget.expenses.filter((item) => (!category || item.category === category) && (!status || item.status === status) && (!date || item.date === date));
  const chartLimit = Math.max(1, ...summary.daily.map((day) => day.actual + day.planned));
  const name = (id: string) => budget.travelers.find((user) => user.id === id)?.name ?? 'Former traveler';
  const activeLimits = settings.categoryLimits.filter((row) => row.amountMinor > 0).length;
  const categoryRows = categoriesFor(budget).map((categoryName) => {
    const spent = summary.categories.find((row) => row.category === categoryName);
    const limitRow = settings.categoryLimits.find((row) => row.category === categoryName);
    return {
      name: categoryName,
      amount: (spent?.actual ?? 0) + (spent?.planned ?? 0),
      max: limitRow?.amountMinor ?? 0,
    };
  }).filter((row) => row.amount > 0 || row.max > 0).sort((a, b) => categoryRank(a.name) - categoryRank(b.name));
  const dailyTarget = settings.dailyLimitMinor ?? (hasLimit ? Math.round(limitMinor / dayCount) : null);
  return <View style={tripStyles.stack}>
    <View style={styles.headerRow}>
      <View style={tripStyles.grow}>
        <ThemedText style={[styles.heading, { color: theme.text }]}>Trip budget</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {travelerTotal} {travelerTotal === 1 ? 'traveler' : 'travelers'} · {settings.currency} ({currencySymbol(settings.currency)})
        </ThemedText>
      </View>
      {editable && <PillButton
        compact
        variant="secondary"
        label="Budget settings"
        leadingIcon={<Ionicons name="options-outline" size={15} color={theme.text} />}
        onPress={() => { configure.reset(); setPanel('settings'); }}
      />}
    </View>

    <View style={styles.overviewCard}>
      <View style={styles.overviewTop}>
        <View style={tripStyles.grow}>
          <ThemedText type="small" style={styles.overviewMuted}>Estimated trip cost</ThemedText>
          <View style={styles.amountRow}>
            <ThemedText style={styles.overviewAmount}>{money(summary.estimate)}</ThemedText>
            {hasLimit ? <ThemedText type="small" style={styles.overviewMuted}>of {money(limitMinor)}</ThemedText> : null}
          </View>
        </View>
        {badge ? <View style={styles.leftBadge}><ThemedText type="smallBold" style={styles.overviewStrong}>{badge}</ThemedText></View> : null}
      </View>
      {hasLimit ? <>
        <View style={styles.overviewBar}>
          <View style={{ width: `${actualWidth}%`, height: '100%', backgroundColor: '#FFFFFF' }} />
          <View style={{ width: `${plannedWidth}%`, height: '100%', backgroundColor: '#8C8F96' }} />
        </View>
        <View style={styles.overviewLegend}>
          <View style={styles.legendLeft}>
            <View style={[styles.legendDot, { backgroundColor: '#FFFFFF' }]} />
            <ThemedText type="small" style={styles.overviewMuted}>Actual {actualPct}%</ThemedText>
            <View style={[styles.legendDot, { backgroundColor: '#8C8F96', marginLeft: Spacing.two }]} />
            <ThemedText type="small" style={styles.overviewMuted}>Planned {plannedPct}%</ThemedText>
          </View>
          <ThemedText type="smallBold" style={styles.overviewStrong}>{usedPct}% used</ThemedText>
        </View>
      </> : null}
      <View style={styles.statsGrid}>
        {([
          ['Actual spent', summary.actual],
          ['Planned items', summary.planned],
          [`Per traveler (${travelerTotal})`, summary.perPerson],
          [`Daily average (${dayCount}d)`, summary.averageDaily],
        ] as const).map(([label, value]) => (
          <View key={label} style={styles.statCell}>
            <ThemedText type="small" style={styles.overviewMuted}>{label}</ThemedText>
            <ThemedText type="smallBold" style={styles.statValue}>{money(value)}</ThemedText>
          </View>
        ))}
      </View>
    </View>

    {editable && <>
      <PillButton
        label="Add expense"
        backgroundColor={theme.accent}
        leadingIcon={<Ionicons name="add" size={18} color={theme.onAccent} />}
        onPress={() => showExpense()}
        style={styles.fullButton}
      />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.quickRow}>
        {QUICK_EXPENSES.map((entry) => (
          <Pressable
            key={entry.label}
            accessibilityRole="button"
            accessibilityLabel={`Add ${entry.label} expense`}
            onPress={() => showExpense(undefined, entry.category)}
            style={({ pressed }) => [styles.quickChip, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }, pressed && styles.pressed]}
          >
            <Ionicons name="add" size={13} color={theme.text} />
            <Ionicons name={entry.icon} size={14} color={theme.textSecondary} />
            <ThemedText type="smallBold">{entry.label}</ThemedText>
          </Pressable>
        ))}
      </ScrollView>
    </>}

    {categoryRows.length > 0 ? (
      <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
        <View style={tripStyles.split}>
          <ThemedText style={[styles.cardTitle, { color: theme.text }]}>Category limits</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">{activeLimits} active</ThemedText>
        </View>
        {categoryRows.map((row) => (
          <View key={row.name} style={styles.categoryLimitRow}>
            <View style={styles.categoryLimitTop}>
              <View style={styles.categoryLimitName}>
                <Ionicons name={categoryIcon(row.name)} size={16} color={theme.textSecondary} />
                <ThemedText type="smallBold" numberOfLines={1} style={tripStyles.grow}>{categoryLabel(row.name)}</ThemedText>
              </View>
              <ThemedText type="small" themeColor="textSecondary">
                {money(row.amount)}{row.max > 0 ? ` / ${money(row.max)}` : ''}
              </ThemedText>
            </View>
            {row.max > 0 ? (
              <View style={[styles.categoryTrack, { backgroundColor: theme.backgroundElement }]}>
                <View style={[styles.categoryFill, {
                  backgroundColor: row.amount > row.max ? theme.accent : theme.text,
                  width: `${Math.min(100, (row.amount / row.max) * 100)}%`,
                }]} />
              </View>
            ) : null}
          </View>
        ))}
      </View>
    ) : editable ? (
      <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
        <ThemedText style={[styles.cardTitle, { color: theme.text }]}>Category limits</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">Add category limits in Budget settings.</ThemedText>
      </View>
    ) : null}

    {(summary.daily.length > 0 || dailyTarget !== null) && (
      <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
        <View style={tripStyles.split}>
          <ThemedText style={[styles.cardTitle, { color: theme.text }]}>Daily spending</ThemedText>
          {dailyTarget !== null ? <ThemedText type="small" themeColor="textSecondary">Daily target {money(dailyTarget)}</ThemedText> : null}
        </View>
        {summary.daily.length ? summary.daily.map((day) => (
          <View key={day.date} style={tripStyles.field}>
            <View style={tripStyles.split}>
              <ThemedText type="smallBold">{day.date}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">{money(day.actual)} spent · {money(day.planned)} planned</ThemedText>
            </View>
            <View style={[styles.chart, { backgroundColor: theme.backgroundElement }]}>
              <View style={[styles.bar, { backgroundColor: theme.text, width: `${(day.actual / chartLimit) * 100}%` }]} />
              <View style={[styles.bar, { backgroundColor: theme.accent, width: `${(day.planned / chartLimit) * 100}%` }]} />
            </View>
          </View>
        )) : <ThemedText type="small" themeColor="textSecondary">No spending recorded yet.</ThemedText>}
      </View>
    )}

    <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
      <View style={tripStyles.split}>
        <ThemedText style={[styles.cardTitle, { color: theme.text }]}>Expenses</ThemedText>
        {budget.expenses.length > 0 ? <ThemedText type="small" themeColor="textSecondary">{budget.expenses.length} total</ThemedText> : null}
      </View>
      {budget.expenses.length > 0 && <>
        <TripChoices label="Status" value={status} options={[{ value: '', label: 'All' }, { value: 'planned', label: 'Planned' }, { value: 'actual', label: 'Actual' }]} onChange={setStatus} />
        <TripChoices label="Category" value={category} options={[{ value: '', label: 'All' }, ...categoriesFor(budget).map((value) => ({ value, label: categoryLabel(value) }))]} onChange={setCategory} />
        <CalendarField label="Filter date" value={date} onChange={setDate} />
      </>}
      {visible.length ? visible.map((item) => (
        <Pressable
          key={item.id}
          accessibilityRole="button"
          accessibilityLabel={`Edit ${item.title}`}
          onPress={() => showExpense(item)}
          style={({ pressed }) => [styles.expenseRow, { borderTopColor: theme.borderSubtle }, pressed && styles.pressed]}
        >
          <View style={[styles.expenseIcon, { backgroundColor: theme.backgroundElement }]}>
            <Ionicons name={categoryIcon(item.category)} size={16} color={theme.textSecondary} />
          </View>
          <View style={tripStyles.grow}>
            <ThemedText type="smallBold" numberOfLines={1}>{item.title}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>{categoryLabel(item.category)} · {item.status} · {item.date}</ThemedText>
          </View>
          <ThemedText type="smallBold">{money(item.baseAmountMinor)}</ThemedText>
        </Pressable>
      )) : <ThemedText type="small" themeColor="textSecondary">{budget.expenses.length ? 'No expenses match these filters.' : 'No expenses yet.'}</ThemedText>}
    </View>

    {summary.balances.length > 0 && (
      <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
        <ThemedText style={[styles.cardTitle, { color: theme.text }]}>Shared expenses</ThemedText>
        {summary.balances.map((row) => (
          <ThemedText key={row.id} type="small">{name(row.id)} · Paid {money(row.paid)} · Share {money(row.owed)} · Balance {money(row.balance)}</ThemedText>
        ))}
        {summary.settlements.map((row) => (
          <ThemedText key={row.from + ':' + row.to} type="smallBold">{name(row.from)} owes {name(row.to)} {money(row.amountMinor)}</ThemedText>
        ))}
      </View>
    )}

    {panel === 'settings' && <BudgetConfiguration budget={budget} days={dayCount} onClose={close} onSave={(value) => configure.mutate(value)} busy={configure.isPending} error={configure.error?.message} />}
    {panel === 'expense' && <ExpenseEditor board={board} data={budget} expense={expense} initialCategory={initialCategory} editable={editable} onClose={close}
      onSave={(value) => save.mutate(value)} onDelete={() => { if (expense) remove.mutate(expense.id); }}
      pending={save.isPending || remove.isPending} error={(save.error || remove.error)?.message} />}
  </View>;
}

const styles = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  heading: { fontSize: 22, lineHeight: 28, fontWeight: '700' },
  overviewCard: { backgroundColor: '#18191B', borderRadius: 24, padding: Spacing.four, gap: Spacing.three },
  overviewTop: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two },
  overviewMuted: { color: '#A7A9AE' },
  overviewStrong: { color: '#FFFFFF' },
  amountRow: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', gap: Spacing.two },
  overviewAmount: { color: '#FFFFFF', fontSize: 30, lineHeight: 36, fontWeight: '700', fontVariant: ['tabular-nums'] },
  leftBadge: { backgroundColor: '#2B2D31', borderRadius: Radius.full, paddingHorizontal: Spacing.three, paddingVertical: 7 },
  overviewBar: { flexDirection: 'row', height: 6, borderRadius: Radius.full, overflow: 'hidden', backgroundColor: '#34363B' },
  overviewLegend: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  legendLeft: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  legendDot: { width: 6, height: 6, borderRadius: 3 },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: Spacing.three },
  statCell: { width: '50%', gap: 2 },
  statValue: { color: '#FFFFFF', fontSize: 15, fontVariant: ['tabular-nums'] },
  fullButton: { width: '100%' },
  quickRow: { gap: Spacing.two, paddingRight: Spacing.two },
  quickChip: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: Radius.full, borderWidth: 1, paddingHorizontal: Spacing.three, paddingVertical: 6 },
  pressed: { opacity: 0.7 },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: Radius.xl, padding: Spacing.three, gap: Spacing.three },
  cardTitle: { fontSize: 18, lineHeight: 24, fontWeight: '700' },
  categoryLimitRow: { gap: Spacing.one },
  categoryLimitTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  categoryLimitName: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, flex: 1 },
  categoryTrack: { height: 6, borderRadius: 3, overflow: 'hidden' },
  categoryFill: { height: '100%', borderRadius: 3 },
  chart: { flexDirection: 'row', height: 6, borderRadius: Radius.full, overflow: 'hidden' },
  bar: { height: '100%' },
  expenseRow: { minHeight: 54, paddingVertical: Spacing.two, borderTopWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  expenseIcon: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  settingsBlock: { gap: Spacing.two },
  currencyRow: { gap: Spacing.two, paddingRight: Spacing.two },
  currencyTile: { width: 60, height: 60, borderRadius: Radius.lg, borderWidth: 1, alignItems: 'center', justifyContent: 'center', gap: 1 },
  currencySymbol: { fontSize: 15, fontWeight: '700' },
  settingsCard: { borderWidth: StyleSheet.hairlineWidth, borderRadius: Radius.xl, padding: Spacing.three, gap: Spacing.three },
  limitTop: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  limitValue: { fontSize: 26, lineHeight: 32, fontWeight: '700', fontVariant: ['tabular-nums'] },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  peopleValue: { minWidth: 22, textAlign: 'center' },
  sliderBlock: { gap: 2 },
  sliderEnds: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  presetRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  presetChip: { paddingHorizontal: Spacing.three, paddingVertical: 7, borderRadius: Radius.full },
  cardDivider: { height: StyleSheet.hairlineWidth, width: '100%' },
  settingLine: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  autoPill: { borderWidth: StyleSheet.hairlineWidth, borderRadius: Radius.full, paddingHorizontal: Spacing.three, paddingVertical: 6 },
  splitHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  smartButton: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: Radius.full, paddingHorizontal: Spacing.three, paddingVertical: 7 },
  categorySettingRow: { gap: Spacing.one },
  categoryTitleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  otherWrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.two },
  addChip: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: Radius.full, borderWidth: 1, paddingHorizontal: Spacing.three, paddingVertical: 7 },
  customRow: { width: '100%', gap: Spacing.two },
  customActions: { flexDirection: 'row', gap: Spacing.two, justifyContent: 'flex-end' },
  allocatedRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
});
