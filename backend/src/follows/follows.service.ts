import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, desc, eq, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { PG_CONNECTION } from '../db/dbProvider';
import * as schema from '../db/schema';
import {
  boards,
  followRequests,
  follows,
  notifications,
  userBlocks,
  users,
} from '../db/schema';
import { MESSAGES } from '../common/messages';
import { BoardsService } from '../boards/boards.service';
import { NotificationsService } from '../notifications/notifications.service';
import type { AuthUser } from '../auth/auth.service';
import { BlocksService } from '../social/blocks.service';

export type FollowTargetType = 'USER' | 'BOARD';

export interface FollowUser {
  id: string;
  name: string;
  avatarUrl: string | null;
  username: string | null;
  bio: string | null;
  homeBase: string | null;
  /** Viewer-relative follow state, filled for follower/following lists. */
  isFollowing?: boolean;
  followRequestPending?: boolean;
  publicBoardCount?: number;
}

export interface FollowListResult<T> {
  items: T[];
  total: number;
}

export interface FollowToggleResult {
  following: boolean;
  requested: boolean;
  followerCount: number;
}

export interface FollowRequestUser extends FollowUser {
  requestedAt: string;
}

@Injectable()
export class FollowsService {
  constructor(
    @Inject(PG_CONNECTION) private readonly db: NodePgDatabase<typeof schema>,
    private readonly boardsService: BoardsService,
    private readonly notifications: NotificationsService,
    private readonly blocks: BlocksService,
  ) {}

  // ── Users ─────────────────────────────────────────────────

  async followUser(
    follower: AuthUser,
    targetUserId: string,
  ): Promise<FollowToggleResult> {
    if (follower.id === targetUserId) {
      throw new BadRequestException(MESSAGES.FOLLOWS.SELF_FOLLOW);
    }
    const result = await this.db.transaction(async (tx) => {
      // Lock and read the privacy flag inside the same transaction as the
      // follow/request write. This prevents a concurrent privacy change from
      // leaving an orphaned request after the account becomes public.
      const [target] = await tx
        .select({ id: users.id, privateProfile: users.privateProfile })
        .from(users)
        .where(eq(users.id, targetUserId))
        .for('update');
      if (!target) throw new NotFoundException(MESSAGES.AUTH.USER_NOT_FOUND);
      const [block] = await tx
        .select({ blockerId: userBlocks.blockerId })
        .from(userBlocks)
        .where(
          or(
            and(
              eq(userBlocks.blockerId, follower.id),
              eq(userBlocks.blockedUserId, target.id),
            ),
            and(
              eq(userBlocks.blockerId, target.id),
              eq(userBlocks.blockedUserId, follower.id),
            ),
          ),
        )
        .limit(1);
      if (block) throw new ForbiddenException(MESSAGES.SOCIAL.USER_BLOCKED);

      const [existingFollow] = await tx
        .select({ followerId: follows.followerId })
        .from(follows)
        .where(
          and(
            eq(follows.followerId, follower.id),
            eq(follows.targetType, 'USER'),
            eq(follows.targetId, target.id),
          ),
        );
      if (existingFollow) {
        return { following: true, requested: false, notify: false };
      }

      if (target.privateProfile) {
        const [existingRequest] = await tx
          .select({ status: followRequests.status })
          .from(followRequests)
          .where(
            and(
              eq(followRequests.requesterId, follower.id),
              eq(followRequests.targetId, target.id),
            ),
          )
          .for('update');
        if (existingRequest?.status === 'PENDING') {
          return { following: false, requested: true, notify: false };
        }
        const now = new Date();
        await tx
          .insert(followRequests)
          .values({
            requesterId: follower.id,
            targetId: target.id,
            status: 'PENDING',
            createdAt: now,
            updatedAt: now,
            respondedAt: null,
          })
          .onConflictDoUpdate({
            target: [followRequests.requesterId, followRequests.targetId],
            set: {
              status: 'PENDING',
              createdAt: now,
              updatedAt: now,
              respondedAt: null,
            },
          });
        return { following: false, requested: true, notify: true };
      }

      const inserted = await tx
        .insert(follows)
        .values({
          followerId: follower.id,
          targetType: 'USER',
          targetId: target.id,
        })
        .onConflictDoNothing()
        .returning({ followerId: follows.followerId });
      return {
        following: true,
        requested: false,
        notify: inserted.length > 0,
      };
    });

    if (result.notify) {
      this.notifications.notify({
        userId: targetUserId,
        type: result.requested ? 'FOLLOW_REQUEST' : 'NEW_FOLLOWER',
        actorId: follower.id,
        targetType: 'USER',
        targetId: targetUserId,
        metadata: { actorName: follower.name },
      });
    }
    return {
      following: result.following,
      requested: result.requested,
      followerCount: await this.userFollowerCount(targetUserId),
    };
  }

