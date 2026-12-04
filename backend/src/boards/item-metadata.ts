import { boardItemTypeEnum } from '../db/schema';

type BoardItemType = (typeof boardItemTypeEnum.enumValues)[number];

/**
 * Structured payloads for the typed itinerary blocks (Wanderlog parity,
 * EDITOR_V2_PLAN.md Phase 4.1). Everything is optional except the block kind,
 * so a half-filled reservation still saves.
 */
export interface ReservationMetadata {
  kind: 'RESERVATION';
  /** Flight number, hotel name, train service… */
  provider: string | null;
  confirmation: string | null;
  from: string | null;
  to: string | null;
}

export interface ExpenseMetadata {
  kind: 'EXPENSE';
  amount: number | null;
  /** ISO-4217, uppercase. Defaults to USD. */
  currency: string;
  category: string | null;
}

export interface ChecklistEntry {
  id: string;
  text: string;
  done: boolean;
}

export interface ChecklistMetadata {
  kind: 'CHECKLIST';
  items: ChecklistEntry[];
}

export interface JournalMetadata {
  kind: 'JOURNAL';
  mood: 'Excellent' | 'Good' | 'Mixed' | 'Difficult' | null;
  weather: string | null;
  tags: string[];
  photos: string[];
  stopId: string | null;
}

export interface BoardPlaceMetadata {
  kind: 'PLACE_DETAILS';
  address: string | null;
  tags: string[];
}

export type ItemMetadata =
  | ReservationMetadata
  | ExpenseMetadata
  | ChecklistMetadata
  | JournalMetadata
  | BoardPlaceMetadata;

export const METADATA_TYPES: BoardItemType[] = [
  'RESERVATION',
  'EXPENSE',
  'CHECKLIST',
];

export const MAX_CHECKLIST_ITEMS = 50;
const MAX_TEXT = 200;
const MAX_AMOUNT = 1_000_000_000;
const CURRENCY_RE = /^[A-Z]{3}$/;
const CLOCK_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const STOP_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const JOURNAL_MOODS = ['Excellent', 'Good', 'Mixed', 'Difficult'] as const;

function safePhoto(value: string) {
  if (value.length > 500) return false;
  try {
    const url = new URL(value);
    return (
      ['http:', 'https:'].includes(url.protocol) &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}

/** Trimmed string or null; also caps the length so junk can't bloat a row. */
function str(value: unknown, max = MAX_TEXT): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

function tags(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [
    ...new Set(value.flatMap((tag: unknown) => str(tag, 30) ?? [])),
  ].slice(0, 8);
}

/**
 * Coerce an unknown JSON body into the metadata shape owned by `type`.
 * Unknown fields are dropped and wrong types become null instead of an error:
 * a block is always saveable, and the client only ever reads what it sent.
 */
export function normalizeMetadata(
  type: BoardItemType,
  raw: unknown,
): ItemMetadata | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const input = raw as Record<string, unknown>;

  switch (type) {
    case 'PLACE':
    case 'RESTAURANT':
    case 'HOTEL':
    case 'ACTIVITY':
      return input.kind === 'PLACE_DETAILS'
        ? {
            kind: 'PLACE_DETAILS',
            address: str(input.address, 500),
            tags: tags(input.tags),
          }
        : null;
    case 'NOTE': {
      if (input.kind !== 'JOURNAL') return null;
      const photos = Array.isArray(input.photos) ? input.photos : [];
      const mood =
        JOURNAL_MOODS.find((option) => option === input.mood) ?? null;
      return {
        kind: 'JOURNAL',
        mood,
        weather: str(input.weather, 80),
        tags: tags(input.tags),
        photos: [
          ...new Set(
            photos.filter(
              (photo): photo is string =>
                typeof photo === 'string' && safePhoto(photo),
            ),
          ),
        ].slice(0, 3),
        stopId:
          typeof input.stopId === 'string' && STOP_ID.test(input.stopId)
            ? input.stopId
            : null,
      };
    }
    case 'RESERVATION':
      return {
        kind: 'RESERVATION',
        provider: str(input.provider, 120),
        confirmation: str(input.confirmation, 120),
        from: str(input.from, 120),
        to: str(input.to, 120),
      };
    case 'EXPENSE': {
      const amount =
        typeof input.amount === 'number' && Number.isFinite(input.amount)
          ? Math.min(
              MAX_AMOUNT,
              Math.max(0, Math.round(input.amount * 100) / 100),
            )
          : null;
      const currency =
        typeof input.currency === 'string' &&
        CURRENCY_RE.test(input.currency.toUpperCase())
          ? input.currency.toUpperCase()
          : 'USD';
      return {
        kind: 'EXPENSE',
        amount,
        currency,
        category: str(input.category, 60),
      };
    }
    case 'CHECKLIST': {
      const rawItems = Array.isArray(input.items) ? input.items : [];
      const items: ChecklistEntry[] = [];
      for (const [index, entry] of rawItems.entries()) {
        if (items.length >= MAX_CHECKLIST_ITEMS) break;
        if (!entry || typeof entry !== 'object') continue;
        const row = entry as Record<string, unknown>;
        const text = str(row.text);
        if (!text) continue;
        items.push({
          id: str(row.id, 64) ?? `c${index}`,
          text,
          done: row.done === true,
        });
      }
      return { kind: 'CHECKLIST', items };
    }
    default:
      return null;
  }
}

/** 'HH:MM' or null. Anything else (including "9:5") is discarded. */
export function normalizeStartTime(value: unknown): string | null {
  return typeof value === 'string' && CLOCK_RE.test(value) ? value : null;
}
