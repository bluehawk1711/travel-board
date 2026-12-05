import { useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  convertExpense, EXPENSE_CATEGORIES, formatMinor, isDestination, minorInput, orderedTripDays, parseMinor,
  TRAVEL_WORKSPACE_COLORS, TRIP_CURRENCIES, type ExpenseInput, type TripBudget, type TripBudgetDetail, type TripExpense,
} from '@travel-board/shared';
import { ThemedText } from '@/components/themed-text';
import { AppSheet } from '@/components/ui/app-sheet';
import { CalendarField, calendarValue } from '@/components/ui/calendar-field';
import { LoadingSection } from '@/components/ui/loading-section';
import { Chip, PillButton } from '@/components/ui/pill-button';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { workspaceApi } from '@/lib/api';
import type { BoardDetail } from '@/lib/board-types';
import { queryKeys } from '@/lib/query-keys';
import { TripChoices, TripError, TripField, TripPanel, tripStyles } from './workspace-controls';

function categoriesFor(data: TripBudgetDetail) {
  return [...new Set([...EXPENSE_CATEGORIES, ...data.settings.categoryLimits.map(({ category }) => category), ...data.expenses.map(({ category }) => category)])];
}

function BudgetConfiguration({ budget, busy, error, onClose, onSave }: {
  budget: TripBudgetDetail; busy: boolean; error?: string; onClose: () => void; onSave: (value: TripBudget) => void;
}) {
  const settings = budget.settings;
  const [currency, setCurrency] = useState(settings.currency);
  const [limit, setLimit] = useState(settings.limitMinor == null ? '' : minorInput(settings.limitMinor, currency));
  const [daily, setDaily] = useState(settings.dailyLimitMinor == null ? '' : minorInput(settings.dailyLimitMinor, currency));
  const [people, setPeople] = useState(settings.travelerCount?.toString() ?? '');
  const [newCategory, setNewCategory] = useState('');
  const [names, setNames] = useState(() => categoriesFor(budget));
  const [limits, setLimits] = useState(() => Object.fromEntries(settings.categoryLimits.map(({ category, amountMinor }) => [category, minorInput(amountMinor, currency)])));
  const [invalid, setInvalid] = useState('');
  function save() {
    const limitMinor = limit.trim() ? parseMinor(limit, currency) : null;
    const dailyLimitMinor = daily.trim() ? parseMinor(daily, currency) : null;
    const categories = names.flatMap((category) => limits[category]?.trim() ? [{ category, amountMinor: parseMinor(limits[category], currency) }] : []);
    const travelerCount = people ? Number(people) : null;
    if ((limit.trim() && limitMinor === null) || (daily.trim() && dailyLimitMinor === null) || categories.some(({ amountMinor }) => amountMinor === null)
      || (travelerCount !== null && (!Number.isInteger(travelerCount) || travelerCount < 1 || travelerCount > 100))) {
      setInvalid('Check the limits and enter between 1 and 100 travelers.');
      return;
    }
    setInvalid('');
    onSave({ currency, limitMinor, dailyLimitMinor, travelerCount,
      categoryLimits: categories.map(({ category, amountMinor }) => ({ category, amountMinor: amountMinor! })) });
  }
  return <AppSheet expanded title="Budget settings" onClose={onClose}>
    <TripChoices label="Base currency" value={currency} onChange={setCurrency} options={TRIP_CURRENCIES.map((value) => ({ value, label: value }))} disabled={budget.expenses.length > 0} />
    <TripField label="Trip limit" keyboardType="decimal-pad" value={limit} onChangeText={setLimit} />
    <TripField label="Daily limit" keyboardType="decimal-pad" value={daily} onChangeText={setDaily} />
    <TripField label="Traveler count" keyboardType="number-pad" maxLength={3} value={people} onChangeText={setPeople} placeholder={String(budget.travelers.length)} />
    <ThemedText type="smallBold">Category limits</ThemedText>
    {names.map((name) => <TripField key={name} label={name} keyboardType="decimal-pad" value={limits[name] ?? ''} onChangeText={(value) => setLimits({ ...limits, [name]: value })} />)}
    <TripField label="Custom category" value={newCategory} onChangeText={setNewCategory} maxLength={80} />
    <PillButton compact variant="secondary" label="Add category" disabled={!newCategory.trim() || names.length >= 40} onPress={() => {
      const name = newCategory.trim();
      if (!names.some((item) => item.toLowerCase() === name.toLowerCase())) setNames([...names, name]);
      setNewCategory('');
    }} />
    <TripError>{invalid || error}</TripError>
    <PillButton label="Save budget" loading={busy} onPress={save} />
  </AppSheet>;
}

