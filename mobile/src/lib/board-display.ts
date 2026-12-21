import { Platform } from 'react-native';

import type { BoardItem, BoardItemType } from './board-types';
import type { useTheme } from '@/hooks/use-theme';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const TYPE_META: Record<
  BoardItemType,
  {
    icon:
      | 'location-outline'
      | 'restaurant-outline'
      | 'bed-outline'
      | 'sparkles-outline'
      | 'document-text-outline'
      | 'link-outline'
      | 'image-outline'
      | 'airplane-outline'
      | 'cash-outline'
      | 'checkbox-outline';
    label: string;
  }
> = {
  PLACE: { icon: 'location-outline', label: 'Place' },
  RESTAURANT: { icon: 'restaurant-outline', label: 'Dining' },
  HOTEL: { icon: 'bed-outline', label: 'Stay' },
  ACTIVITY: { icon: 'sparkles-outline', label: 'Activity' },
  NOTE: { icon: 'document-text-outline', label: 'Note' },
  LINK: { icon: 'link-outline', label: 'Link' },
  IMAGE: { icon: 'image-outline', label: 'Photo' },
  RESERVATION: { icon: 'airplane-outline', label: 'Booking' },
  EXPENSE: { icon: 'cash-outline', label: 'Expense' },
  CHECKLIST: { icon: 'checkbox-outline', label: 'Checklist' },
};

/** Per-type badge tints — every stop type reads at a glance. */
export function typeTone(
  type: BoardItemType,
  theme: ReturnType<typeof useTheme>,
): { bg: string; fg: string } {
  switch (type) {
    case 'PLACE':
      return { bg: `${theme.info}1F`, fg: theme.info };
    case 'RESTAURANT':
      return { bg: `${theme.golden}1F`, fg: theme.golden };
    case 'HOTEL':
      return { bg: theme.primaryContainer, fg: theme.primaryDark };
    case 'ACTIVITY':
      return { bg: theme.tertiaryLight, fg: theme.tertiary };
    case 'RESERVATION':
      return { bg: `${theme.info}1F`, fg: theme.info };
    case 'EXPENSE':
      return { bg: `${theme.golden}1F`, fg: theme.golden };
    case 'CHECKLIST':
      return { bg: theme.primaryContainer, fg: theme.primaryDark };
    default:
      return { bg: theme.backgroundElement, fg: theme.textSecondary };
  }
}

/** 'HH:MM' (trip-local) → '9:30 AM'; the API stores wall-clock times. */
export function formatClock(value: string | null): string | null {
  if (!value) return null;
  const [h, m] = value.split(':').map(Number);
  if (h == null || m == null || Number.isNaN(h) || Number.isNaN(m)) return null;
  const ampm = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${ampm}`;
}

/** Money for an expense block — falls back to the raw amount + code. */
export function formatMoney(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
}

/**
 * Budget roll-up of the expense blocks in a day or a whole trip
 * (EDITOR_V2_PLAN.md Phase 4.1 — "budget roll-up per day/trip").
 *
 * Stops without an amount do not count. Amounts in mixed currencies are kept
 * apart — the caller shows the first currency's total and the number of
 * blocks, so nothing is silently added together.
 */
export function expenseTotals(items: BoardItem[]): {
  total: number;
  currency: string;
  count: number;
  mixed: boolean;
} | null {
  let total = 0;
  let count = 0;
  let currency: string | null = null;
  let mixed = false;
  for (const item of items) {
    if (item.type !== 'EXPENSE') continue;
    const meta = item.metadata as
      | { kind?: string; amount?: number | null; currency?: string }
      | null;
    if (!meta || meta.kind !== 'EXPENSE') continue;
    if (typeof meta.amount !== 'number' || !Number.isFinite(meta.amount)) continue;
    const code = (meta.currency ?? 'USD').toUpperCase();
    if (currency === null) currency = code;
    else if (currency !== code) mixed = true;
    total += meta.amount;
    count += 1;
  }
  if (count === 0) return null;
  return { total, currency: currency ?? 'USD', count, mixed };
}

/** One category of the budget roll-up. */
export interface ExpenseCategory {
  category: string;
  total: number;
  currency: string;
  count: number;
  /** The category mixes currencies — the caller shows the count, not a sum. */
  mixed: boolean;
}

/**
 * Budget roll-up per category (EDITOR_V2_PLAN.md Phase 4.1 — the
 * per-category breakdown that sits next to the per-day / trip totals).
 *
 * Blocks without a category are grouped under the empty key; the UI labels
 * them. Amounts of different currencies are never added together: the
 * category keeps its first currency and is flagged as mixed.
 */
export function expenseBreakdown(items: BoardItem[]): {
  categories: ExpenseCategory[];
  total: number;
  currency: string;
  count: number;
  mixed: boolean;
} | null {
  const totals = expenseTotals(items);
  if (!totals) return null;

  const groups = new Map<
    string,
    { total: number; count: number; currency: string; mixed: boolean }
  >();
  for (const item of items) {
    if (item.type !== 'EXPENSE') continue;
    const meta = item.metadata as
      | { kind?: string; amount?: number | null; currency?: string; category?: string | null }
      | null;
    if (!meta || meta.kind !== 'EXPENSE') continue;
    if (typeof meta.amount !== 'number' || !Number.isFinite(meta.amount)) continue;
    const code = (meta.currency ?? 'USD').toUpperCase();
    const key = (meta.category ?? '').trim();
    const group = groups.get(key) ?? {
      total: 0,
      count: 0,
      currency: code,
      mixed: false,
    };
    if (group.currency !== code) group.mixed = true;
    group.total += meta.amount;
    group.count += 1;
    groups.set(key, group);
  }

  const categories = [...groups.entries()]
    .map(([category, group]) => ({ category, ...group }))
    .sort((a, b) => b.total - a.total || a.category.localeCompare(b.category));

  return {
    categories,
    total: totals.total,
    currency: totals.currency,
    count: totals.count,
    mixed: totals.mixed,
  };
}

export function formatTime(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const h = d.getHours();
  const m = d.getMinutes();
  const ampm = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${ampm}`;
}

