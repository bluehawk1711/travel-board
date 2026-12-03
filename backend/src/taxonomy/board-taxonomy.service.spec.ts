import { ConflictException, NotFoundException } from '@nestjs/common';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { Redis } from '@upstash/redis';
import type * as schema from '../db/schema';
import { BoardTaxonomyService } from './board-taxonomy.service';

const CATEGORY_ID = '44444444-4444-4444-8444-444444444444';

function fixture(options: {
  existing?: { id: string; slug: string } | null;
  saved?: Record<string, unknown>;
  deleted?: { id: string } | null;
}) {
  const findFirst = jest.fn().mockResolvedValue(options.existing ?? null);
  const findMany = jest.fn().mockResolvedValue([]);
  const returning = jest
    .fn()
    .mockResolvedValue([options.saved ?? { id: CATEGORY_ID }]);
  const values = jest.fn().mockReturnValue({ returning });
  const whereUpdate = jest.fn().mockReturnValue({ returning });
  const set = jest.fn().mockReturnValue({ where: whereUpdate });
  const deleteWhere = jest.fn().mockReturnValue({ returning });
  const db = {
    query: { boardCategories: { findFirst, findMany } },
    insert: jest.fn().mockReturnValue({ values }),
    update: jest.fn().mockReturnValue({ set }),
    delete: jest.fn().mockReturnValue({ where: deleteWhere }),
  };
  const redis = { incr: jest.fn().mockResolvedValue(1) };
  const service = new BoardTaxonomyService(
    db as unknown as NodePgDatabase<typeof schema>,
    redis as unknown as Redis,
  );
  return { service, db, redis, findFirst, findMany, values, set };
}

describe('BoardTaxonomyService', () => {
  it('rejects a duplicate slug before inserting', async () => {
    const { service, db, redis } = fixture({
      existing: { id: CATEGORY_ID, slug: 'beach' },
    });

    await expect(
      service.create({ name: 'Beach', slug: 'beach' }, 'admin-1'),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(db.insert).not.toHaveBeenCalled();
    expect(redis.incr).not.toHaveBeenCalled();
  });

  it('creates a term with defaults and invalidates the explore feed', async () => {
    const saved = {
      id: CATEGORY_ID,
      name: 'Beach',
      slug: 'beach',
      displayOrder: 0,
      active: true,
    };
    const { service, values, redis } = fixture({ saved });

    await expect(
      service.create({ name: 'Beach', slug: 'beach' }, 'admin-1'),
    ).resolves.toEqual(saved);
    expect(values).toHaveBeenCalledWith({
      name: 'Beach',
      slug: 'beach',
      description: null,
      icon: null,
      color: null,
      displayOrder: 0,
      active: true,
    });
    expect(redis.incr).toHaveBeenCalledWith('v:feed:explore');
  });

  it('rejects updates to unknown terms', async () => {
    const { service, db } = fixture({ existing: null });

    await expect(
      service.update(CATEGORY_ID, { name: 'New name' }, 'admin-1'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(db.update).not.toHaveBeenCalled();
  });

  it('rejects a slug change that collides with another term', async () => {
    const { service, db } = fixture({
      existing: { id: CATEGORY_ID, slug: 'beach' },
    });
    // First lookup is the target term; the second is the conflicting slug.
    const findFirst = db.query.boardCategories.findFirst;
    findFirst
      .mockResolvedValueOnce({ id: CATEGORY_ID, slug: 'beach' })
      .mockResolvedValueOnce({ id: 'other-term' });

    await expect(
      service.update(CATEGORY_ID, { slug: 'mountains' }, 'admin-1'),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(db.update).not.toHaveBeenCalled();
  });

  it('returns deleted:true and bumps the feed for an existing term', async () => {
    const { service, redis } = fixture({ deleted: { id: CATEGORY_ID } });

    await expect(service.remove(CATEGORY_ID, 'admin-1')).resolves.toEqual({
      deleted: true,
    });
    expect(redis.incr).toHaveBeenCalledWith('v:feed:explore');
  });
});
