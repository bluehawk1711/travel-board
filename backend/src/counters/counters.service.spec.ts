import { Test, TestingModule } from '@nestjs/testing';
import { CountersService } from './counters.service';
import { PG_CONNECTION } from '../db/dbProvider';
import { REDIS_CLIENT } from '../common/redis/redis.constants';

/** A Drizzle-ish chain that resolves to the given rows. */
interface SelectChain {
  from: jest.Mock<SelectChain, []>;
  where: jest.Mock<Promise<unknown[]>, []>;
  groupBy: jest.Mock<SelectChain, []>;
  orderBy: jest.Mock<SelectChain, []>;
  limit: jest.Mock<Promise<unknown[]>, []>;
}

function selectChain(rows: unknown[]): SelectChain {
  const chain = {} as SelectChain;
  chain.from = jest.fn(() => chain);
  chain.where = jest.fn(() => Promise.resolve(rows));
  chain.groupBy = jest.fn(() => chain);
  chain.orderBy = jest.fn(() => chain);
  chain.limit = jest.fn(() => Promise.resolve(rows));
  return chain;
}

/** A Redis pipeline double — `exec` resolves with the queued results. */
interface PipelineDouble {
  exists: jest.Mock<PipelineDouble, []>;
  scard: jest.Mock<PipelineDouble, []>;
  sismember: jest.Mock<PipelineDouble, []>;
  del: jest.Mock<PipelineDouble, []>;
  sadd: jest.Mock<PipelineDouble, []>;
  expire: jest.Mock<PipelineDouble, []>;
  set: jest.Mock<PipelineDouble, []>;
  zincrby: jest.Mock<PipelineDouble, []>;
  exec: jest.Mock<Promise<unknown[]>, []>;
}

function pipeline(results: unknown[] = []): PipelineDouble {
  const p = {} as PipelineDouble;
  p.exists = jest.fn(() => p);
  p.scard = jest.fn(() => p);
  p.sismember = jest.fn(() => p);
  p.del = jest.fn(() => p);
  p.sadd = jest.fn(() => p);
  p.expire = jest.fn(() => p);
  p.set = jest.fn(() => p);
  p.zincrby = jest.fn(() => p);
  p.exec = jest.fn(() => Promise.resolve(results));
  return p;
}