export function dayLabel(index: number): string {
  return `DAY ${String(index + 1).padStart(2, '0')}`;
}

/** "8 Days · Oct 5–12" from the board's start/end dates. */
export function formatRange(startISO: string | null, endISO: string | null): string | null {
  if (!startISO || !endISO) return null;
  const start = new Date(startISO.slice(0, 10));
  const end = new Date(endISO.slice(0, 10));
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
  const days = Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1;
  if (days <= 0) return null;
  const sameMonth = start.getUTCFullYear() === end.getUTCFullYear() && start.getUTCMonth() === end.getUTCMonth();
  const range = sameMonth
    ? `${MONTHS[start.getUTCMonth()]} ${start.getUTCDate()}–${end.getUTCDate()}`
    : `${MONTHS[start.getUTCMonth()]} ${start.getUTCDate()} – ${MONTHS[end.getUTCMonth()]} ${end.getUTCDate()}`;
  return `${days} Days · ${range}`;
}

export function sectionDateValue(startDateISO: string | null, index: number): string | null {
  if (!startDateISO || index < 0) return null;
  const start = new Date(startDateISO.slice(0, 10));
  if (Number.isNaN(start.getTime())) return null;
  return new Date(start.getTime() + index * 86_400_000).toISOString().slice(0, 10);
}

export function sectionDate(startDateISO: string | null, index: number): string | null {
  const value = sectionDateValue(startDateISO, index);
  if (!value) return null;
  const date = new Date(value);
  return `${WEEKDAYS[date.getUTCDay()]}, ${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}`;
}

const EARTH_RADIUS_METERS = 6_371_008.8;

/** Great-circle distance between two coordinates, in meters. */
export function straightLineDistanceMeters(
  from: { latitude: number; longitude: number },
  to: { latitude: number; longitude: number },
): number | null {
  const toRadians = (value: number) => (value * Math.PI) / 180;
  const dLat = toRadians(to.latitude - from.latitude);
  const dLng = toRadians(to.longitude - from.longitude);
  const lat1 = toRadians(from.latitude);
  const lat2 = toRadians(to.latitude);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  const distance = 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(a)));
  return Number.isFinite(distance) ? distance : null;
}

/** Human distance label for straight-line legs, e.g. `850 m` or `2.4 km`. */
export function formatStraightLineDistance(meters: number | null | undefined): string | null {
  if (meters == null || !Number.isFinite(meters)) return null;
  return meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(1)} km`;
}

export function mapsUrl(lat: number, lng: number): string {
  return Platform.select({
    ios: `http://maps.apple.com/?daddr=${lat},${lng}`,
    default: `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`,
  }) as string;
}