  async unfollowUser(
    follower: AuthUser,
    targetUserId: string,
  ): Promise<FollowToggleResult> {
    if (follower.id === targetUserId) {
      throw new BadRequestException(MESSAGES.FOLLOWS.UNFOLLOW_SELF);
    }
    await this.db.transaction(async (tx) => {
      // Follow creation takes this same owner-row lock, so cancel and follow
      // cannot interleave into a response that still has a pending request.
      await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, targetUserId))
        .for('update');
      const [block] = await tx
        .select({ blockerId: userBlocks.blockerId })
        .from(userBlocks)
        .where(
          or(
            and(
              eq(userBlocks.blockerId, follower.id),
              eq(userBlocks.blockedUserId, targetUserId),
            ),
            and(
              eq(userBlocks.blockerId, targetUserId),
              eq(userBlocks.blockedUserId, follower.id),
            ),
          ),
        )
        .limit(1);
      if (block)
        throw new NotFoundException(MESSAGES.FOLLOWS.REQUEST_NOT_FOUND);
      await tx
        .delete(follows)
        .where(
          and(
            eq(follows.followerId, follower.id),
            eq(follows.targetType, 'USER'),
            eq(follows.targetId, targetUserId),
          ),
        );
      await tx
        .delete(followRequests)
        .where(
          and(
            eq(followRequests.requesterId, follower.id),
            eq(followRequests.targetId, targetUserId),
            eq(followRequests.status, 'PENDING'),
          ),
        );
      await tx
        .update(notifications)
        .set({ read: true })
        .where(
          and(
            eq(notifications.userId, targetUserId),
            eq(notifications.actorId, follower.id),
            eq(notifications.type, 'FOLLOW_REQUEST'),
            eq(notifications.read, false),
          ),
        );
    });
    return {
      following: false,
      requested: false,
      followerCount: await this.userFollowerCount(targetUserId),
    };
  }

  async userFollowers(
    userId: string,
    viewerId?: string,
    limit = 20,
    offset = 0,
  ): Promise<FollowListResult<FollowUser>> {
    await this.requireUser(userId);
    await this.requireProfileContentAccess(userId, viewerId);
    const result = await this.listFollowUsers(
      { targetType: 'USER', targetId: userId },
      limit,
      offset,
    );
    return { ...result, items: await this.enrichUsers(result.items, viewerId) };
  }

  async userFollowing(
    userId: string,
    viewerId?: string,
    limit = 20,
    offset = 0,
  ): Promise<FollowListResult<FollowUser>> {
    await this.requireUser(userId);
    await this.requireProfileContentAccess(userId, viewerId);
    const { total } = await this.countFollows(
      and(eq(follows.followerId, userId), eq(follows.targetType, 'USER')),
    );
    const rows = await this.db
      .select({ user: users })
      .from(follows)
      .innerJoin(users, eq(follows.targetId, users.id))
      .where(
        and(eq(follows.followerId, userId), eq(follows.targetType, 'USER')),
      )
      .orderBy(desc(follows.createdAt))
      .limit(Math.min(Math.max(limit, 1), 100))
      .offset(Math.max(offset, 0));
    return {
      items: await this.enrichUsers(
        rows.map((r) => this.toFollowUser(r.user)),
        viewerId,
      ),
      total,
    };
  }

  async pendingRequests(
    targetId: string,
    limit = 50,
    offset = 0,
  ): Promise<FollowListResult<FollowRequestUser>> {
    await this.requireUser(targetId);
    const pageSize = Math.min(Math.max(limit, 1), 100);
    const pageOffset = Math.max(offset, 0);
    const condition = and(
      eq(followRequests.targetId, targetId),
      eq(followRequests.status, 'PENDING'),
    );
    const [rows, totalRow] = await Promise.all([
      this.db
        .select({ user: users, requestedAt: followRequests.createdAt })
        .from(followRequests)
        .innerJoin(users, eq(followRequests.requesterId, users.id))
        .where(condition)
        .orderBy(desc(followRequests.createdAt))
        .limit(pageSize)
        .offset(pageOffset),
      this.db
        .select({ total: sql<number>`count(*)` })
        .from(followRequests)
        .where(condition),
    ]);
    return {
      items: rows.map((row) => ({
        ...this.toFollowUser(row.user),
        requestedAt: row.requestedAt.toISOString(),
      })),
      total: Number(totalRow[0]?.total ?? 0),
    };
  }

  async acceptRequest(target: AuthUser, requesterId: string) {
    if (target.id === requesterId) {
      throw new BadRequestException(MESSAGES.FOLLOWS.REQUEST_NOT_FOUND);
    }
    await this.db.transaction(async (tx) => {
      await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, target.id))
        .for('update');
      const [request] = await tx
        .select({ status: followRequests.status })
        .from(followRequests)
        .where(
          and(
            eq(followRequests.requesterId, requesterId),
            eq(followRequests.targetId, target.id),
            eq(followRequests.status, 'PENDING'),
          ),
        )
        .for('update');
      if (!request) {
        throw new NotFoundException(MESSAGES.FOLLOWS.REQUEST_NOT_FOUND);
      }
      const now = new Date();
      await tx
        .update(followRequests)
        .set({ status: 'ACCEPTED', updatedAt: now, respondedAt: now })
        .where(
          and(
            eq(followRequests.requesterId, requesterId),
            eq(followRequests.targetId, target.id),
          ),
        );
      await tx
        .insert(follows)
        .values({
          followerId: requesterId,
          targetType: 'USER',
          targetId: target.id,
        })
        .onConflictDoNothing();
      await tx
        .update(notifications)
        .set({ read: true })
        .where(
          and(
            eq(notifications.userId, target.id),
            eq(notifications.actorId, requesterId),
            eq(notifications.type, 'FOLLOW_REQUEST'),
            eq(notifications.read, false),
          ),
        );
    });
    const requester = await this.requireUser(requesterId);
    this.notifications.notify({
      userId: requester.id,
      type: 'NEW_FOLLOWER',
      actorId: target.id,
      targetType: 'USER',
      targetId: target.id,
      metadata: { actorName: target.name },
    });
    return {
      accepted: true,
      followerCount: await this.userFollowerCount(target.id),
    };
  }

  async rejectRequest(targetId: string, requesterId: string) {
    if (targetId === requesterId) {
      throw new BadRequestException(MESSAGES.FOLLOWS.REQUEST_NOT_FOUND);
    }
    await this.db.transaction(async (tx) => {
      await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, targetId))
        .for('update');
      const now = new Date();
      const [request] = await tx
        .update(followRequests)
        .set({ status: 'REJECTED', updatedAt: now, respondedAt: now })
        .where(
          and(
            eq(followRequests.requesterId, requesterId),
            eq(followRequests.targetId, targetId),
            eq(followRequests.status, 'PENDING'),
          ),
        )
        .returning({ requesterId: followRequests.requesterId });
      if (!request) {
        throw new NotFoundException(MESSAGES.FOLLOWS.REQUEST_NOT_FOUND);
      }
      await tx
        .update(notifications)
        .set({ read: true })
        .where(
          and(
            eq(notifications.userId, targetId),
            eq(notifications.actorId, requesterId),
            eq(notifications.type, 'FOLLOW_REQUEST'),
            eq(notifications.read, false),
          ),
        );
    });
    return { rejected: true };
  }

  async removeFollower(target: AuthUser, followerId: string) {
    if (target.id === followerId) {
      throw new BadRequestException(MESSAGES.FOLLOWS.UNFOLLOW_SELF);
    }
    await this.db.transaction(async (tx) => {
      await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, target.id))
        .for('update');
      await tx
        .delete(follows)
        .where(
          and(
            eq(follows.followerId, followerId),
            eq(follows.targetType, 'USER'),
            eq(follows.targetId, target.id),
          ),
        );
    });
    return {
      removed: true,
      followerCount: await this.userFollowerCount(target.id),
    };
  }

  // ── Boards ────────────────────────────────────────────────

  async followBoard(
    follower: AuthUser,
    boardId: string,
  ): Promise<FollowToggleResult> {
    if (!(await this.boardsService.canView(boardId, follower.id))) {
      throw new NotFoundException(MESSAGES.BOARDS.NOT_FOUND);
    }
    const inserted = await this.insertFollow(follower.id, 'BOARD', boardId);
    const board = await this.db.query.boards.findFirst({
      columns: { ownerId: true, title: true },
      where: eq(boards.id, boardId),
    });
    if (inserted && board && board.ownerId !== follower.id) {
      this.notifications.notify({
        userId: board.ownerId,
        type: 'NEW_BOARD_FOLLOWER',
        actorId: follower.id,
        targetType: 'BOARD',
        targetId: boardId,
        metadata: { actorName: follower.name, boardTitle: board.title },
      });
    }
    return {
      following: true,
      requested: false,
      followerCount: await this.boardFollowerCount(boardId),
    };
  }

  async unfollowBoard(
    follower: AuthUser,
    boardId: string,
  ): Promise<FollowToggleResult> {
    await this.db
      .delete(follows)
      .where(
        and(
          eq(follows.followerId, follower.id),
          eq(follows.targetType, 'BOARD'),
          eq(follows.targetId, boardId),
        ),
      );
    return {
      following: false,
      requested: false,
      followerCount: await this.boardFollowerCount(boardId),
    };
  }

  async boardFollowers(
    boardId: string,
    viewer: AuthUser | undefined,
    limit = 20,
    offset = 0,
  ): Promise<FollowListResult<FollowUser>> {
    if (!(await this.boardsService.canView(boardId, viewer?.id))) {
      throw new NotFoundException(MESSAGES.BOARDS.NOT_FOUND);
    }
    return this.listFollowUsers(
      { targetType: 'BOARD', targetId: boardId },
      limit,
      offset,
    );
  }

  async isFollowing(
    followerId: string,
    targetType: FollowTargetType,
    targetId: string,
  ): Promise<boolean> {
    const row = await this.db.query.follows.findFirst({
      where: and(
        eq(follows.followerId, followerId),
        eq(follows.targetType, targetType),
        eq(follows.targetId, targetId),
      ),
    });
    return Boolean(row);
  }

  // ── Helpers ───────────────────────────────────────────────

  private async insertFollow(
    followerId: string,
    targetType: FollowTargetType,
    targetId: string,
  ): Promise<boolean> {
    const rows = await this.db
      .insert(follows)
      .values({ followerId, targetType, targetId })
      .onConflictDoNothing()
      .returning({ followerId: follows.followerId });
    return rows.length > 0;
  }

  private async listFollowUsers(
    where: { targetType: FollowTargetType; targetId: string },
    limit: number,
    offset: number,
  ): Promise<FollowListResult<FollowUser>> {
    const parsedLimit = Math.min(Math.max(limit, 1), 100);
    const parsedOffset = Math.max(offset, 0);

    const [rows, totalRow] = await Promise.all([
      this.db
        .select({ user: users })
        .from(follows)
        .innerJoin(users, eq(follows.followerId, users.id))
        .where(
          and(
            eq(follows.targetType, where.targetType),
            eq(follows.targetId, where.targetId),
          ),
        )
        .orderBy(desc(follows.createdAt))
        .limit(parsedLimit)
        .offset(parsedOffset),
      this.db
        .select({ total: sql<number>`count(*)` })
        .from(follows)
        .where(
          and(
            eq(follows.targetType, where.targetType),
            eq(follows.targetId, where.targetId),
          ),
        ),
    ]);

    return {
      items: rows.map((r) => this.toFollowUser(r.user)),
      total: Number(totalRow[0]?.total ?? 0),
    };
  }

  private async countFollows(
    condition: SQL | undefined,
  ): Promise<{ total: number }> {
    const [row] = await this.db
      .select({ total: sql<number>`count(*)` })
      .from(follows)
      .where(condition);
    return { total: Number(row?.total ?? 0) };
  }

  private async userFollowerCount(userId: string): Promise<number> {
    const { total } = await this.countFollows(
      and(eq(follows.targetType, 'USER'), eq(follows.targetId, userId)),
    );
    return total;
  }

  private async boardFollowerCount(boardId: string): Promise<number> {
    const { total } = await this.countFollows(
      and(eq(follows.targetType, 'BOARD'), eq(follows.targetId, boardId)),
    );
    return total;
  }

  private async requireUser(userId: string) {
    const user = await this.db.query.users.findFirst({
      columns: { id: true, privateProfile: true },
      where: eq(users.id, userId),
    });
    if (!user) {
      throw new NotFoundException(MESSAGES.AUTH.USER_NOT_FOUND);
    }
    return user;
  }

  private async requireProfileContentAccess(userId: string, viewerId?: string) {
    if (viewerId === userId) return;
    if (viewerId && (await this.blocks.isBlockedEither(viewerId, userId))) {
      throw new NotFoundException(MESSAGES.AUTH.USER_NOT_FOUND);
    }
    const target = await this.requireUser(userId);
    if (
      target.privateProfile &&
      (!viewerId || !(await this.isFollowing(viewerId, 'USER', userId)))
    ) {
      throw new ForbiddenException(MESSAGES.FOLLOWS.PROFILE_PRIVATE);
    }
  }

  private async enrichUsers(
    items: FollowUser[],
    viewerId?: string,
  ): Promise<FollowUser[]> {
    if (items.length === 0) return items;
    const ids = items.map((item) => item.id);
    const [followingRows, requestRows, boardRows] = await Promise.all([
      viewerId
        ? this.db
            .select({ targetId: follows.targetId })
            .from(follows)
            .where(
              and(
                eq(follows.followerId, viewerId),
                eq(follows.targetType, 'USER'),
                inArray(follows.targetId, ids),
              ),
            )
        : Promise.resolve([] as { targetId: string }[]),
      viewerId
        ? this.db
            .select({ targetId: followRequests.targetId })
            .from(followRequests)
            .where(
              and(
                eq(followRequests.requesterId, viewerId),
                eq(followRequests.status, 'PENDING'),
                inArray(followRequests.targetId, ids),
              ),
            )
        : Promise.resolve([] as { targetId: string }[]),
      this.db
        .select({ ownerId: boards.ownerId, total: sql<number>`count(*)` })
        .from(boards)
        .where(
          and(
            inArray(boards.ownerId, ids),
            eq(boards.visibility, 'PUBLIC'),
            isNull(boards.archivedAt),
          ),
        )
        .groupBy(boards.ownerId),
    ]);
    const following = new Set(followingRows.map((row) => row.targetId));
    const requested = new Set(requestRows.map((row) => row.targetId));
    const boardCounts = new Map(
      boardRows.map((row) => [row.ownerId, Number(row.total)]),
    );
    return items.map((item) => ({
      ...item,
      isFollowing: following.has(item.id),
      followRequestPending: requested.has(item.id),
      publicBoardCount: boardCounts.get(item.id) ?? 0,
    }));
  }

  private toFollowUser(user: typeof users.$inferSelect): FollowUser {
    return {
      id: user.id,
      name: user.name,
      avatarUrl: user.avatarUrl,
      username: user.username ?? null,
      bio: user.bio ?? null,
      homeBase: user.homeBase ?? null,
    };
  }
}
