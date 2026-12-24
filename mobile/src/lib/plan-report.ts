import {
  comparePosition,
  isDestination,
  orderedTripDays,
  tripDateAt,
  type BoardDrive,
  type ItineraryDocument,
  type ItineraryEntry,
  type TripBudgetDetail,
  type TripCoverCredit,
} from '@travel-board/shared';

import type { BoardDetail, BoardItem } from './board-types';
import { dayAccent, placeIconFor, type PlaceIconName } from './place-visuals';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const EARTH_RADIUS_METERS = 6_371_008.8;
/** Straight-line fallback speed for driving estimates (about 35 km/h). */
const FALLBACK_METERS_PER_MINUTE = 583;

export interface PlanReportStop {
  id: string;
  itemId: string | null;
  title: string;
  kind: string;
  startTime: string | null;
  endTime: string | null;
  durationMinutes: number | null;
  notes: string | null;
  imageUrl: string | null;
  city: string | null;
  category: string | null;
  costMinor: number | null;
  icon: PlaceIconName;
  iconColor: string;
  legDistanceMeters: number | null;
  legDurationMinutes: number | null;
  legEstimated: boolean;
  photoCredit: TripCoverCredit | null;
}

export interface PlanReportDay {
  id: string;
  title: string;
  date: string | null;
  dateLabel: string | null;
  accent: string;
  notes: string | null;
  accommodation: string | null;
  spendingMinor: number | null;
  spendingCurrency: string | null;
  stops: PlanReportStop[];
  distanceMeters: number;
  travelMinutes: number;
  activityMinutes: number;
  startTime: string | null;
  endTime: string | null;
  estimatedDistance: boolean;
}

export interface PlanReportBudgetCategory {
  name: string;
  actualMinor: number;
  plannedMinor: number;
  totalMinor: number;
  limitMinor: number | null;
}

export interface PlanReportBudget {
  currency: string;
  estimateMinor: number;
  actualMinor: number;
  plannedMinor: number;
  limitMinor: number | null;
  remainingMinor: number | null;
  perPersonMinor: number;
  travelerCount: number;
  categories: PlanReportBudgetCategory[];
}

export interface PlanReportUnscheduled {
  title: string;
  category: string | null;
  city: string | null;
  imageUrl: string | null;
  icon: PlaceIconName;
  iconColor: string;
}

export interface TripPlanReport {
  title: string;
  destination: string | null;
  description: string | null;
  coverImageUrl: string | null;
  coverCredit: TripCoverCredit | null;
  startDate: string | null;
  endDate: string | null;
  dateRangeLabel: string | null;
  ownerName: string;
  memberCount: number;
  currency: string;
  travelers: string[];
  days: PlanReportDay[];
  unscheduled: PlanReportUnscheduled[];
  placeCount: number;
  distanceMeters: number;
  travelMinutes: number;
  activityMinutes: number;
  estimatedDistance: boolean;
  budget: PlanReportBudget | null;
}

interface InternalStop extends PlanReportStop {
  boardItem?: BoardItem;
}

function validClock(value: string | null | undefined): value is string {
  return Boolean(value && /^([01]\d|2[0-3]):[0-5]\d$/.test(value));
}

function clockMinutes(value: string): number {
  const [hours, minutes] = value.split(':').map(Number);
  return (hours ?? 0) * 60 + (minutes ?? 0);
}

function clockTime(minutes: number): string | null {
  if (!Number.isFinite(minutes) || minutes < 0 || minutes >= 1440) return null;
  const hours = Math.floor(minutes / 60);
  return String(hours).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0');
}

function secondsToMinutes(seconds: number): number {
  if (!Number.isFinite(seconds) || seconds <= 0) return 0;
  return Math.max(1, Math.round(seconds / 60));
}

function haversineMeters(
  from: { latitude: number; longitude: number },
  to: { latitude: number; longitude: number },
): number | null {
  const toRadians = (value: number) => (value * Math.PI) / 180;
  const dLat = toRadians(to.latitude - from.latitude);
  const dLng = toRadians(to.longitude - from.longitude);
  const lat1 = toRadians(from.latitude);
  const lat2 = toRadians(to.latitude);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  const distance = 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(a)));
  return Number.isFinite(distance) ? distance : null;
}

function itemPoint(item?: BoardItem): { latitude: number; longitude: number } | null {
  if (!item || item.lat == null || item.lng == null) return null;
  if (!Number.isFinite(item.lat) || !Number.isFinite(item.lng)) return null;
  return { latitude: item.lat, longitude: item.lng };
}

