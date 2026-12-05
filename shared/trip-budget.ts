export const EXPENSE_CATEGORIES = [
  'Accommodation', 'Transportation', 'Food and drinks', 'Activities', 'Tickets', 'Shopping', 'Miscellaneous',
] as const;

export type ExpenseStatus = 'planned' | 'actual';
export interface ExpenseShare { userId: string; amountMinor: number }

export interface TripExpense {
  id: string;
  boardId: string;
  title: string;
  amountMinor: number;
  currency: string;
  baseAmountMinor: number;
  exchangeRate: string | null;
  convertedAt: string | null;
  category: string;
  date: string;
  sectionId: string | null;
  itemId: string | null;
  paidBy: string | null;
  shares: ExpenseShare[];
  status: ExpenseStatus;
  notes: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TripBudget {
  currency: string;
  limitMinor: number | null;
  dailyLimitMinor: number | null;
  categoryLimits: { category: string; amountMinor: number }[];
  travelerCount: number | null;
}

export const MAX_EXPENSE_MINOR = 1_000_000_000;
export const EXCHANGE_RATE_PATTERN = /^\d{1,7}(?:\.\d{1,8})?$/;

export function currencyDigits(currency: string): number {
  return new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2;
}

export function parseMinor(value: string, currency: string): number | null {
  const parts = /^(\d+)(?:\.(\d+))?$/.exec(value.trim());
  if (!parts) return null;
  const digits = currencyDigits(currency);
  const decimal = parts[2] ?? '';
  if (decimal.length > digits) return null;
  const amount = Number(parts[1] + decimal.padEnd(digits, '0'));
  return Number.isSafeInteger(amount) && amount <= MAX_EXPENSE_MINOR ? amount : null;
}

export function minorInput(amount: number, currency: string): string {
  const digits = currencyDigits(currency);
  const value = String(amount).padStart(digits + 1, '0');
  return digits ? value.slice(0, -digits) + '.' + value.slice(-digits) : value;
}

export function formatMinor(amount: number, currency: string): string {
  return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(amount / 10 ** currencyDigits(currency));
}

/** Exact conversion with half-up rounding into the base currency's smallest unit. */
export function convertExpense(amountMinor: number, currency: string, base: string, rate?: string | null): number | null {
  if (!Number.isSafeInteger(amountMinor) || amountMinor < 0 || amountMinor > MAX_EXPENSE_MINOR) return null;
  if (currency === base) return amountMinor;
  if (!rate || !EXCHANGE_RATE_PATTERN.test(rate)) return null;
  const [whole, decimal = ''] = rate.split('.');
  const multiplier = BigInt(whole + decimal);
  if (multiplier === BigInt(0)) return null;
  const divisor = BigInt(10) ** BigInt(decimal.length + currencyDigits(currency));
  const amount = BigInt(amountMinor) * multiplier * BigInt(10) ** BigInt(currencyDigits(base));
  const converted = (amount + divisor / BigInt(2)) / divisor;
  return converted > MAX_EXPENSE_MINOR ? null : Number(converted);
}

export function equalExpenseShares(amountMinor: number, userIds: string[]): ExpenseShare[] {
  const participants = [...new Set(userIds)].sort();
  if (!participants.length) return [];
  const base = Math.floor(amountMinor / participants.length);
  return participants.map((userId, index) => ({
    userId, amountMinor: base + (index < amountMinor % participants.length ? 1 : 0),
  }));
}

export function budgetTotals(budget: TripBudget, expenses: TripExpense[], days: number, memberCount: number) {
  let actual = 0;
  let planned = 0;
  const categories = new Map<string, { category: string; actual: number; planned: number }>();
  const daily = new Map<string, { date: string; actual: number; planned: number }>();
  const travelerTotals = new Map<string, { id: string; paid: number; owed: number }>();
  function traveler(id: string) {
    const total = travelerTotals.get(id) ?? { id, paid: 0, owed: 0 };
    travelerTotals.set(id, total);
    return total;
  }
  for (const item of expenses) {
    const amount = item.baseAmountMinor;
    const category = categories.get(item.category) ?? { category: item.category, actual: 0, planned: 0 };
    const date = daily.get(item.date) ?? { date: item.date, actual: 0, planned: 0 };
    category[item.status] += amount;
    date[item.status] += amount;
    categories.set(item.category, category);
    daily.set(item.date, date);
    if (item.status === 'planned') {
      planned += amount;
      continue;
    }
    actual += amount;
    if (item.paidBy && item.shares.length) {
      traveler(item.paidBy).paid += amount;
      for (const share of item.shares) traveler(share.userId).owed += share.amountMinor;
    }
  }
  const balances = [...travelerTotals.values()].map((total) => ({ ...total, balance: total.paid - total.owed }));
  const creditors = balances.filter((x) => x.balance > 0).map((x) => ({ ...x }));
  const debtors = balances.filter((x) => x.balance < 0).map((x) => ({ ...x }));
  const settlements: { from: string; to: string; amountMinor: number }[] = [];
  let creditIndex = 0;
  let debtIndex = 0;
  while (creditIndex < creditors.length && debtIndex < debtors.length) {
    const credit = creditors[creditIndex];
    const debt = debtors[debtIndex];
    const amountMinor = Math.min(credit.balance, -debt.balance);
    settlements.push({ from: debt.id, to: credit.id, amountMinor });
    credit.balance -= amountMinor;
    debt.balance += amountMinor;
    if (credit.balance === 0) creditIndex++;
    if (debt.balance === 0) debtIndex++;
  }
  const estimate = actual + planned;
  return {
    actual, planned, estimate,
    remaining: budget.limitMinor === null ? null : budget.limitMinor - actual,
    uncommitted: budget.limitMinor === null ? null : budget.limitMinor - estimate,
    averageDaily: Math.round(actual / Math.max(1, days)),
    perPerson: Math.round(estimate / Math.max(1, budget.travelerCount ?? memberCount)),
    utilization: budget.limitMinor ? Math.round(actual * 100 / budget.limitMinor) : null,
    categories: [...categories.values()].sort((a, b) => b.actual + b.planned - a.actual - a.planned),
    daily: [...daily.values()].sort((a, b) => a.date.localeCompare(b.date)),
    balances, settlements,
  };
}

export interface TripBudgetDetail {
  settings: TripBudget;
  expenses: TripExpense[];
  travelers: { id: string; name: string; avatarUrl: string | null }[];
  summary: ReturnType<typeof budgetTotals>;
}

export type ExpenseInput = Pick<TripExpense,
  'title' | 'amountMinor' | 'currency' | 'exchangeRate' | 'category' | 'date' |
  'sectionId' | 'itemId' | 'paidBy' | 'status' | 'notes'> & {
    participantIds?: string[];
    shares?: ExpenseShare[];
    expectedUpdatedAt?: string;
  };
