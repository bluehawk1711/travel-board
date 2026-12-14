import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, eq, inArray, or } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { MESSAGES } from '../common/messages';
import { PG_CONNECTION } from '../db/dbProvider';
import * as schema from '../db/schema';

const { follows, followRequests, notifications, userBlocks, users } = schema;

@Injectable()
export class BlocksService {
  constructor(
    @Inject(PG_CONNECTION) private readonly db: NodePgDatabase<typeof schema>,
  ) {}

  async state(viewerId: string, targetId: string) {
    if (viewerId === targetId) {
      return { blockedByMe: false, blockedByThem: false };
    }
    const rows = await this.db
      .select({ blockerId: userBlocks.blockerId })
      .from(userBlocks)
      .where(
        or(
          and(
            eq(userBlocks.blockerId, viewerId),
            eq(userBlocks.blockedUserId, targetId),
          ),
          and(
            eq(userBlocks.blockerId, targetId),
            eq(userBlocks.blockedUserId, viewerId),
          ),
        ),
      );
    return {
      blockedByMe: rows.some((row) => row.blockerId === viewerId),
      blockedByThem: rows.some((row) => row.blockerId === targetId),
    };
  }

  async isBlockedEither(userId: string, otherUserId: string): Promise<boolean> {
    if (userId === otherUserId) return false;
    const [row] = await this.db
      .select({ blockerId: userBlocks.blockerId })
      .from(userBlocks)
      .where(
        or(
          and(
            eq(userBlocks.blockerId, userId),
            eq(userBlocks.blockedUserId, otherUserId),
          ),
          and(
            eq(userBlocks.blockerId, otherUserId),
            eq(userBlocks.blockedUserId, userId),
          ),
        ),
      )
      .limit(1);
    return Boolean(row);
  }

  async blockedIds(userId: string): Promise<string[]> {
    const rows = await this.db
      .select({
        blockerId: userBlocks.blockerId,
        blockedUserId: userBlocks.blockedUserId,
      })
      .from(userBlocks)
      .where(
        or(
          eq(userBlocks.blockerId, userId),
          eq(userBlocks.blockedUserId, userId),
        ),
      );
    return rows.map((row) =>
      row.blockerId === userId ? row.blockedUserId : row.blockerId,
    );
  }

  async list(userId: string) {
    const rows = await this.db
      .select({
        id: users.id,
        name: users.name,
        avatarUrl: users.avatarUrl,
        createdAt: userBlocks.createdAt,
      })
      .from(userBlocks)
      .innerJoin(users, eq(users.id, userBlocks.blockedUserId))
      .where(eq(userBlocks.blockerId, userId))
      .orderBy(userBlocks.createdAt);
    return {
      items: rows.map(({ createdAt, ...user }) => ({
        ...user,
        blockedAt: createdAt.toISOString(),
      })),
    };
  }

  async block(blockerId: string, blockedUserId: string) {
    if (blockerId === blockedUserId) {
      throw new BadRequestException(MESSAGES.SOCIAL.BLOCK_SELF);
    }
    await this.db.transaction(async (tx) => {
      const ids = [blockerId, blockedUserId].sort();
      const locked = await tx
        .select({ id: users.id })
        .from(users)
        .where(inArray(users.id, ids))
        .orderBy(users.id)
        .for('update');
      if (locked.length !== 2)
        throw new NotFoundException(MESSAGES.AUTH.USER_NOT_FOUND);

      await tx
        .insert(userBlocks)
        .values({ blockerId, blockedUserId })
        .onConflictDoNothing();
      const pairFollows = and(
        eq(follows.targetType, 'USER'),
        or(
          and(
            eq(follows.followerId, blockerId),
            eq(follows.targetId, blockedUserId),
          ),
          and(
            eq(follows.followerId, blockedUserId),
            eq(follows.targetId, blockerId),
          ),
        ),
      );
      await tx.delete(follows).where(pairFollows);
      await tx
        .delete(followRequests)
        .where(
          or(
            and(
              eq(followRequests.requesterId, blockerId),
              eq(followRequests.targetId, blockedUserId),
            ),
            and(
              eq(followRequests.requesterId, blockedUserId),
              eq(followRequests.targetId, blockerId),
            ),
          ),
        );
      await tx
        .update(notifications)
        .set({ read: true })
        .where(
          and(
            inArray(notifications.userId, ids),
            inArray(notifications.actorId, ids),
            inArray(notifications.type, ['FOLLOW_REQUEST', 'NEW_FOLLOWER']),
            eq(notifications.read, false),
          ),
        );
    });
    return { blocked: true };
  }

  async unblock(blockerId: string, blockedUserId: string) {
    const [deleted] = await this.db
      .delete(userBlocks)
      .where(
        and(
          eq(userBlocks.blockerId, blockerId),
          eq(userBlocks.blockedUserId, blockedUserId),
        ),
      )
      .returning({ blockerId: userBlocks.blockerId });
    if (!deleted) throw new NotFoundException(MESSAGES.SOCIAL.BLOCK_NOT_FOUND);
    return { blocked: false };
  }
}