function fallbackLeg(from: BoardItem | undefined, to: BoardItem | undefined) {
  const start = itemPoint(from);
  const end = itemPoint(to);
  if (!start || !end) return { distanceMeters: null, durationMinutes: null };
  const distanceMeters = haversineMeters(start, end);
  if (distanceMeters == null) return { distanceMeters: null, durationMinutes: null };
  return {
    distanceMeters,
    durationMinutes: distanceMeters > 0 ? Math.max(1, Math.round(distanceMeters / FALLBACK_METERS_PER_MINUTE)) : 0,
  };
}

function readableKind(kind: string): 'PLACE' | 'RESTAURANT' | 'HOTEL' | 'ACTIVITY' {
  if (kind === 'meal') return 'RESTAURANT';
  if (kind === 'stay') return 'HOTEL';
  if (kind === 'activity' || kind === 'break') return 'ACTIVITY';
  return 'PLACE';
}

function stopIcon(
  kind: string,
  title: string,
  category: string | null,
  item?: BoardItem,
): { icon: PlaceIconName; color: string } {
  return placeIconFor({
    type: item?.type ?? readableKind(kind),
    title,
    placeCategory: category,
  });
}

function entryToStop(entry: ItineraryEntry, item?: BoardItem): InternalStop {
  const title = entry.title;
  const category = item?.placeCategory ?? null;
  const look = stopIcon(entry.kind, title, category, item);
  const startTime = validClock(entry.startTime) ? entry.startTime : validClock(item?.startTime) ? item.startTime : null;
  const durationMinutes =
    entry.durationMinutes ?? item?.visit?.durationMinutes ?? null;
  return {
    id: entry.id,
    itemId: item?.id ?? null,
    title,
    kind: entry.kind,
    startTime,
    endTime: startTime && durationMinutes ? clockTime(clockMinutes(startTime) + durationMinutes) : null,
    durationMinutes,
    notes: entry.notes ?? item?.visit?.notes ?? null,
    imageUrl: entry.imageUrl ?? item?.imageUrl ?? null,
    city: item?.visit?.city ?? null,
    category,
    costMinor: item?.visit?.estimatedCostMinor ?? null,
    icon: look.icon,
    iconColor: look.color,
    legDistanceMeters: null,
    legDurationMinutes: null,
    legEstimated: false,
    photoCredit: entry.photoCredit ?? item?.visit?.photoCredit ?? null,
    boardItem: item,
  };
}

function itemToStop(item: BoardItem): InternalStop {
  const look = stopIcon('visit', item.title, item.placeCategory ?? null, item);
  const startTime = validClock(item.startTime) ? item.startTime : null;
  const durationMinutes = item.visit?.durationMinutes ?? null;
  return {
    id: item.id,
    itemId: item.id,
    title: item.title,
    kind: 'visit',
    startTime,
    endTime: startTime && durationMinutes ? clockTime(clockMinutes(startTime) + durationMinutes) : null,
    durationMinutes,
    notes: item.visit?.notes ?? null,
    imageUrl: item.imageUrl,
    city: item.visit?.city ?? null,
    category: item.placeCategory ?? null,
    costMinor: item.visit?.estimatedCostMinor ?? null,
    icon: look.icon,
    iconColor: look.color,
    legDistanceMeters: null,
    legDurationMinutes: null,
    legEstimated: false,
    photoCredit: item.visit?.photoCredit ?? null,
    boardItem: item,
  };
}

function formatBudget(budget: TripBudgetDetail | null | undefined): PlanReportBudget | null {
  if (!budget) return null;
  const { settings, summary } = budget;
  const categories = new Map<string, PlanReportBudgetCategory>();
  for (const row of summary.categories) {
    categories.set(row.category, {
      name: row.category,
      actualMinor: row.actual,
      plannedMinor: row.planned,
      totalMinor: row.actual + row.planned,
      limitMinor: null,
    });
  }
  for (const row of settings.categoryLimits) {
    const existing = categories.get(row.category);
    if (existing) existing.limitMinor = row.amountMinor;
    else {
      categories.set(row.category, {
        name: row.category,
        actualMinor: 0,
        plannedMinor: 0,
        totalMinor: 0,
        limitMinor: row.amountMinor,
      });
    }
  }
  const categoryRows = [...categories.values()].sort(
    (a, b) => b.totalMinor - a.totalMinor || a.name.localeCompare(b.name),
  );
  return {
    currency: settings.currency,
    estimateMinor: summary.estimate,
    actualMinor: summary.actual,
    plannedMinor: summary.planned,
    limitMinor: settings.limitMinor,
    remainingMinor: summary.uncommitted,
    perPersonMinor: summary.perPerson,
    travelerCount: settings.travelerCount ?? Math.max(1, budget.travelers.length),
    categories: categoryRows,
  };
}

