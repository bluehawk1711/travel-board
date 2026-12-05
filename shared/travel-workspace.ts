import type { TripCoverCredit } from './trip';

export const DESTINATION_TYPES = ['PLACE', 'RESTAURANT', 'HOTEL', 'ACTIVITY'] as const;
export const TRAVEL_WORKSPACE_COLORS = {
  forest: '#1A3A2C',
  lime: '#B7F633',
  onForest: '#FFFFFF',
  onLime: '#131F00',
  route: '#6D8976',
  crossDay: '#A47743',
} as const;

export interface VisitDetails {
  city?: string | null;
  country?: string | null;
  openingHours?: string | null;
  durationMinutes?: number | null;
  estimatedCostMinor?: number | null;
  notes?: string | null;
  status?: 'planned' | 'visited';
  arrivalLocked?: boolean;
  photoCredit?: TripCoverCredit | null;
}

export function isDestination(item: { type: string }): boolean {
  return DESTINATION_TYPES.some((type) => type === item.type);
}

type OrderedRow = { id: string; position: number };
type OrderedItem = OrderedRow & { type: string };
type OrderedSection<T> = OrderedRow & { isUnscheduled?: boolean; items: T[] };

export function comparePosition(a: OrderedRow, b: OrderedRow): number {
  return a.position - b.position || a.id.localeCompare(b.id);
}

export function orderedTripDays<T extends OrderedRow & { isUnscheduled?: boolean }>(sections: T[]): T[] {
  return sections.filter((section) => !section.isUnscheduled).sort(comparePosition);
}

/** Only scheduled destinations get a sequence number. Canvas geometry is independent. */
export function visitingOrder<T extends OrderedItem>(sections: OrderedSection<T>[]) {
  let number = 0;
  return orderedTripDays(sections).flatMap((section, dayIndex) =>
    section.items.filter(isDestination).sort(comparePosition).map((item) => ({
      item, sectionId: section.id, dayIndex, number: ++number,
    })),
  );
}

export function tripProgress<T extends OrderedItem>(sections: OrderedSection<T>[]) {
  const places = sections.reduce((count, section) => count + section.items.filter(isDestination).length, 0);
  const scheduled = visitingOrder(sections).length;
  return { places, scheduled, percent: places ? Math.round(scheduled * 100 / places) : 0 };
}

export function tripStatus(start: string | null | undefined, end: string | null | undefined, now = new Date()) {
  const today = now.toISOString().slice(0, 10);
  if (end && end < today) return 'Completed';
  if (start && start > today) return 'Upcoming';
  if (start && end) return 'In progress';
  return 'Planning';
}

export function nearbyPlaceGroup(categorySlug: string) {
  if (/food|cafe|restaurant|dining|bakery|coffee/i.test(categorySlug)) return 'Food and cafés';
  if (/nature|beach|adventure|park|garden|waterfall|mountain/i.test(categorySlug)) return 'Nature and adventure';
  if (/hotel|stay|lodging|resort/i.test(categorySlug)) return 'Places to stay';
  return 'Attractions';
}

export function visitConnections<T extends OrderedItem>(sections: OrderedSection<T>[]) {
  const sequence = visitingOrder(sections);
  return sequence.slice(1).map((to, index) => {
    const from = sequence[index];
    return {
      id: from.item.id + ':' + to.item.id,
      source: from.item.id,
      target: to.item.id,
      crossDay: from.sectionId !== to.sectionId,
    };
  });
}

export const TRAVEL_CARD = { width: 220, height: 172 } as const;

export function defaultTravelPosition(index: number) {
  return { x: (index % 3) * (TRAVEL_CARD.width + 74), y: Math.floor(index / 3) * (TRAVEL_CARD.height + 52) };
}
export const TRAVEL_LAYOUTS = ['horizontal', 'vertical', 'day-grouped', 'compact'] as const;
export type TravelLayout = (typeof TRAVEL_LAYOUTS)[number];

export function arrangeTravelBoard<T extends OrderedItem>(
  sections: OrderedSection<T>[],
  layout: TravelLayout,
) {
  const groups = [
    ...orderedTripDays(sections),
    ...sections.filter((section) => section.isUnscheduled),
  ].map((section) => section.items.filter(isDestination).sort(comparePosition))
    .filter((items) => items.length > 0);
  const width = TRAVEL_CARD.width + 74;
  const height = TRAVEL_CARD.height + 52;
  const columns = layout === 'compact' ? 3 : 8;
  let row = 0;
  const grouped = groups.flatMap((items) => {
    const assigned = items.map(({ id }, index) => ({
      id, x: (index % columns) * width, y: (row + Math.floor(index / columns)) * height,
    }));
    row += Math.ceil(items.length / columns);
    return assigned;
  });
  if (layout === 'day-grouped') return grouped;
  return grouped.map(({ id }, index) => ({
    id,
    x: layout === 'horizontal' ? (index % 140) * width
      : layout === 'vertical' ? Math.floor(index / 140) * width : (index % columns) * width,
    y: layout === 'vertical' ? (index % 140) * height
      : layout === 'horizontal' ? Math.floor(index / 140) * height : Math.floor(index / columns) * height,
  }));
}

export interface VisitPlacement {
  sectionId: string | null;
  beforeId?: string;
  expectedSectionId?: string;
  expectedPosition?: number;
}

/** Apply the same relative move in the client preview and the server transaction. */
export function insertVisit<T extends OrderedRow>(items: T[], moving: T, beforeId?: string, position?: number): T[] | null {
  const ordered = items.filter((item) => item.id !== moving.id).sort(comparePosition);
  const index = beforeId === undefined
    ? Math.min(position ?? ordered.length, ordered.length)
    : ordered.findIndex((item) => item.id === beforeId);
  if (index < 0) return null;
  ordered.splice(index, 0, moving);
  return ordered.map((item, position) => ({ ...item, position }));
}
