import { cacheLife, cacheTag } from 'next/cache';
import { fetchBoard, fetchExploreFeed } from './api';
import type { ExploreResult, FeedSort } from './types';

/**
 * Public server surfaces cached with Cache Components (`use cache`).
 *
 * Only anonymous, public data goes in here — a cached response is shared by
 * every visitor, so anything user-specific (the viewer's board role, private
 * boards) must never be cached (AGENTS §4).
 *
 * The API caches these reads as well (60s feed / 60s board), so the lifetimes
 * here only save a round trip to the API.
 */

/** The public explore feed — 30s stale window, revalidated every minute. */
export async function getCachedExploreFeed(
  sort: FeedSort,
  limit: number,
  offset: number,
): Promise<ExploreResult> {
  'use cache';
  cacheLife({ stale: 30, revalidate: 60, expire: 300 });
  cacheTag('explore-feed');
  return fetchExploreFeed(sort, limit, offset);
}

export interface PublicBoardMetadata {
  title: string;
  description: string | null;
  coverImageUrl: string | null;
}

/**
 * Public metadata of a board (title, description, cover).
 *
 * Only the fields every visitor may see are cached — the board payload itself
 * carries the viewer's role, so it stays a request-time read.
 */
export async function getCachedBoardMetadata(
  id: string,
): Promise<PublicBoardMetadata | null> {
  'use cache';
  cacheLife({ stale: 300, revalidate: 3600, expire: 86400 });
  cacheTag(`board:${id}`, 'public-boards');
  try {
    const board = await fetchBoard(id);
    return {
      title: board.title,
      description: board.description,
      coverImageUrl: board.coverImageUrl,
    };
  } catch {
    // Private or missing boards have no public metadata.
    return null;
  }
}
