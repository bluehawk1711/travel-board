import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import {
  convertExpense, currencyDigits, formatMinor, isDestination, MAX_EXPENSE_MINOR, minorInput, orderedTripDays, parseMinor, TRIP_CURRENCIES,
  type ExpenseInput, type TripBudgetDetail, type TripExpense,
} from '@travel-board/shared';
import { Avatar } from '@/components/avatar';
import { ThemedText } from '@/components/themed-text';
import { Ionicons } from '@/components/ui/brand-icons';
import { AppSheet } from '@/components/ui/app-sheet';
import { CalendarField, calendarValue } from '@/components/ui/calendar-field';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Chip, PillButton } from '@/components/ui/pill-button';
import { ThemedInput } from '@/components/ui/themed-input';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { BoardDetail } from '@/lib/board-types';
import { compactMoney, currencySymbol } from './budget-helpers';
import { TripChoices, TripError, TripField, tripStyles } from './workspace-controls';

type IconName = keyof typeof Ionicons.glyphMap;

const EXPENSE_CATEGORY_TILES: { key: string; label: string; icon: IconName }[] = [
  { key: 'Accommodation', label: 'Stay', icon: 'bed-outline' },
  { key: 'Food and drinks', label: 'Food', icon: 'restaurant-outline' },
  { key: 'Transportation', label: 'Transport', icon: 'car-outline' },
  { key: 'Tickets', label: 'Tickets', icon: 'ticket-outline' },
  { key: 'Shopping', label: 'Shopping', icon: 'bag-handle-outline' },
  { key: 'Miscellaneous', label: 'Other', icon: 'ellipsis-horizontal-circle-outline' },
];
const TITLE_SUGGESTIONS = ['Chai & snacks', 'Auto ride', 'Entry tickets', 'Dinner'];

function tileIcon(name: string): IconName {
  return EXPENSE_CATEGORY_TILES.find((tile) => tile.key === name)?.icon ?? 'pricetag-outline';
}

