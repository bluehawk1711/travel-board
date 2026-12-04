export const JOURNAL_PHOTO_LIMIT = 3;
export const JOURNAL_MOODS = ['Excellent', 'Good', 'Mixed', 'Difficult'] as const;

export interface JournalMetadata {
  kind: 'JOURNAL';
  mood: (typeof JOURNAL_MOODS)[number] | null;
  weather: string | null;
  tags: string[];
  photos: string[];
  stopId: string | null;
}

export function journalMetadata(values: {
  mood: JournalMetadata['mood'];
  weather: string;
  tags: string;
  photos: string[];
  stopId: string | null;
}): JournalMetadata {
  return {
    kind: 'JOURNAL',
    mood: values.mood,
    weather: values.weather.trim().slice(0, 80) || null,
    tags: [...new Set(values.tags.split(',').map((tag) => tag.trim().slice(0, 30)).filter(Boolean))].slice(0, 8),
    photos: [...new Set(values.photos)].slice(0, JOURNAL_PHOTO_LIMIT),
    stopId: values.stopId,
  };
}