export function formatReportDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const date = new Date(value.slice(0, 10) + 'T00:00:00Z');
  if (Number.isNaN(date.getTime())) return null;
  return `${WEEKDAYS[date.getUTCDay()]}, ${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}`;
}

export function formatReportDateRange(startDate: string | null, endDate: string | null): string | null {
  if (!startDate || !endDate) return null;
  const start = new Date(startDate.slice(0, 10) + 'T00:00:00Z');
  const end = new Date(endDate.slice(0, 10) + 'T00:00:00Z');
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
  const days = Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1;
  if (days <= 0) return null;
  const sameMonth =
    start.getUTCFullYear() === end.getUTCFullYear() && start.getUTCMonth() === end.getUTCMonth();
  const range = sameMonth
    ? `${MONTHS[start.getUTCMonth()]} ${start.getUTCDate()}–${end.getUTCDate()}`
    : `${MONTHS[start.getUTCMonth()]} ${start.getUTCDate()} – ${MONTHS[end.getUTCMonth()]} ${end.getUTCDate()}`;
  return `${days} ${days === 1 ? 'Day' : 'Days'} · ${range}`;
}

/** Combine the board, saved schedule, budget and measured routes into one report. */
export function buildTripPlanReport({
  board,
  itinerary,
  budget,
  routes,
}: {
  board: BoardDetail;
  itinerary?: ItineraryDocument | null;
  budget?: TripBudgetDetail | null;
  routes?: Record<string, BoardDrive | undefined>;
}): TripPlanReport {
  const currency = budget?.settings.currency ?? board.currency ?? 'INR';
  const tripSections = orderedTripDays(board.sections);
  const planDays = new Map((itinerary?.plan?.days ?? []).map((day) => [day.id, day] as const));

  const days: PlanReportDay[] = tripSections.map((section, dayIndex) => {
    const planDay = planDays.get(section.id);
    const boardItems = section.items.filter(isDestination).sort(comparePosition);
    const sectionItems = new Map(boardItems.map((item) => [item.id, item] as const));
    const stops: InternalStop[] = [];
    const seen = new Set<string>();

    for (const entry of planDay?.entries ?? []) {
      // Travel legs are rebuilt from measured routes or straight-line fallbacks
      // so distance and time always match the current stop order. Stops that
      // moved to another day are left to that day from the current board.
      if (entry.kind === 'travel') continue;
      if (entry.itemId && !sectionItems.has(entry.itemId)) continue;
      const item = entry.itemId ? sectionItems.get(entry.itemId) : undefined;
      if (item) seen.add(item.id);
      stops.push(entryToStop(entry, item));
    }
    for (const item of boardItems) {
      if (seen.has(item.id)) continue;
      stops.push(itemToStop(item));
    }

    const route = routes?.[section.id];
    const measured = route?.status === 'ready';
    const mappedStops = stops.filter((stop) => stop.boardItem && itemPoint(stop.boardItem));
    let estimatedDistance = false;
    let distanceMeters = measured ? route.distanceMeters : 0;
    let travelMinutes = measured ? secondsToMinutes(route.durationSeconds) : 0;

    for (let index = 0; index < mappedStops.length - 1; index += 1) {
      const current = mappedStops[index];
      const next = mappedStops[index + 1];
      const fromItem = current.boardItem;
      const toItem = next.boardItem;
      const measuredLeg = measured
        ? route.legs.find((leg) => leg.fromId === fromItem?.id && leg.toId === toItem?.id)
        : undefined;
      if (measuredLeg) {
        current.legDistanceMeters = measuredLeg.distanceMeters;
        current.legDurationMinutes = secondsToMinutes(measuredLeg.durationSeconds);
        current.legEstimated = false;
      } else {
        const fallback = fallbackLeg(fromItem, toItem);
        const hasDistance = fallback.distanceMeters != null && fallback.distanceMeters > 0;
        current.legDistanceMeters = hasDistance ? fallback.distanceMeters : null;
        current.legDurationMinutes = hasDistance ? fallback.durationMinutes : null;
        current.legEstimated = hasDistance;
        if (hasDistance) {
          estimatedDistance = true;
          if (!measured) distanceMeters += fallback.distanceMeters ?? 0;
          if (!measured && fallback.durationMinutes != null) travelMinutes += fallback.durationMinutes;
        }
      }
    }

    const times = stops.flatMap((stop) => {
      if (!stop.startTime) return [];
      const start = clockMinutes(stop.startTime);
      return [{ start, end: start + (stop.durationMinutes ?? 0) }];
    });
    const startMinutes = times.length ? Math.min(...times.map((entry) => entry.start)) : null;
    const endMinutes = times.length ? Math.max(...times.map((entry) => entry.end)) : null;
    const activityMinutes = stops.reduce(
      (sum, stop) => sum + (stop.durationMinutes && stop.durationMinutes > 0 ? stop.durationMinutes : 0),
      0,
    );
    const date = planDay?.date?.slice(0, 10) ?? tripDateAt(board.startDate, dayIndex);
    const stopCosts = stops
      .map((stop) => stop.costMinor)
      .filter((value): value is number => value != null && value > 0);
    const spendingMinor =
      planDay?.spendingMinor ??
      (stopCosts.length ? stopCosts.reduce((sum, value) => sum + value, 0) : null);

    return {
      id: section.id,
      title: section.title,
      date,
      dateLabel: formatReportDate(date),
      accent: dayAccent(section.color, dayIndex, section.id),
      notes: section.notes ?? planDay?.notes ?? null,
      accommodation: section.accommodation ?? planDay?.accommodation ?? null,
      spendingMinor,
      spendingCurrency: spendingMinor != null ? planDay?.spendingCurrency ?? currency : null,
      stops: stops.map((stop) => ({
        id: stop.id,
        itemId: stop.itemId,
        title: stop.title,
        kind: stop.kind,
        startTime: stop.startTime,
        endTime: stop.endTime,
        durationMinutes: stop.durationMinutes,
        notes: stop.notes,
        imageUrl: stop.imageUrl,
        city: stop.city,
        category: stop.category,
        costMinor: stop.costMinor,
        icon: stop.icon,
        iconColor: stop.iconColor,
        legDistanceMeters: stop.legDistanceMeters,
        legDurationMinutes: stop.legDurationMinutes,
        legEstimated: stop.legEstimated,
        photoCredit: stop.photoCredit,
      })),
      distanceMeters,
      travelMinutes,
      activityMinutes,
      startTime: startMinutes != null ? clockTime(startMinutes) : null,
      endTime: endMinutes != null ? clockTime(endMinutes) : null,
      estimatedDistance,
    };
  });

  const unscheduledRows: InternalStop[] = [];
  for (const section of board.sections.filter((entry) => entry.isUnscheduled)) {
    for (const item of section.items.filter(isDestination).sort(comparePosition)) {
      unscheduledRows.push(itemToStop(item));
    }
  }
  const scheduledIds = new Set(days.flatMap((day) => day.stops.map((stop) => stop.itemId).filter(Boolean)));
  const unscheduled = unscheduledRows
    .filter((stop) => !stop.itemId || !scheduledIds.has(stop.itemId))
    .map((stop) => ({
      title: stop.title,
      category: stop.category,
      city: stop.city,
      imageUrl: stop.imageUrl,
      icon: stop.icon,
      iconColor: stop.iconColor,
    }));

  const placeCount = new Set(
    board.sections
      .flatMap((section) => section.items.filter(isDestination))
      .map((item) => item.id),
  ).size;
  const budgetReport = formatBudget(budget);
  const startDate = board.startDate?.slice(0, 10) ?? null;
  const endDate = board.endDate?.slice(0, 10) ?? null;
  const dateRangeLabel =
    formatReportDateRange(startDate, endDate) ??
    (startDate ? formatReportDate(startDate) : null);
  const travelerNames = budgetReport
    ? budget?.travelers.map((traveler) => traveler.name) ?? []
    : [];

  return {
    title: board.title,
    destination: board.destination,
    description: board.description,
    coverImageUrl: board.coverImageUrl,
    coverCredit: board.coverCredit ?? null,
    startDate,
    endDate,
    dateRangeLabel,
    ownerName: board.owner.name,
    memberCount: board.memberCount,
    currency,
    travelers: travelerNames.length ? travelerNames : [board.owner.name],
    days,
    unscheduled,
    placeCount,
    distanceMeters: days.reduce((sum, day) => sum + day.distanceMeters, 0),
    travelMinutes: days.reduce((sum, day) => sum + day.travelMinutes, 0),
    activityMinutes: days.reduce((sum, day) => sum + day.activityMinutes, 0),
    estimatedDistance: days.some((day) => day.estimatedDistance),
    budget: budgetReport,
  };
}