function ExpenseEditor({ board, data, expense, editable, pending, error, onClose, onSave, onDelete }: {
  board: BoardDetail; data: TripBudgetDetail; expense?: TripExpense; editable: boolean; pending: boolean; error?: string;
  onClose: () => void; onSave: (value: ExpenseInput) => void; onDelete: () => void;
}) {
  const base = data.settings.currency;
  const [title, setTitle] = useState(expense?.title ?? '');
  const [currency, setCurrency] = useState(expense?.currency ?? base);
  const [amount, setAmount] = useState(expense ? minorInput(expense.amountMinor, currency) : '');
  const [rate, setRate] = useState(expense?.exchangeRate ?? '');
  const [category, setCategory] = useState(expense?.category ?? 'Miscellaneous');
  const [newCategory, setNewCategory] = useState('');
  const [status, setStatus] = useState<ExpenseInput['status']>(expense?.status ?? 'planned');
  const [day, setDay] = useState(expense?.sectionId ?? '');
  const [place, setPlace] = useState(expense?.itemId ?? '');
  const [date, setDate] = useState(expense?.date ?? board.startDate ?? calendarValue(new Date()));
  const [payer, setPayer] = useState(expense?.paidBy ?? '');
  const [notes, setNotes] = useState(expense?.notes ?? '');
  const [participants, setParticipants] = useState(() => new Set(expense?.shares.map(({ userId }) => userId) ?? []));
  const [custom, setCustom] = useState(Boolean(expense?.shares.length && expense.shares.length > 1));
  const [shares, setShares] = useState(() => Object.fromEntries(expense?.shares.map(({ userId, amountMinor }) => [userId, minorInput(amountMinor, base)]) ?? []));
  const [validation, setValidation] = useState('');
  const money = parseMinor(amount, currency);
  const converted = money === null ? null : convertExpense(money, currency, base, rate);
  const disabled = !editable || pending;
  const places = board.sections.filter((section) => !day || day === section.id).flatMap((section) => section.items.filter(isDestination));
  function save() {
    const cleanCategory = category === 'custom' ? newCategory.trim() : category;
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
  return <AppSheet expanded title={expense ? 'Expense details' : 'Add expense'} onClose={onClose}>
    <TripField editable={!disabled} label="Expense name" value={title} onChangeText={setTitle} maxLength={160} />
    <TripField editable={!disabled} label="Amount" keyboardType="decimal-pad" value={amount} onChangeText={setAmount} />
    <TripChoices label="Currency" value={currency} onChange={setCurrency} options={TRIP_CURRENCIES.map((value) => ({ value, label: value }))} disabled={disabled} />
    {currency !== base && <>
      <TripField label={'Exchange rate (' + base + ' per ' + currency + ')'} editable={!disabled} keyboardType="decimal-pad" value={rate} onChangeText={setRate} />
      {converted !== null && <ThemedText type="smallBold">{formatMinor(converted, base)}</ThemedText>}
    </>}
    <TripChoices label="Status" value={status} onChange={setStatus} options={[{ value: 'planned', label: 'Planned' }, { value: 'actual', label: 'Actual' }]} disabled={disabled} />
    {editable ? <CalendarField label="Expense date" value={date} onChange={setDate} clearable={false} /> : <ThemedText type="small">{date}</ThemedText>}
    <TripChoices label="Category" value={category} onChange={setCategory} disabled={disabled}
      options={[...categoriesFor(data).map((value) => ({ value, label: value })), { value: 'custom', label: 'Custom category' }]} />
    {category === 'custom' && <TripField label="Category name" editable={!disabled} value={newCategory} onChangeText={setNewCategory} maxLength={80} />}
    <TripChoices label="Day" value={day} onChange={(value) => { setDay(value); setPlace(''); }} disabled={disabled}
      options={[{ value: '', label: 'No day' }, ...orderedTripDays(board.sections).map((section) => ({ value: section.id, label: section.title }))]} />
    <TripChoices label="Destination" value={place} onChange={setPlace} disabled={disabled}
      options={[{ value: '', label: 'None' }, ...places.map((item) => ({ value: item.id, label: item.title }))]} />
    <TripChoices label="Paid by" value={payer} onChange={setPayer} disabled={disabled}
      options={[{ value: '', label: 'Me for actual expenses' }, ...data.travelers.map((user) => ({ value: user.id, label: user.name }))]} />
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
    <TripError>{validation || error}</TripError>
    {editable && <>
      <PillButton label="Save expense" loading={pending} onPress={save} />
      {expense && <PillButton variant="ghost" label="Delete expense" disabled={pending} onPress={() => Alert.alert('Delete this expense?', undefined, [
        { text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: onDelete },
      ])} />}
    </>}
  </AppSheet>;
}

export function TravelBudget({ board, editable }: { board: BoardDetail; editable: boolean }) {
  const theme = useTheme();
  const client = useQueryClient();
  const key = queryKeys.boardBudget(board.id);
  const data = useQuery({ queryKey: key, queryFn: () => workspaceApi.budget(board.id), enabled: Boolean(board.role) });
  const [panel, setPanel] = useState<'settings' | 'expense'>();
  const [expense, setExpense] = useState<TripExpense>();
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
  const configure = useMutation({ mutationFn: (value: TripBudget) => workspaceApi.configureBudget(board.id, value), onSuccess: finished });
  const showExpense = (item?: TripExpense) => { setExpense(item); save.reset(); remove.reset(); setPanel('expense'); };
  if (!board.role) return <TripPanel><ThemedText type="subtitle">Budget is private</ThemedText><ThemedText type="small">Trip members can view expenses.</ThemedText></TripPanel>;
  if (data.isPending) return <LoadingSection for="board" />;
  if (!data.data) return <TripPanel><TripError>{data.error?.message}</TripError><PillButton label="Retry budget" onPress={() => void data.refetch()} /></TripPanel>;
  const budget = data.data;
  const { settings, summary } = budget;
  const money = (amount: number) => formatMinor(amount, settings.currency);
  const visible = budget.expenses.filter((item) => (!category || item.category === category) && (!status || item.status === status) && (!date || item.date === date));
  const limit = Math.max(1, ...summary.daily.map((day) => day.actual + day.planned));
  const name = (id: string) => budget.travelers.find((user) => user.id === id)?.name ?? 'Former traveler';
  return <View style={tripStyles.stack}>
    <View style={tripStyles.split}><ThemedText type="subtitle">Trip budget</ThemedText>
      {editable && <PillButton compact variant="ghost" label="Budget settings" onPress={() => { configure.reset(); setPanel('settings'); }} />}
    </View>
    <View style={styles.overview}>
      <ThemedText type="smallBold" style={styles.white}>{summary.remaining === null ? 'Estimated trip cost' : 'Remaining budget'}</ThemedText>
      <ThemedText type="title" style={styles.balance}>{money(summary.remaining ?? summary.estimate)}</ThemedText>
      {summary.utilization !== null && <>
        <View style={styles.track} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.min(100, summary.utilization) }}>
          <View style={[styles.meter, { width: `${Math.min(100, summary.utilization)}%` }]} />
        </View>
        <ThemedText type="small" style={styles.white}>{summary.utilization}% spent</ThemedText>
      </>}
      <View style={tripStyles.wrap}>
        {([
          ['Actual', summary.actual], ['Planned', summary.planned], ['Estimated total', summary.estimate],
          ['Per traveler', summary.perPerson], ['Average per day', summary.averageDaily], ['After planned', summary.uncommitted],
        ] as const).filter((row) => row[1] != null).map(([key, value]) => <View key={key} style={styles.stat}>
          <ThemedText type="small" style={styles.white}>{key}</ThemedText>
          <ThemedText type="smallBold" style={styles.white}>{money(value!)}</ThemedText>
        </View>)}
      </View>
    </View>
    {editable && <PillButton label="Add expense" onPress={() => showExpense()} />}
    <TripPanel><ThemedText type="smallBold">Daily spending</ThemedText>
      {settings.dailyLimitMinor != null && <ThemedText type="small" themeColor="textSecondary">Daily limit · {money(settings.dailyLimitMinor)}</ThemedText>}
      {summary.daily.length ? summary.daily.map((day) => <View key={day.date} style={tripStyles.field}>
        <View style={tripStyles.split}><ThemedText type="small">{day.date}</ThemedText>
          <ThemedText type="small">{money(day.actual)} spent · {money(day.planned)} planned</ThemedText></View>
        <View style={[styles.chart, { backgroundColor: theme.backgroundElement }]}>
          <View style={[styles.bar, { backgroundColor: theme.text, width: `${day.actual / limit * 100}%` }]} />
          <View style={[styles.bar, { backgroundColor: TRAVEL_WORKSPACE_COLORS.route, width: `${day.planned / limit * 100}%` }]} />
        </View>
      </View>) : <ThemedText type="small" themeColor="textSecondary">No spending recorded yet.</ThemedText>}
    </TripPanel>
    {categoriesFor(budget).some((name) => settings.categoryLimits.some((row) => row.category === name) || summary.categories.some((row) => row.category === name)) &&
      <TripPanel><ThemedText type="smallBold">By category</ThemedText>{categoriesFor(budget).map((name) => {
        const amount = summary.categories.find((item) => item.category === name);
        const maximum = settings.categoryLimits.find((item) => item.category === name);
        if (!amount && !maximum) return null;
        return <View key={name} style={tripStyles.split}><ThemedText type="small">{name}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">{money(amount?.actual ?? 0)} spent{maximum ? ' · ' + money(maximum.amountMinor) + ' limit' : ''}</ThemedText>
        </View>;
      })}</TripPanel>}
    <TripPanel><ThemedText type="smallBold">Expenses</ThemedText>
      {budget.expenses.length > 0 && <>
        <TripChoices label="Status" value={status} options={[{ value: '', label: 'All' }, { value: 'planned', label: 'Planned' }, { value: 'actual', label: 'Actual' }]} onChange={setStatus} />
        <TripChoices label="Category" value={category} options={[{ value: '', label: 'All' }, ...categoriesFor(budget).map((value) => ({ value, label: value }))]} onChange={setCategory} />
        <CalendarField label="Filter date" value={date} onChange={setDate} />
      </>}
      {visible.length ? visible.map((item) => <Pressable key={item.id} accessibilityRole="button" onPress={() => showExpense(item)}
        style={[styles.expense, { borderColor: theme.borderSubtle }]}>
        <View style={tripStyles.grow}><ThemedText type="smallBold">{item.title}</ThemedText><ThemedText type="small" themeColor="textSecondary">{item.category} · {item.status}</ThemedText></View>
        <ThemedText type="smallBold">{money(item.baseAmountMinor)}</ThemedText>
      </Pressable>) : <ThemedText type="small" themeColor="textSecondary">{budget.expenses.length ? 'No expenses match these filters.' : 'No expenses yet.'}</ThemedText>}
    </TripPanel>
    {summary.balances.length > 0 && <TripPanel><ThemedText type="smallBold">Shared expenses</ThemedText>
      {summary.balances.map((row) => <ThemedText key={row.id} type="small">{name(row.id)} · Paid {money(row.paid)} · Share {money(row.owed)} · Balance {money(row.balance)}</ThemedText>)}
      {summary.settlements.map((row) => <ThemedText key={row.from + ':' + row.to} type="smallBold">{name(row.from)} owes {name(row.to)} {money(row.amountMinor)}</ThemedText>)}
    </TripPanel>}
    {panel === 'settings' && <BudgetConfiguration budget={budget} onClose={close} onSave={(value) => configure.mutate(value)} busy={configure.isPending} error={configure.error?.message} />}
    {panel === 'expense' && <ExpenseEditor board={board} data={budget} expense={expense} editable={editable} onClose={close}
      onSave={(value) => save.mutate(value)} onDelete={() => { if (expense) remove.mutate(expense.id); }}
      pending={save.isPending || remove.isPending} error={(save.error || remove.error)?.message} />}
  </View>;
}

const styles = StyleSheet.create({
  overview: { backgroundColor: TRAVEL_WORKSPACE_COLORS.forest, borderRadius: Radius.xl, gap: Spacing.two, padding: Spacing.four },
  balance: { color: TRAVEL_WORKSPACE_COLORS.onForest, fontVariant: ['tabular-nums'] },
  white: { color: TRAVEL_WORKSPACE_COLORS.onForest },
  stat: { width: '30%', minWidth: 80, gap: Spacing.half, paddingTop: Spacing.one },
  track: { height: 6, borderRadius: Radius.full, overflow: 'hidden', backgroundColor: '#FFFFFF38' },
  meter: { height: '100%', backgroundColor: TRAVEL_WORKSPACE_COLORS.lime },
  chart: { flexDirection: 'row', height: 6, borderRadius: Radius.full, overflow: 'hidden' },
  bar: { height: '100%' },
  expense: { minHeight: 54, paddingVertical: Spacing.two, borderTopWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
});
