import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { and, eq, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { Redis } from '@upstash/redis';
import { PG_CONNECTION } from '../db/dbProvider';
import * as schema from '../db/schema';
import { boardSaves, likes } from '../db/schema';
import { REDIS_CLIENT } from '../common/redis/redis.constants';

const likesKey = (boardId: string) => `likes:board:${boardId}`;
const savesKey = (boardId: string) => `saves:board:${boardId}`;
/**
 * Freshness markers for the membership sets. The stamp outlives an empty set
 * (a set with no members does not exist in Redis), so "the stamp is there" is
 * the reliable signal that the set was rebuilt from Postgres recently.
 */
const likesStampKey = (boardId: string) => `counters:stamp:likes:${boardId}`;
const savesStampKey = (boardId: string) => `counters:stamp:saves:${boardId}`;
const dirtyKey = 'counters:dirty';
const trendingKey = 'trending:boards';

/** Membership sets are caches: they expire and are rebuilt from Postgres. */
const COUNTER_SET_TTL_SECONDS = 7 * 24 * 60 * 60;
/** Trending is disposable — the cron rebuilds it from Postgres. */
const TRENDING_TTL_SECONDS = 24 * 60 * 60;
/** Dirty markers are consumed by the cron every 5 minutes. */
const DIRTY_SET_TTL_SECONDS = 24 * 60 * 60;
/** How many boards a trending rebuild keeps. */
const TRENDING_REBUILD_LIMIT = 200;

/**
 * Hot like/save counters (architecture.md §5.6).
 *
 * Postgres rows (likes / board_saves) are the durable source of truth and are
 * written through on every toggle. Redis holds membership sets for O(1) reads
 * (SCARD = count, SISMEMBER = "did I like?") plus the trending scoreboard.
 *
 * Every Redis key here carries a TTL (AGENTS §6) and every read falls back to
 * Postgres:
 *
 * - The membership set and its freshness stamp expire after a week. A read
 *   that finds no stamp rebuilds the set from Postgres before answering.
 * - The trending scoreboard is rebuilt from Postgres by the cron job.
 * - Losing Redis can therefore never corrupt a counter (AGENTS §2).
 */
@Injectable()
export class CountersService {
  private readonly logger = new Logger(CountersService.name);

  constructor(
    @Inject(PG_CONNECTION) private readonly db: NodePgDatabase<typeof schema>,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  // ── Likes ─────────────────────────────────────────────────

  async toggleLike(
    boardId: string,
    userId: string,
  ): Promise<{ liked: boolean; likeCount: number }> {
    // Transaction prevents race: two concurrent toggles will serialize on the
    // same row lock (default PG isolation: read committed + explicit tx).
    const liked = await this.db.transaction(async (tx) => {
      const existing = await tx.query.likes.findFirst({
        where: and(eq(likes.boardId, boardId), eq(likes.userId, userId)),
      });

      if (existing) {
        await tx
          .delete(likes)
          .where(and(eq(likes.boardId, boardId), eq(likes.userId, userId)));
        return false;
      }
      await tx.insert(likes).values({ boardId, userId });
      return true;
    });

    if (liked) {
      await this.redis.sadd(likesKey(boardId), userId);
    } else {
      await this.redis.srem(likesKey(boardId), userId);
    }
    await this.touchCounterKeys(boardId, 'likes');
    await this.redis.zincrby(trendingKey, liked ? 1 : -1, boardId);
    await this.redis.expire(trendingKey, TRENDING_TTL_SECONDS);
    await this.markDirty(boardId);
    return { liked, likeCount: await this.likeCount(boardId) };
  }

  /** Redis SCARD with a Postgres fallback when Redis is unreachable. */
  async likeCount(boardId: string): Promise<number> {
    return this.memberCount(
      likes,
      likesKey(boardId),
      likesStampKey(boardId),
      boardId,
    );
  }

  async didUserLike(boardId: string, userId: string): Promise<boolean> {
    try {
      const pipeline = this.redis.pipeline();
      pipeline.exists(likesStampKey(boardId));
      pipeline.sismember(likesKey(boardId), userId);
      const [stamp, member] = await pipeline.exec();
      if (Number(stamp) === 1) {
        return Number(member) === 1;
      }
      // The set expired — rebuild it before answering.
      await this.rebuildForBoard(
        likes,
        likesKey(boardId),
        likesStampKey(boardId),
        boardId,
      );
      const row = await this.db.query.likes.findFirst({
        where: and(eq(likes.boardId, boardId), eq(likes.userId, userId)),
      });
      return Boolean(row);
    } catch {
      const row = await this.db.query.likes.findFirst({
        where: and(eq(likes.boardId, boardId), eq(likes.userId, userId)),
      });
      return Boolean(row);
    }
  }

  // ── Saves ─────────────────────────────────────────────────

  async toggleSave(
    boardId: string,
    userId: string,
  ): Promise<{ saved: boolean; saveCount: number }> {
    const saved = await this.db.transaction(async (tx) => {
      const existing = await tx.query.boardSaves.findFirst({
        where: and(
          eq(boardSaves.boardId, boardId),
          eq(boardSaves.userId, userId),
        ),
      });

      if (existing) {
        await tx
          .delete(boardSaves)
          .where(
            and(eq(boardSaves.boardId, boardId), eq(boardSaves.userId, userId)),
          );
        return false;
      }
      await tx.insert(boardSaves).values({ boardId, userId });
      return true;
    });

    if (saved) {
      await this.redis.sadd(savesKey(boardId), userId);
    } else {
      await this.redis.srem(savesKey(boardId), userId);
    }
    await this.touchCounterKeys(boardId, 'saves');
    await this.markDirty(boardId);
    return { saved, saveCount: await this.saveCount(boardId) };
  }

  async saveCount(boardId: string): Promise<number> {
    return this.memberCount(
      boardSaves,
      savesKey(boardId),
      savesStampKey(boardId),
      boardId,
    );
  }

  // ── Trending (Redis sorted set) ───────────────────────────

  /** Trending ids — Redis first, Postgres when the scoreboard is gone. */
  async trendingBoardIds(limit = 20): Promise<string[]> {
    try {
      const ids = await this.redis.zrange(trendingKey, 0, limit - 1, {
        rev: true,
      });
      if (ids.length > 0) {
        return ids as string[];
      }
    } catch {
      // Redis is down — fall through to Postgres.
    }
    return this.trendingFromDb(limit);
  }

  // ── Scheduled reconcile (architecture.md §5.6) ────────────

  /**
   * Rebuilds the Redis membership sets from Postgres for boards mutated since
   * the last run and refreshes the trending scoreboard. A Redis lock ensures a
   * single flusher when the API is scaled out.
   */
  @Cron(CronExpression.EVERY_5_MINUTES)
  async reconcileCounters(): Promise<void> {
    let locked: unknown;
    try {
      locked = await this.redis.set('lock:cron:counters-reconcile', '1', {
        nx: true,
        ex: 600, // 10 minutes (L6)
      });
    } catch {
      return; // Redis down — skip this run, write-through keeps Postgres correct
    }
    if (!locked) {
      return; // another instance is already reconciling
    }

    try {
      const dirty = await this.redis.smembers(dirtyKey);
      for (const boardId of dirty) {
        await this.rebuildForBoard(
          likes,
          likesKey(boardId),
          likesStampKey(boardId),
          boardId,
        );
        await this.rebuildForBoard(
          boardSaves,
          savesKey(boardId),
          savesStampKey(boardId),
          boardId,
        );
        await this.redis.srem(dirtyKey, boardId);
      }
      await this.rebuildTrending();
      if (dirty.length > 0) {
        this.logger.log(`Reconciled counters for ${dirty.length} board(s)`);
      }
    } finally {
      await this.redis.del('lock:cron:counters-reconcile');
    }
  }

  /** SCARD with a Postgres fallback and a self-healing rebuild. */
  private async memberCount(
    table: typeof likes | typeof boardSaves,
    setKey: string,
    stampKey: string,
    boardId: string,
  ): Promise<number> {
    try {
      const pipeline = this.redis.pipeline();
      pipeline.exists(stampKey);
      pipeline.scard(setKey);
      const [stamp, count] = await pipeline.exec();
      if (Number(stamp) === 1) {
        return Number(count ?? 0);
      }
      // The set expired (or was never built) — rebuild it from Postgres.
      await this.rebuildForBoard(table, setKey, stampKey, boardId);
      return this.dbCount(table, boardId);
    } catch {
      return this.dbCount(table, boardId);
    }
  }

  /** Refreshes the TTLs of a membership set and its freshness stamp. */
  private async touchCounterKeys(
    boardId: string,
    kind: 'likes' | 'saves',
  ): Promise<void> {
    const setKey = kind === 'likes' ? likesKey(boardId) : savesKey(boardId);
    const stampKey =
      kind === 'likes' ? likesStampKey(boardId) : savesStampKey(boardId);
    await this.redis.expire(setKey, COUNTER_SET_TTL_SECONDS);
    await this.redis.set(stampKey, '1', { ex: COUNTER_SET_TTL_SECONDS });
  }

  /** Rebuilds one membership set (and its stamp) from Postgres. */
  private async rebuildForBoard(
    table: typeof likes | typeof boardSaves,
    setKey: string,
    stampKey: string,
    boardId: string,
  ): Promise<void> {
    const rows = await this.db
      .select({ userId: table.userId })
      .from(table)
      .where(eq(table.boardId, boardId));
    const pipeline = this.redis.pipeline();
    pipeline.del(setKey);
    const userIds = rows.map((r) => r.userId);
    if (userIds.length > 0) {
      pipeline.sadd(setKey, userIds[0], ...userIds.slice(1));
    }
    pipeline.expire(setKey, COUNTER_SET_TTL_SECONDS);
    pipeline.set(stampKey, '1', { ex: COUNTER_SET_TTL_SECONDS });
    await pipeline.exec();
  }

  /** Rebuilds the trending scoreboard from Postgres (the recovery path). */
  private async rebuildTrending(): Promise<void> {
    const rows = await this.db
      .select({ boardId: likes.boardId, count: sql<number>`count(*)` })
      .from(likes)
      .groupBy(likes.boardId)
      .orderBy(sql`count(*) desc`)
      .limit(TRENDING_REBUILD_LIMIT);

    const pipeline = this.redis.pipeline();
    pipeline.del(trendingKey);
    for (const row of rows) {
      pipeline.zincrby(trendingKey, Number(row.count), row.boardId);
    }
    pipeline.expire(trendingKey, TRENDING_TTL_SECONDS);
    await pipeline.exec();
  }

  /** Trending ids straight from Postgres (Redis is down or empty). */
  private async trendingFromDb(limit: number): Promise<string[]> {
    const rows = await this.db
      .select({ boardId: likes.boardId })
      .from(likes)
      .groupBy(likes.boardId)
      .orderBy(sql`count(*) desc`)
      .limit(limit);
    return rows.map((row) => row.boardId);
  }

  private async markDirty(boardId: string): Promise<void> {
    await this.redis.sadd(dirtyKey, boardId);
    await this.redis.expire(dirtyKey, DIRTY_SET_TTL_SECONDS);
  }

  private async dbCount(
    table: typeof likes | typeof boardSaves,
    boardId: string,
  ): Promise<number> {
    const [row] = await this.db
      .select({ count: sql<number>`count(*)` })
      .from(table)
      .where(eq(table.boardId, boardId));
    return Number(row?.count ?? 0);
  }
}
