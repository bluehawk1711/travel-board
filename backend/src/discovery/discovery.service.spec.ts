import type { Cache } from 'cache-manager';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { Redis } from '@upstash/redis';
import type { CountersService } from '../counters/counters.service';
import type * as schema from '../db/schema';
import { DiscoveryService, type ExploreResult } from './discovery.service';

describe('DiscoveryService public cache visibility', () => {
  const id = '76cb4ebb-92a3-47cd-9d1b-fc000ad90539';
  const cached: ExploreResult = {
    items: [
      {
        id,
        title: 'Previously public trip',
        coverImageUrl: null,
        destination: null,
        boardType: 'ITINERARY',
        category: null,
        itemCount: 1,
        likeCount: 0,
        saveCount: 0,
        owner: { id, name: 'Traveler', avatarUrl: null },
        createdAt: '2026-12-02T00:00:00.000Z',
        startDate: null,
        endDate: null,
      },
    ],
    hasMore: false,
  };

  function fixture(visible: { id: string }[]) {
    const findMany = jest.fn().mockResolvedValue([]);
    const categoryFindFirst = jest.fn().mockResolvedValue(null);
    const where = jest.fn().mockResolvedValue(visible);
    const db = {
      select: jest
        .fn()
        .mockReturnValue({ from: jest.fn().mockReturnValue({ where }) }),
      query: {
        boards: { findMany },
        boardCategories: { findFirst: categoryFindFirst },
      },
    };
    const redis = { get: jest.fn().mockResolvedValue(4) };
    const cache = { get: jest.fn().mockResolvedValue(cached) };
    const service = new DiscoveryService(
      db as unknown as NodePgDatabase<typeof schema>,
      redis as unknown as Redis,
      cache as unknown as Cache,
      {} as CountersService,
    );
    return { service, findMany, where, categoryFindFirst };
  }

  it('serves cached entries after validating current visibility', async () => {
    const { service, findMany, where } = fixture([{ id }]);
    await expect(service.explore('newest', 20, 0)).resolves.toEqual(cached);
    expect(where).toHaveBeenCalledTimes(1);
    expect(findMany).not.toHaveBeenCalled();
  });

  it('returns an empty feed for an unknown or hidden theme', async () => {
    const { service, findMany, categoryFindFirst } = fixture([]);

    await expect(
      service.explore('newest', 20, 0, undefined, 'unknown-theme'),
    ).resolves.toEqual({ items: [], hasMore: false });
    expect(categoryFindFirst).toHaveBeenCalledTimes(1);
    expect(findMany).not.toHaveBeenCalled();
  });

  it('rebuilds rather than exposing a newly private or deleted board', async () => {
    const { service, findMany } = fixture([]);
    await expect(service.explore('newest', 20, 0)).resolves.toEqual({
      items: [],
      hasMore: false,
    });
    expect(findMany).toHaveBeenCalledTimes(1);
  });
});
