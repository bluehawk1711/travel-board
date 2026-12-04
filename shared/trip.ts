export const TRIP_CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'JPY', 'AED', 'AUD', 'CAD', 'CHF', 'SGD', 'THB'] as const;
export const MAX_TRIP_DAYS = 60;
export const MAX_TRIP_MEMBERS = 12;

export interface TripCoverCredit {
  attribution: string;
  sourceUrl: string;
  licenseUrl: string;
}

export function tripDateCount(start?: string | null, end?: string | null) {
  if (!start || !end) return null;
  const first = Date.parse(start.slice(0, 10));
  const last = Date.parse(end.slice(0, 10));
  return Number.isFinite(first) && Number.isFinite(last) && last >= first
    ? Math.round((last - first) / 86_400_000) + 1
    : null;
}
