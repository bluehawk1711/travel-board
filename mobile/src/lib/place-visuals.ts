import type { ComponentProps } from 'react';
import type { MaterialCommunityIcons } from '@expo/vector-icons';

import type { BoardItem } from './board-types';

/** Icon name from MaterialCommunityIcons used for place type artwork. */
export type PlaceIconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

export interface PlaceVisual {
  icon: PlaceIconName;
  color: string;
}

/** Per-day accent colours, assigned by day order when a day has no colour. */
export const DAY_ACCENTS = ['#F97316', '#3B82F6', '#10B981', '#8B5CF6', '#F59E0B', '#EC4899'];

/**
 * Accent for a day: its saved colour, otherwise a palette colour tied to the
 * day's own id so reordering days does not change their colour.
 */
export function dayAccent(color: string | null | undefined, index: number, seed?: string): string {
  const saved = color?.trim();
  if (saved) return saved;
  const raw = seed
    ? [...seed].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) % 9973, 7)
    : index;
  const safeIndex = ((raw % DAY_ACCENTS.length) + DAY_ACCENTS.length) % DAY_ACCENTS.length;
  return DAY_ACCENTS[safeIndex]!;
}

/** Soft tinted fill for a day card built from its accent colour. */
export function dayTint(accent: string): string {
  return /^#[0-9a-f]{6}$/i.test(accent) ? `${accent}24` : accent;
}

/** Slightly stronger line for a day card built from its accent colour. */
export function dayBorder(accent: string): string {
  return /^#[0-9a-f]{6}$/i.test(accent) ? `${accent}66` : accent;
}

type IconInput = Pick<BoardItem, 'type' | 'title'> & { placeCategory?: string | null };

function matches(haystack: string, pattern: RegExp): boolean {
  return pattern.test(haystack);
}

/**
 * Picks an icon that shows what a place is: a coffee cup for a cafe, a temple
 * for a mandir, cutlery for a restaurant, and so on. Falls back to the item
 * type when the category is missing.
 */
export function placeIconFor(item: IconInput): PlaceVisual {
  const category = (item.placeCategory ?? '').toLowerCase();
  const title = (item.title ?? '').toLowerCase();
  const text = `${category} ${title}`;
  const type = item.type ?? 'PLACE';

  if (matches(text, /cafe|café|coffee|bakery|bakehouse|patisserie|\btea\b|\bchai\b/)) {
    return { icon: 'coffee-outline', color: '#B5653A' };
  }
  if (matches(text, /\b(bar|bars|pub|pubs|brewery|breweries|nightclub|nightclubs|club|clubs|cocktail|cocktails|lounge|lounges)\b/)) {
    return { icon: 'glass-cocktail', color: '#8B5CF6' };
  }
  if (matches(text, /\b(restaurant|restaurants|dining|diner|diners|food|bistro|bistros|eatery|eateries|kitchen|cuisine|barbecue|bbq|thali)\b/) || type === 'RESTAURANT') {
    return { icon: 'silverware-fork-knife', color: '#E2673B' };
  }
  if (matches(text, /\b(fast food|street food|snack|snacks|pizza|pizzas|burger|burgers|dessert|desserts|ice cream|sweets)\b/)) {
    return { icon: 'food-outline', color: '#D95C8A' };
  }
  if (matches(text, /temple|mandir|hindu|shrine|gurudwara|sikh/)) {
    return { icon: 'temple-hindu', color: '#D9822B' };
  }
  if (matches(text, /church|cathedral|chapel|christian/)) {
    return { icon: 'church', color: '#D9822B' };
  }
  if (matches(text, /mosque|masjid|islamic|dargah/)) {
    return { icon: 'mosque', color: '#3E9A6A' };
  }
  if (matches(text, /monastery|monasteries|buddhist|buddha|gompa/)) {
    return { icon: 'temple-buddhist', color: '#D9822B' };
  }
  if (matches(text, /museum|museums|gallery|galleries|\bart\b/)) {
    return { icon: 'view-gallery-outline', color: '#4C7FE8' };
  }
  if (matches(text, /fort|forts|palace|palaces|monument|monuments|historic|heritage|castle|castles|ruins|\bgate\b|\bgates\b/)) {
    return { icon: 'castle', color: '#B5653A' };
  }
  if (matches(text, /park|parks|garden|gardens|nature|forest|wildlife|sanctuary|\bzoo\b/)) {
    return { icon: 'tree-outline', color: '#3E9A6A' };
  }
  if (matches(text, /beach|beaches|lake|lakes|river|rivers|waterfall|waterfalls|island|islands|\bsea\b|coast/)) {
    return { icon: 'beach', color: '#2C9BB5' };
  }
  if (matches(text, /trek|treks|trekking|hike|hikes|hiking|mountain|mountains|trail|trails|valley|valleys|\bhill\b|\bhills\b|peak|peaks/)) {
    return { icon: 'hiking', color: '#3E9A6A' };
  }
  if (matches(text, /hotel|hotels|\bstay\b|\bstays\b|resort|resorts|hostel|hostels|homestay|homestays|lodge|lodges|villa|villas/) || type === 'HOTEL') {
    return { icon: 'bed-outline', color: '#4C7FE8' };
  }
  if (matches(text, /shop|shops|shopping|market|markets|mall|malls|bazaar|store|stores|souvenir|souvenirs/)) {
    return { icon: 'shopping-outline', color: '#D95C8A' };
  }
  if (matches(text, /airport|airports|flight|flights|station|stations|train|trains|\bbus\b|\bbuses\b|metro|ferry|ferries|port|ports/)) {
    return { icon: 'train', color: '#5B6B7C' };
  }
  if (matches(text, /viewpoint|view point|viewpoints|sunset|sunrise|photo spot|lookout|lookouts/)) {
    return { icon: 'binoculars', color: '#E2673B' };
  }
  if (type === 'ACTIVITY') {
    return { icon: 'run', color: '#E2673B' };
  }
  return { icon: 'map-marker-outline', color: '#4C7FE8' };
}
