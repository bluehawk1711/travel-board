import type { ExperienceType } from '@travel-board/shared';

/** Shared option artwork for each board experience type. */
export const EXPERIENCE_IMAGES: Record<ExperienceType, number> = {
  TRIP: require('@/assets/experience/trip.png'),
  HANGOUT: require('@/assets/experience/hangout.png'),
  DATE: require('@/assets/experience/date.png'),
  HIKING: require('@/assets/experience/trekking.png'),
  NIGHT_OUT: require('@/assets/experience/night out.png'),
  CUSTOM: require('@/assets/experience/custon outing.png'),
};
