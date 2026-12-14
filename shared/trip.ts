export const TRIP_CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'JPY', 'AED', 'AUD', 'CAD', 'CHF', 'SGD', 'THB'] as const;
export const MAX_TRIP_DAYS = 60;
export const MAX_TRIP_MEMBERS = 12;

export interface TripCoverCredit {
  attribution: string;
  sourceUrl: string;
  licenseUrl: string;
}

/** Add calendar days to a trip-local ISO date without depending on the viewer's time zone. */
export function tripDateAt(start: string | null | undefined, offset: number): string | null {
  if (!start || offset < 0) return null;
  const time = Date.parse(start.slice(0, 10));
  return Number.isFinite(time)
    ? new Date(time + offset * 86_400_000).toISOString().slice(0, 10)
    : null;
}

export function tripDateCount(start?: string | null, end?: string | null) {
  if (!start || !end) return null;
  const first = Date.parse(start.slice(0, 10));
  const last = Date.parse(end.slice(0, 10));
  return Number.isFinite(first) && Number.isFinite(last) && last >= first
    ? Math.round((last - first) / 86_400_000) + 1
    : null;
}

/** Trip clock times are local to the selected calendar date. */
export function validTripClocks(
  startDate?: string | null,
  endDate?: string | null,
  startTime?: string | null,
  endTime?: string | null,
) {
  if ((startTime && !startDate) || (endTime && !endDate)) return false;
  if (!startDate || !endDate || !startTime || !endTime) return true;
  return startDate.slice(0, 10) !== endDate.slice(0, 10) || endTime >= startTime;
}
