import type { ExperiencePost, OnboardingInterest } from '@travel-board/shared';
import type { CatalogPlace, FeedItem } from '@/lib/types';

export type ShowMe = 'all' | 'experiences' | 'scoutboards';
export type ExploreWhere = 'nearby' | 'my-city' | 'anywhere';
export type ExploreSort = 'for-you' | 'trending' | 'latest';
export type VibeId =
  | 'trips'
  | 'hangouts'
  | 'date-ideas'
  | 'trekking'
  | 'night-out'
  | 'hidden-gems'
  | 'photo-spots'
  | 'food-cafes'
  | 'nature';

export interface ExploreFilters {
  showMe: ShowMe;
  where: ExploreWhere;
  vibe: VibeId | null;
  sort: ExploreSort;
}

export const DEFAULT_EXPLORE_FILTERS: ExploreFilters = {
  showMe: 'all',
  where: 'anywhere',
  vibe: null,
  sort: 'for-you',
};

export const SHOW_ME_OPTIONS: readonly { value: ShowMe; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'experiences', label: 'Experiences' },
  { value: 'scoutboards', label: 'Scoutboards' },
];

export const WHERE_OPTIONS: readonly { value: ExploreWhere; label: string }[] = [
  { value: 'nearby', label: 'Nearby' },
  { value: 'my-city', label: 'My city' },
  { value: 'anywhere', label: 'Anywhere' },
];

export const SORT_OPTIONS: readonly { value: ExploreSort; label: string }[] = [
  { value: 'for-you', label: 'For you' },
  { value: 'trending', label: 'Trending' },
  { value: 'latest', label: 'Latest' },
];

type VibeIcon =
  | 'briefcase-outline'
  | 'cafe-outline'
  | 'heart-outline'
  | 'triangle-outline'
  | 'moon-outline'
  | 'compass-outline'
  | 'camera-outline'
  | 'restaurant-outline'
  | 'leaf-outline';

export interface VibeOption {
  id: VibeId;
  label: string;
  icon: VibeIcon;
  /** Search phrase used for place discovery and card titles. */
  query: string;
  /** Words matched against names, categories, captions and board titles. */
  keywords: readonly string[];
}

export const VIBES: readonly VibeOption[] = [
  {
    id: 'trips',
    label: 'Trips',
    icon: 'briefcase-outline',
    query: 'popular travel attractions and destinations',
    keywords: [
      'trip', 'travel', 'tour', 'attraction', 'sightseeing', 'landmark',
      'monument', 'fort', 'palace', 'museum', 'temple', 'beach', 'island',
      'mountain', 'adventure', 'destination', 'resort', 'heritage', 'escape',
      'getaway', 'vacation', 'holiday', 'itinerary', 'journey', 'explore',
    ],
  },
  {
    id: 'hangouts',
    label: 'Hangouts',
    icon: 'cafe-outline',
    query: 'fun hangout places and cafes',
    keywords: [
      'hangout', 'cafe', 'café', 'coffee', 'bar', 'pub', 'brewery', 'karaoke',
      'bowling', 'arcade', 'mall', 'market', 'park', 'beach', 'club',
      'cinema', 'theatre', 'theater', 'game', 'sports', 'picnic',
      'recreation', 'weekend', 'crew', 'friends', 'together', 'party',
    ],
  },
  {
    id: 'date-ideas',
    label: 'Date Ideas',
    icon: 'heart-outline',
    query: 'romantic date spots and dinner places',
    keywords: [
      'date', 'romantic', 'couple', 'dinner', 'restaurant', 'cafe', 'café',
      'rooftop', 'sunset', 'park', 'beach', 'garden', 'bakery', 'dessert',
      'bar', 'lounge', 'viewpoint', 'walk', 'just us',
    ],
  },
  {
    id: 'trekking',
    label: 'Trekking',
    icon: 'triangle-outline',
    query: 'trekking trails and hiking spots',
    keywords: [
      'trek', 'trekking', 'hike', 'hiking', 'trail', 'mountain', 'hill',
      'peak', 'nature', 'forest', 'waterfall', 'camp', 'camping', 'adventure',
      'valley', 'national park', 'sanctuary',
    ],
  },
  {
    id: 'night-out',
    label: 'Night Out',
    icon: 'moon-outline',
    query: 'nightlife bars clubs and night markets',
    keywords: [
      'night', 'club', 'bar', 'pub', 'lounge', 'party', 'nightlife',
      'night market', 'live music', 'concert', 'rooftop', 'cocktail',
      'brewery', 'cinema', 'theatre', 'theater', 'midnight',
    ],
  },
  {
    id: 'hidden-gems',
    label: 'Hidden Gems',
    icon: 'compass-outline',
    query: 'hidden gems and offbeat local places',
    keywords: [
      'hidden', 'gem', 'gems', 'offbeat', 'local', 'secret', 'lesser',
      'quiet', 'village', 'alley', 'street', 'market', 'cafe', 'café',
      'bookstore', 'viewpoint', 'lake', 'pond', 'temple', 'trail',
    ],
  },
  {
    id: 'photo-spots',
    label: 'Photo Spots',
    icon: 'camera-outline',
    query: 'scenic photo spots and viewpoints',
    keywords: [
      'photo', 'photos', 'photography', 'camera', 'scenic', 'view',
      'viewpoint', 'sunset', 'sunrise', 'lake', 'beach', 'hill', 'fort',
      'palace', 'bridge', 'waterfall', 'garden', 'park', 'skyline',
      'rooftop', 'point', 'attraction',
    ],
  },
  {
    id: 'food-cafes',
    label: 'Food & Cafés',
    icon: 'restaurant-outline',
    query: 'restaurants cafes and local food',
    keywords: [
      'food', 'restaurant', 'cafe', 'café', 'coffee', 'bakery', 'bistro',
      'diner', 'eatery', 'street food', 'market', 'bar', 'tea', 'juice',
      'dessert', 'pizza', 'burger', 'snack', 'cuisine', 'kitchen', 'grill',
      'barbecue',
    ],
  },
  {
    id: 'nature',
    label: 'Nature',
    icon: 'leaf-outline',
    query: 'nature parks lakes and outdoors',
    keywords: [
      'nature', 'park', 'garden', 'lake', 'river', 'waterfall', 'forest',
      'beach', 'mountain', 'hill', 'trail', 'island', 'wildlife',
      'sanctuary', 'zoo', 'botanical', 'viewpoint', 'valley', 'cave',
      'spring', 'outdoor',
    ],
  },
];