export function ExpenseEditor({ board, data, expense, initialCategory, editable, pending, error, onClose, onSave, onDelete }: {
  board: BoardDetail;
  data: TripBudgetDetail;
  expense?: TripExpense;
  initialCategory?: string;
  editable: boolean;
  pending: boolean;
  error?: string;
  onClose: () => void;
  onSave: (value: ExpenseInput) => void;
  onDelete: () => void;
}) {
  const theme = useTheme();
  const base = data.settings.currency;
  const baseSymbol = currencySymbol(base);
  const startingCategory = expense?.category ?? initialCategory ?? 'Miscellaneous';
  const startsAsCustom = !EXPENSE_CATEGORY_TILES.some((tile) => tile.key === startingCategory);
  const [title, setTitle] = useState(expense?.title ?? '');
  const [currency, setCurrency] = useState(expense?.currency ?? base);
  const [amount, setAmount] = useState(expense ? minorInput(expense.amountMinor, currency) : '');
  const [amountFocused, setAmountFocused] = useState(false);
  const [rate, setRate] = useState(expense?.exchangeRate ?? '');
  const [category, setCategory] = useState(startingCategory);
  const [customCategory, setCustomCategory] = useState(startsAsCustom ? startingCategory : '');
  const [customOpen, setCustomOpen] = useState(startsAsCustom);
  const [status, setStatus] = useState<ExpenseInput['status']>(expense?.status ?? 'actual');
  const [day, setDay] = useState(expense?.sectionId ?? '');
  const [place, setPlace] = useState(expense?.itemId ?? '');
  const [date, setDate] = useState(expense?.date ?? board.startDate ?? calendarValue(new Date()));
  const [payer, setPayer] = useState(expense?.paidBy ?? '');
  const [notes, setNotes] = useState(expense?.notes ?? '');
  const [participants, setParticipants] = useState(() => new Set(expense?.shares.map(({ userId }) => userId) ?? []));
  const [custom, setCustom] = useState(Boolean(expense?.shares.length && expense.shares.length > 1));
  const [shares, setShares] = useState(() => Object.fromEntries(expense?.shares.map(({ userId, amountMinor }) => [userId, minorInput(amountMinor, base)]) ?? []));
  const [validation, setValidation] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(Boolean(expense));
  const money = parseMinor(amount, currency);
  const converted = money === null ? null : convertExpense(money, currency, base, rate);
  const disabled = !editable || pending;
  const places = board.sections.filter((section) => !day || day === section.id).flatMap((section) => section.items.filter(isDestination));
  const amountDisplay = amountFocused ? amount : formatMinor(money ?? 0, currency);
  const suggestions = [...new Set([...data.expenses.map((item) => item.title), ...TITLE_SUGGESTIONS])].filter(Boolean).slice(0, 4);
  const dynamicTiles = EXPENSE_CATEGORY_TILES.some((tile) => tile.key === category)
    ? EXPENSE_CATEGORY_TILES
    : [...EXPENSE_CATEGORY_TILES, { key: category, label: category, icon: tileIcon(category) }];
  const amountLabel = money !== null && money > 0 ? formatMinor(money, currency) : null;
  const saveLabel = expense ? 'Save expense' : amountLabel ? `Add ${amountLabel} expense` : 'Add expense';

  function addQuick(major: number) {
    const factor = 10 ** currencyDigits(currency);
    const current = parseMinor(amount, currency) ?? 0;
    const next = Math.min(MAX_EXPENSE_MINOR, current + Math.round(major * factor));
    setAmount(minorInput(next, currency));
    setAmountFocused(false);
  }

  function selectCategory(key: string) {
    setCategory(key);
    setCustomCategory('');
    setCustomOpen(false);
  }

  function save() {
    const cleanCategory = category.trim();
    if (!title.trim() || !money || !converted || !date || !cleanCategory) {
      setValidation('Enter a name, category, date and amount. Foreign currencies need an exchange rate.');
      return;
    }
    const ids = [...participants];
    const customShares = ids.map((userId) => ({ userId, amountMinor: parseMinor(shares[userId] ?? '', base) }));
    if (custom && (!customShares.length || customShares.some(({ amountMinor }) => amountMinor === null)
        || customShares.reduce((sum, row) => sum + (row.amountMinor ?? 0), 0) !== converted)) {
      setValidation('Custom shares must total ' + formatMinor(converted, base) + '.');
      return;
    }
    setValidation('');
    onSave({
      title: title.trim(), amountMinor: money, currency, category: cleanCategory, date, status,
      exchangeRate: currency === base ? null : rate, sectionId: day || null, itemId: place || null, paidBy: payer || null,
      expectedUpdatedAt: expense?.updatedAt, notes: notes.trim() || null,
      ...(custom ? { shares: customShares.map((row) => ({ userId: row.userId, amountMinor: row.amountMinor! })) } : ids.length ? { participantIds: ids } : {}),
    });
  }

  return <AppSheet
    expanded
    title={expense ? 'Expense details' : 'Add expense'}
    subtitle={`${board.title} · ${base} (${baseSymbol})`}
    onClose={onClose}
  >
    <View style={styles.amountCard}>
      <View style={styles.topRow}>
        <ThemedText type="small" style={styles.muted}>Amount</ThemedText>
        <View style={styles.toggle}>
          {(['actual', 'planned'] as const).map((option) => {
            const active = status === option;
            return <Pressable
              key={option}
              accessibilityRole="button"
              accessibilityLabel={option === 'actual' ? 'Actual expense' : 'Planned expense'}
              accessibilityState={{ selected: active }}
              disabled={disabled}
              onPress={() => setStatus(option)}
              style={[styles.toggleItem, active && { backgroundColor: '#FFFFFF' }]}
            >
              <ThemedText type="smallBold" style={{ color: active ? '#18191B' : '#D4D4D8', fontSize: 12 }}>{option === 'actual' ? 'Actual' : 'Planned'}</ThemedText>
            </Pressable>;
          })}
        </View>
      </View>
      <View style={styles.amountRow}>
        <TextInput
          accessibilityLabel="Amount"
          editable={!disabled}
          keyboardType="decimal-pad"
          maxLength={18}
          placeholder="0"
          placeholderTextColor="#8C8F96"
          selectionColor={theme.accent}
          selectTextOnFocus
          style={styles.amountInput}
          value={amountDisplay}
          onBlur={() => setAmountFocused(false)}
          onChangeText={(value) => {
            setValidation('');
            setAmount(value);
          }}
          onFocus={() => setAmountFocused(true)}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Clear amount"
          disabled={disabled}
          onPress={() => { setAmount(''); setAmountFocused(false); }}
          style={styles.clearPill}
        >
          <ThemedText type="smallBold" style={styles.strong}>Clear</ThemedText>
        </Pressable>
      </View>
      <View style={styles.quickRow}>
        {[100, 500, 1000, 5000].map((value) => (
          <Pressable
            key={value}
            accessibilityRole="button"
            accessibilityLabel={`Add ${value}`}
            disabled={disabled}
            onPress={() => addQuick(value)}
            style={styles.quickChip}
          >
            <ThemedText type="smallBold" style={styles.strong}>+{compactMoney(value, currency)}</ThemedText>
          </Pressable>
        ))}
      </View>
    </View>

    <View style={styles.section}>
      <ThemedText type="smallBold">Category</ThemedText>
      <View style={styles.categoryGrid}>
        {dynamicTiles.map((tile) => {
          const active = category === tile.key;
          return <Pressable
            key={tile.key}
            accessibilityRole="button"
            accessibilityLabel={tile.label}
            accessibilityState={{ selected: active, disabled }}
            disabled={disabled}
            onPress={() => selectCategory(tile.key)}
            style={[styles.categoryTile, {
              backgroundColor: active ? theme.primary : theme.surfaceCard,
              borderColor: active ? theme.primary : theme.borderSubtle,
            }]}
          >
            <Ionicons name={tile.icon} size={20} color={active ? theme.onPrimary : theme.text} />
            <ThemedText type="smallBold" numberOfLines={1} style={[styles.categoryTileLabel, { color: active ? theme.onPrimary : theme.text }]}>{tile.label}</ThemedText>
          </Pressable>;
        })}
      </View>
      {customOpen ? (
        <TripField
          label="Custom category"
          value={customCategory}
          onChangeText={(value) => {
            setCustomCategory(value);
            setCategory(value.trim() || 'Miscellaneous');
          }}
          maxLength={80}
          placeholder="Name this category"
          autoFocus={startsAsCustom}
        />
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add custom category"
          disabled={disabled}
          onPress={() => { setCustomCategory(category); setCustomOpen(true); }}
          style={styles.customCategoryLink}
        >
          <Ionicons name="add" size={14} color={theme.textSecondary} />
          <ThemedText type="small" themeColor="textSecondary">Custom category</ThemedText>
        </Pressable>
      )}
    </View>

    <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
      <ThemedText type="smallBold">What was this for?</ThemedText>
      <ThemedInput
        accessibilityLabel="Expense name"
        editable={!disabled}
        maxLength={160}
        placeholder="Rooftop chai & snacks"
        value={title}
        onChangeText={(value) => { setValidation(''); setTitle(value); }}
        style={[styles.titleInput, { backgroundColor: theme.backgroundElement, borderColor: 'transparent', color: theme.text }]}
      />
      <View style={styles.suggestionRow}>
        {suggestions.map((suggestion) => {
          const active = title === suggestion;
          return <Pressable
            key={suggestion}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            disabled={disabled}
            onPress={() => setTitle(suggestion)}
            style={[styles.suggestionChip, { backgroundColor: active ? theme.primary : theme.backgroundElement }]}
          >
            <ThemedText type="smallBold" style={{ color: active ? theme.onPrimary : theme.text, fontSize: 12 }}>{suggestion}</ThemedText>
          </Pressable>;
        })}
      </View>
    </View>

    <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
      <ThemedText type="smallBold">Paid by</ThemedText>
      <View style={styles.payerRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Paid by me"
          accessibilityState={{ selected: payer === '' }}
          disabled={disabled}
          onPress={() => setPayer('')}
          style={[styles.payerChip, { backgroundColor: payer === '' ? theme.primary : theme.backgroundElement }]}
        >
          <View style={[styles.payerMe, { backgroundColor: payer === '' ? 'rgba(255,255,255,0.2)' : theme.surfaceCard }]}>
            <Ionicons name="person" size={13} color={payer === '' ? theme.onPrimary : theme.textSecondary} />
          </View>
          <ThemedText type="smallBold" style={{ color: payer === '' ? theme.onPrimary : theme.text }}>Me</ThemedText>
        </Pressable>
        {data.travelers.map((user) => {
          const active = payer === user.id;
          return <Pressable
            key={user.id}
            accessibilityRole="button"
            accessibilityLabel={`Paid by ${user.name}`}
            accessibilityState={{ selected: active }}
            disabled={disabled}
            onPress={() => setPayer(user.id)}
            style={[styles.payerChip, { backgroundColor: active ? theme.primary : theme.backgroundElement }]}
          >
            <Avatar uri={user.avatarUrl} name={user.name} size={22} />
            <ThemedText type="smallBold" numberOfLines={1} style={[styles.payerName, { color: active ? theme.onPrimary : theme.text }]}>{user.name}</ThemedText>
          </Pressable>;
        })}
      </View>
    </View>

    <View style={styles.moreRow}>
      <PillButton
        compact
        variant="secondary"
        label={moreOpen ? 'Hide options' : 'More options'}
        icon={<Ionicons name={moreOpen ? 'chevron-up' : 'chevron-down'} size={16} color={theme.text} />}
        onPress={() => setMoreOpen((value) => !value)}
      />
    </View>

    {moreOpen ? (
      <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
        <TripChoices label="Currency" value={currency} onChange={setCurrency} options={TRIP_CURRENCIES.map((value) => ({ value, label: value }))} disabled={disabled} />
        {currency !== base && <>
          <TripField label={'Exchange rate (' + base + ' per ' + currency + ')'} editable={!disabled} keyboardType="decimal-pad" value={rate} onChangeText={setRate} />
          {converted !== null && <ThemedText type="smallBold">{formatMinor(converted, base)}</ThemedText>}
        </>}
        {editable ? <CalendarField label="Expense date" value={date} onChange={setDate} clearable={false} /> : <ThemedText type="small">{date}</ThemedText>}
        <TripChoices label="Day" value={day} onChange={(value) => { setDay(value); setPlace(''); }} disabled={disabled}
          options={[{ value: '', label: 'No day' }, ...orderedTripDays(board.sections).map((section) => ({ value: section.id, label: section.title }))]} />
        <TripChoices label="Destination" value={place} onChange={setPlace} disabled={disabled}
          options={[{ value: '', label: 'None' }, ...places.map((item) => ({ value: item.id, label: item.title }))]} />
        <TripChoices label="Split method" value={custom ? 'custom' : 'equal'} onChange={(value) => setCustom(value === 'custom')} disabled={disabled}
          options={[{ value: 'equal', label: 'Equal' }, { value: 'custom', label: 'Custom amounts' }]} />
        <ThemedText type="smallBold">Participants</ThemedText>
        {data.travelers.map((user) => <View style={tripStyles.wrap} key={user.id}>
          <Chip label={user.name} active={participants.has(user.id)} disabled={disabled} onPress={() => {
            const selected = new Set(participants);
            if (selected.has(user.id)) selected.delete(user.id); else selected.add(user.id);
            setParticipants(selected);
          }} />
          {custom && participants.has(user.id) && <View style={tripStyles.grow}><TripField editable={!disabled} label={base + ' share'} value={shares[user.id] ?? ''} keyboardType="decimal-pad" onChangeText={(value) => setShares({ ...shares, [user.id]: value })} /></View>}
        </View>)}
        <TripField editable={!disabled} label="Notes" multiline value={notes} onChangeText={setNotes} maxLength={1000} />
      </View>
    ) : null}

    <TripError>{validation || error}</TripError>
    {editable && <>
      <PillButton
        label={saveLabel}
        backgroundColor={theme.accent}
        leadingIcon={<Ionicons name="checkmark" size={17} color={theme.onAccent} />}
        loading={pending}
        onPress={save}
        style={styles.fullButton}
      />
      {expense && <PillButton variant="ghost" label="Delete expense" disabled={pending} onPress={() => setDeleteOpen(true)} />}
    </>}
    <ConfirmDialog
      visible={deleteOpen}
      title="Delete expense?"
      message={expense ? `Remove "${expense.title}" from this budget.` : undefined}
      confirmLabel="Delete"
      destructive
      loading={pending}
      onConfirm={() => { setDeleteOpen(false); onDelete(); }}
      onClose={() => setDeleteOpen(false)}
    />
  </AppSheet>;
}

const styles = StyleSheet.create({
  fullButton: { width: '100%' },
  amountCard: { backgroundColor: '#18191B', borderRadius: 24, padding: Spacing.four, gap: Spacing.three },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  muted: { color: '#A7A9AE' },
  strong: { color: '#FFFFFF' },
  toggle: { flexDirection: 'row', backgroundColor: '#2B2D31', borderRadius: Radius.full, padding: 3 },
  toggleItem: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: Radius.full },
  amountRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  amountInput: { flex: 1, color: '#FFFFFF', fontSize: 30, lineHeight: 36, fontWeight: '700', padding: 0 },
  clearPill: { backgroundColor: '#2B2D31', borderRadius: Radius.full, paddingHorizontal: Spacing.three, paddingVertical: 6 },
  quickRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  quickChip: { backgroundColor: '#2B2D31', borderRadius: Radius.full, paddingHorizontal: 12, paddingVertical: 7 },
  section: { gap: Spacing.two },
  categoryGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 8 },
  categoryTile: { width: '31.5%', minHeight: 68, borderRadius: Radius.lg, borderWidth: 1, alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 4 },
  categoryTileLabel: { fontSize: 12, lineHeight: 16 },
  customCategoryLink: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingVertical: 2 },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: Radius.xl, padding: Spacing.three, gap: Spacing.two },
  titleInput: { minHeight: 50, borderRadius: Radius.lg, borderWidth: 0, paddingHorizontal: Spacing.three, fontSize: 15 },
  suggestionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  suggestionChip: { borderRadius: Radius.full, paddingHorizontal: 12, paddingVertical: 6 },
  payerRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  payerChip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: Radius.full, paddingLeft: 4, paddingRight: 12, paddingVertical: 4 },
  payerMe: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  payerName: { maxWidth: 110, fontSize: 12, lineHeight: 16 },
  moreRow: { flexDirection: 'row', alignItems: 'center' },
});