describe('CountersService', () => {
  let service: CountersService;

  const mockDb = {
    query: {
      likes: { findFirst: jest.fn() },
      boardSaves: { findFirst: jest.fn() },
    },
    select: jest.fn(),
    insert: jest.fn(),
    delete: jest.fn(),
    transaction: jest.fn(),
  };

  const mockRedis = {
    pipeline: jest.fn(),
    scard: jest.fn(),
    sismember: jest.fn(),
    sadd: jest.fn(),
    srem: jest.fn(),
    zincrby: jest.fn(),
    zrange: jest.fn(),
    smembers: jest.fn(),
    set: jest.fn(),
    expire: jest.fn(),
    del: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CountersService,
        { provide: PG_CONNECTION, useValue: mockDb },
        { provide: REDIS_CLIENT, useValue: mockRedis },
      ],
    }).compile();

    service = module.get(CountersService);
  });

  describe('likeCount', () => {
    it('should return the Redis SCARD count when the set is fresh', async () => {
      mockRedis.pipeline.mockReturnValue(pipeline([1, 5]));

      const count = await service.likeCount('board-1');
      expect(count).toBe(5);
    });

    it('should rebuild an expired set from Postgres', async () => {
      // exists -> 0 (stamp gone), scard -> 0
      const redis = pipeline([0, 0]);
      mockRedis.pipeline.mockReturnValue(redis);
      mockDb.select
        .mockReturnValueOnce(selectChain([{ userId: 'user-1' }]))
        .mockReturnValueOnce(selectChain([{ count: 3 }]));

      const count = await service.likeCount('board-1');
      expect(count).toBe(3);
      // The rebuild writes the set and its freshness stamp.
      expect(redis.sadd).toHaveBeenCalledWith('likes:board:board-1', 'user-1');
      const stampCall = redis.set.mock.calls[0] as unknown[];
      const stampOptions = stampCall[2] as { ex?: number } | undefined;
      expect(stampCall[0]).toBe('counters:stamp:likes:board-1');
      expect(stampCall[1]).toBe('1');
      expect(typeof stampOptions?.ex).toBe('number');
      expect(stampOptions?.ex).toBeGreaterThan(0);
    });

    it('should fallback to Postgres on Redis failure', async () => {
      mockRedis.pipeline.mockImplementation(() => {
        const p = pipeline();
        p.exec.mockRejectedValue(new Error('Redis down'));
        return p;
      });
      mockDb.select.mockReturnValue(selectChain([{ count: 3 }]));

      const count = await service.likeCount('board-1');
      expect(count).toBe(3);
    });
  });

  describe('didUserLike', () => {
    it('should return true if user liked the board', async () => {
      mockRedis.pipeline.mockReturnValue(pipeline([1, 1]));

      const result = await service.didUserLike('board-1', 'user-1');
      expect(result).toBe(true);
    });

    it('should return false if user did not like', async () => {
      mockRedis.pipeline.mockReturnValue(pipeline([1, 0]));

      const result = await service.didUserLike('board-1', 'user-1');
      expect(result).toBe(false);
    });

    it('should answer from Postgres when the set expired', async () => {
      mockRedis.pipeline.mockReturnValue(pipeline([0, 0]));
      mockDb.select.mockReturnValueOnce(selectChain([]));
      mockDb.query.likes.findFirst.mockResolvedValue({
        boardId: 'board-1',
        userId: 'user-1',
      });

      const result = await service.didUserLike('board-1', 'user-1');
      expect(result).toBe(true);
    });

    it('should fallback to Postgres on Redis failure', async () => {
      mockRedis.pipeline.mockImplementation(() => {
        const p = pipeline();
        p.exec.mockRejectedValue(new Error('Redis down'));
        return p;
      });
      mockDb.query.likes.findFirst.mockResolvedValue({
        boardId: 'board-1',
        userId: 'user-1',
      });

      const result = await service.didUserLike('board-1', 'user-1');
      expect(result).toBe(true);
    });
  });

  describe('toggleLike', () => {
    it('should add like when not existing', async () => {
      mockDb.transaction.mockImplementation((fn: (tx: unknown) => unknown) => {
        const tx = {
          query: { likes: { findFirst: jest.fn().mockResolvedValue(null) } },
          insert: jest.fn().mockReturnValue({
            values: jest.fn().mockResolvedValue(undefined),
          }),
        };
        return fn(tx);
      });
      mockRedis.sadd.mockResolvedValue(1);
      mockRedis.zincrby.mockResolvedValue(1);
      mockRedis.pipeline.mockReturnValue(pipeline([1, 1]));

      const result = await service.toggleLike('board-1', 'user-1');
      expect(result.liked).toBe(true);
      expect(result.likeCount).toBe(1);
      // Every write refreshes the TTLs (AGENTS §6).
      const expiredKeys: unknown[] = mockRedis.expire.mock.calls.map(
        (call: unknown[]) => call[0],
      );
      expect(expiredKeys).toContain('likes:board:board-1');
      expect(expiredKeys).toContain('trending:boards');
      const stampCall = mockRedis.set.mock.calls[0] as unknown[];
      const stampOptions = stampCall[2] as { ex?: number } | undefined;
      expect(stampCall[0]).toBe('counters:stamp:likes:board-1');
      expect(typeof stampOptions?.ex).toBe('number');
      expect(stampOptions?.ex).toBeGreaterThan(0);
    });

    it('should remove like when existing', async () => {
      mockDb.transaction.mockImplementation((fn: (tx: unknown) => unknown) => {
        const tx = {
          query: {
            likes: {
              findFirst: jest
                .fn()
                .mockResolvedValue({ boardId: 'board-1', userId: 'user-1' }),
            },
          },
          delete: jest.fn().mockReturnValue({
            where: jest.fn().mockResolvedValue(undefined),
          }),
        };
        return fn(tx);
      });
      mockRedis.srem.mockResolvedValue(1);
      mockRedis.zincrby.mockResolvedValue(0);
      mockRedis.pipeline.mockReturnValue(pipeline([1, 0]));

      const result = await service.toggleLike('board-1', 'user-1');
      expect(result.liked).toBe(false);
    });
  });

  describe('trendingBoardIds', () => {
    it('should return the Redis scoreboard when it has entries', async () => {
      mockRedis.zrange.mockResolvedValue(['board-2', 'board-1']);

      const ids = await service.trendingBoardIds();
      expect(ids).toEqual(['board-2', 'board-1']);
    });

    it('should fallback to Postgres on Redis failure', async () => {
      mockRedis.zrange.mockRejectedValue(new Error('Redis down'));
      mockDb.select.mockReturnValue(
        selectChain([{ boardId: 'board-1' }, { boardId: 'board-2' }]),
      );

      const ids = await service.trendingBoardIds();
      expect(ids).toEqual(['board-1', 'board-2']);
    });

    it('should fallback to Postgres when the scoreboard is empty', async () => {
      mockRedis.zrange.mockResolvedValue([]);
      mockDb.select.mockReturnValue(selectChain([{ boardId: 'board-3' }]));

      const ids = await service.trendingBoardIds();
      expect(ids).toEqual(['board-3']);
    });
  });
});