export function vibeById(id: VibeId | null): VibeOption | null {
  return id ? VIBES.find((vibe) => vibe.id === id) ?? null : null;
}

export const INTEREST_KEYWORDS: Record<OnboardingInterest, readonly string[]> = {
  CAFE_HIDDEN_GEMS: ['cafe', 'café', 'coffee', 'food', 'restaurant', 'bakery', 'hidden', 'gem'],
  OUTDOOR_TRAILS: ['trail', 'trek', 'park', 'nature', 'hike', 'lake', 'mountain'],
  SCENIC_VIEWPOINTS: ['view', 'point', 'hill', 'sunset', 'lake', 'fort', 'scenic'],
  ART_DESIGN: ['art', 'museum', 'gallery', 'craft', 'design', 'palace'],
  ICONIC_LANDMARKS: ['fort', 'palace', 'monument', 'temple', 'landmark', 'tower', 'gate'],
  LOCAL_STREET_FOOD: ['food', 'market', 'street', 'restaurant', 'cafe', 'snack'],
};

function includesAny(text: string, words: readonly string[]): boolean {
  const haystack = text.toLowerCase();
  return words.some((word) => haystack.includes(word));
}

export function placeText(place: CatalogPlace): string {
  return [
    place.name,
    place.category?.name,
    place.primaryTypeDisplayName,
    place.shortDescription,
    place.city?.name,
    place.region?.name,
  ]
    .filter(Boolean)
    .join(' ');
}

export function experienceText(post: ExperiencePost): string {
  return [
    post.caption,
    ...(post.highlights ?? []),
    post.place?.name,
    post.place?.locality,
    post.place?.category,
  ]
    .filter(Boolean)
    .join(' ');
}

export function boardText(board: FeedItem): string {
  return [board.title, board.destination, board.category?.name].filter(Boolean).join(' ');
}

export function placeMatchesVibe(place: CatalogPlace, vibe: VibeOption): boolean {
  return includesAny(placeText(place), vibe.keywords);
}

export function experienceMatchesVibe(post: ExperiencePost, vibe: VibeOption): boolean {
  return includesAny(experienceText(post), vibe.keywords);
}

export function boardMatchesVibe(board: FeedItem, vibe: VibeOption): boolean {
  return includesAny(boardText(board), vibe.keywords);
}

export function interestScore(text: string, interests: readonly OnboardingInterest[]): number {
  if (interests.length === 0) return 0;
  const haystack = text.toLowerCase();
  return interests.reduce(
    (score, interest) =>
      score +
      (INTEREST_KEYWORDS[interest] ?? []).filter((word) => haystack.includes(word)).length,
    0,
  );
}

/** First city token from a home base such as "Jaipur, India" -> "Jaipur". */
export function cityFromHomeBase(homeBase: string | null | undefined): string {
  return (homeBase ?? '').split(',')[0]?.trim() ?? '';
}

export function matchesCity(text: string, city: string): boolean {
  if (!city.trim()) return false;
  return text.toLowerCase().includes(city.trim().toLowerCase());
}
