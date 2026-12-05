import type { TripCoverCredit } from './trip';
import type { VisitDetails } from './travel-workspace';

export const TRAVEL_MODES = ['driving', 'walking', 'cycling', 'transit'] as const;
export type TravelMode = (typeof TRAVEL_MODES)[number];
export type TravelPace = 'relaxed' | 'balanced' | 'packed';

export interface ItinerarySettings {
  pace: TravelPace;
  startTime: string;
  endTime: string;
  travelMode: TravelMode;
  respectOrder: boolean;
  includeBreaks: boolean;
  includeTravel: boolean;
  includeExpenses: boolean;
  includeAccommodation?: boolean;
  scheduleUnassigned: boolean;
}

export const DEFAULT_ITINERARY_SETTINGS: ItinerarySettings = {
  pace: 'balanced',
  startTime: '09:00',
  endTime: '18:00',
  travelMode: 'driving',
  respectOrder: true,
  includeBreaks: true,
  includeTravel: true,
  includeExpenses: false,
  includeAccommodation: true,
  scheduleUnassigned: false,
};

export const ITINERARY_ENTRY_TYPES = ['visit', 'activity', 'meal', 'break', 'stay', 'travel'] as const;
export type ItineraryEntryType = (typeof ITINERARY_ENTRY_TYPES)[number];

export interface ItineraryEntry {
  id: string;
  itemId: string | null;
  title: string;
  kind: ItineraryEntryType;
  startTime: string | null;
  durationMinutes: number | null;
  notes?: string | null;
  imageUrl?: string | null;
  photoCredit?: TripCoverCredit | null;
  locked?: boolean;
  manual?: boolean;
}

export interface ItineraryWarning {
  dayId: string;
  itemId: string | null;
  title: string;
  code: 'overbooked' | 'time-conflict' | 'travel-unconfirmed' | 'outside-hours';
}

export const ITINERARY_WARNINGS: Record<ItineraryWarning['code'], string> = {
  overbooked: 'Outside the daily schedule',
  'time-conflict': 'Conflicts with another activity',
  'travel-unconfirmed': 'Travel time unconfirmed',
  'outside-hours': 'Outside known opening hours',
};

export interface ItineraryDay {
  id: string;
  title: string;
  date: string | null;
  notes: string | null;
  accommodation: string | null;
  spendingMinor: number | null;
  spendingCurrency?: string | null;
  entries: ItineraryEntry[];
}

export interface ItineraryPlan {
  days: ItineraryDay[];
  unscheduled: { id: string; title: string }[];
  warnings: ItineraryWarning[];
}

export interface ItineraryDocument {
  plan: ItineraryPlan | null;
  settings: ItinerarySettings;
  revision: number;
  sourceRevision: string;
  outdated: boolean;
}

export interface ItineraryGeneration {
  settings: ItinerarySettings;
  revision: number;
  sourceRevision: string;
  dayId?: string;
  replaceManual?: boolean;
}

export interface ItineraryEntryEdit {
  id?: string;
  dayId: string;
  title: string;
  kind: ItineraryEntryType;
  startTime: string | null;
  durationMinutes: number | null;
  notes?: string | null;
}

export interface ItineraryPresentation {
  title: string;
  destination: string | null;
  description: string | null;
  coverImageUrl: string | null;
  coverCredit: TripCoverCredit | null;
  startDate: string | null;
  endDate: string | null;
  travelers: { name: string; avatarUrl: string | null }[];
  days: Omit<ItineraryDay, 'id' | 'entries'>[];
  entries: { day: number; entry: Omit<ItineraryEntry, 'itemId' | 'id' | 'locked' | 'manual'> }[];
  budget: { currency: string; estimate: number; actual: number } | null;
  places: { name: string; latitude: number; longitude: number; sequence: number }[];
}

export interface ItineraryShareOptions {
  notes: boolean;
  travelers: boolean;
  budget: boolean;
  map: boolean;
}

export function itinerarySummary(presentation: ItineraryPresentation): string {
  const { title, destination, startDate, endDate, days, entries } = presentation;
  return [
    title,
    [destination, [startDate, endDate].filter(Boolean).join(' – ')].filter(Boolean).join(' · '),
    ...days.flatMap((day, index) => [
      '',
      day.title + (day.date ? ' · ' + day.date : ''),
      ...entries.filter((entry) => entry.day === index).map(({ entry }) =>
        '- ' + [entry.startTime, entry.title, entry.durationMinutes ? entry.durationMinutes + ' min' : null].filter(Boolean).join(' · '),
      ),
    ]),
  ].join('\n').trim();
}

export interface ScheduleStop {
  id: string;
  title: string;
  startTime: string | null;
  imageUrl: string | null;
  visit: VisitDetails | null;
}

export interface ScheduleDay extends Omit<ItineraryDay, 'entries'> {
  stops: ScheduleStop[];
  activities: ItineraryEntry[];
}

const DEFAULT_DURATION: Record<TravelPace, number> = { relaxed: 90, balanced: 60, packed: 45 };
const WEEK = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

export function clockMinutes(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

export function clockTime(minutes: number): string {
  const hour = Math.floor(minutes / 60);
  return String(hour).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0');
}

/** Use only unambiguous weekly ranges. Unrecognized schedules cannot block a visit. */
function openingWindow(value: string | null | undefined, date: string | null) {
  if (!value || !date) return null;
  const match = /^(?:(Su|Mo|Tu|We|Th|Fr|Sa)(?:-(Su|Mo|Tu|We|Th|Fr|Sa))?\s+)?((?:[01]\d|2[0-3]):[0-5]\d)-((?:[01]\d|2[0-3]):[0-5]\d|24:00)$/.exec(value.trim());
  if (!match) return null;
  const start = clockMinutes(match[3]);
  const end = clockMinutes(match[4]);
  if (end <= start) return null;
  if (!match[1]) return { start, end };
  const weekday = new Date(date).getUTCDay();
  const first = WEEK.indexOf(match[1]);
  const last = WEEK.indexOf(match[2] ?? match[1]);
  const open = (weekday - first + 7) % 7 <= (last - first + 7) % 7;
  return open ? { start, end } : { start: 0, end: 0 };
}

export function scheduleConflicts(day: ItineraryDay, settings: ItinerarySettings): ItineraryWarning[] {
  const warnings: ItineraryWarning[] = [];
  let previousEnd = clockMinutes(settings.startTime);
  for (const entry of day.entries) {
    if (!entry.startTime || entry.durationMinutes === null) continue;
    const start = clockMinutes(entry.startTime);
    const end = start + entry.durationMinutes;
    const context = { dayId: day.id, itemId: entry.itemId, title: entry.title };
    if (start < clockMinutes(settings.startTime) || end > clockMinutes(settings.endTime)) {
      warnings.push({ ...context, code: 'overbooked' });
    }
    if (start < previousEnd && start >= clockMinutes(settings.startTime)) warnings.push({ ...context, code: 'time-conflict' });
    previousEnd = Math.max(previousEnd, end);
  }
  return warnings;
}

export function sortItinerary(entries: ItineraryEntry[]): ItineraryEntry[] {
  return [...entries].sort((a, b) => (a.startTime ?? '99:99').localeCompare(b.startTime ?? '99:99'));
}

export function generateTripItinerary(
  inputDays: ScheduleDay[],
  unassigned: ScheduleStop[],
  settings: ItinerarySettings,
  travelMinutes: Record<string, number> = {},
  prior?: ItineraryPlan | null,
): ItineraryPlan {
  const manualVisits = new Map<string, ItineraryEntry>();
  for (const day of prior?.days ?? []) {
    for (const entry of day.entries) if (entry.manual && entry.itemId) manualVisits.set(entry.itemId, entry);
  }
  const schedule = (day: ScheduleDay) => {
    const { stops, activities, ...source } = day;
    const fixed = [
      ...activities,
      ...(prior?.days.find((saved) => saved.id === day.id)?.entries ?? [])
        .filter((entry) => entry.manual && !entry.itemId),
    ];
    const entries = [...new Map(fixed.map((entry) => [entry.id, entry])).values()];
    const warnings: ItineraryWarning[] = [];
    const start = clockMinutes(settings.startTime);
    const end = clockMinutes(settings.endTime);
    let cursor = start;
    let previous: ScheduleStop | undefined;
    let meal = false;
    let rest = false;
    const ordered = settings.respectOrder ? stops : [...stops].sort((a, b) => {
      const available = (stop: ScheduleStop) =>
        manualVisits.get(stop.id)?.startTime ? clockMinutes(manualVisits.get(stop.id)!.startTime!)
          : stop.startTime ? clockMinutes(stop.startTime)
            : openingWindow(stop.visit?.openingHours, day.date)?.start ?? start;
      return available(a) - available(b);
    });
    const fixedTimes = entries.flatMap((entry) => entry.startTime && entry.durationMinutes
      ? [{ start: clockMinutes(entry.startTime), end: clockMinutes(entry.startTime) + entry.durationMinutes }] : [])
      .sort((a, b) => a.start - b.start);
    function nextSlot(from: number, duration: number) {
      for (const block of fixedTimes) {
        if (from < block.end && from + duration > block.start) from = block.end;
      }
      return from;
    }
    function addBreak(kind: 'meal' | 'break', title: string, duration: number) {
      const at = nextSlot(cursor, duration);
      entries.push({ id: day.id + ':' + kind, itemId: null, title, kind, startTime: clockTime(at), durationMinutes: duration });
      cursor = at + duration;
    }
    for (const stop of ordered) {
      const context = { dayId: day.id, itemId: stop.id, title: stop.title };
      if (previous && settings.includeTravel) {
        const travel = travelMinutes[previous.id + ':' + stop.id];
        if (travel === undefined) warnings.push({ ...context, code: 'travel-unconfirmed' });
        else if (travel > 0) {
          const at = nextSlot(cursor, travel);
          entries.push({
            id: previous.id + ':' + stop.id, itemId: null, title: 'Travel to ' + stop.title, kind: 'travel',
            startTime: at < 1440 ? clockTime(at) : null, durationMinutes: travel,
          });
          cursor = at + travel;
        }
      }
      const manual = manualVisits.get(stop.id);
      const declared = manual?.startTime ?? stop.startTime;
      const locked = Boolean(manual?.locked || manual?.startTime || stop.visit?.arrivalLocked);
      const duration = manual?.durationMinutes ?? stop.visit?.durationMinutes ?? DEFAULT_DURATION[settings.pace];
      const latestBreakEnd = locked && declared ? clockMinutes(declared) : end;
      if (settings.includeBreaks && previous && !meal && cursor >= 12 * 60 && nextSlot(cursor, 45 + duration) + 45 + duration <= latestBreakEnd) {
        addBreak('meal', 'Lunch break', 45);
        meal = true;
      }
      if (settings.includeBreaks && previous && settings.pace !== 'packed' && !rest && cursor >= start + 360
        && nextSlot(cursor, 15 + duration) + 15 + duration <= latestBreakEnd) {
        addBreak('break', 'Rest break', 15);
        rest = true;
      }
      const window = openingWindow(stop.visit?.openingHours, day.date);
      const proposed = nextSlot(Math.max(cursor, window?.start ?? 0, declared ? clockMinutes(declared) : 0), duration);
      const at = locked && declared ? clockMinutes(declared) : proposed;
      if (locked && at < cursor) warnings.push({ ...context, code: 'time-conflict' });
      if (window && (at < window.start || at + duration > window.end)) warnings.push({ ...context, code: 'outside-hours' });
      if (at >= 1440) warnings.push({ ...context, code: 'overbooked' });
      entries.push({
        id: stop.id, itemId: stop.id, title: manual?.title ?? stop.title, kind: 'visit',
        startTime: at < 1440 ? clockTime(at) : null, durationMinutes: duration,
        imageUrl: stop.imageUrl, photoCredit: stop.visit?.photoCredit, notes: manual?.notes ?? stop.visit?.notes,
        locked, manual: manual?.manual,
      });
      cursor = Math.max(cursor, at + duration);
      previous = stop;
    }
    const generated = { ...source, entries: sortItinerary(entries) };
    warnings.push(...scheduleConflicts(generated, settings));
    return {
      day: generated,
      warnings: [...new Map(warnings.map((warning) => [
        String(warning.itemId) + ':' + warning.title + ':' + warning.code, warning,
      ])).values()],
    };
  };

  const pending: ItineraryPlan['unscheduled'] = [];
  const days = inputDays.map((day) => ({ ...day, stops: [...day.stops] }));
  for (const stop of unassigned) {
    const available = settings.scheduleUnassigned && days.find((day) => {
      const candidate = schedule({ ...day, stops: [...day.stops, stop] });
      return !candidate.warnings.some((warning) => warning.code !== 'travel-unconfirmed');
    });
    if (available) available.stops.push(stop);
    else pending.push({ id: stop.id, title: stop.title });
  }
  const scheduled = days.map(schedule);
  return { days: scheduled.map(({ day }) => day), unscheduled: pending, warnings: scheduled.flatMap(({ warnings }) => warnings) };
}
