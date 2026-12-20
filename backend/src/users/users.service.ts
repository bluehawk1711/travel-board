import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import bcrypt from 'bcryptjs';
import {
  and,
  count,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
  ne,
  notInArray,
  sql,
} from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { PG_CONNECTION } from '../db/dbProvider';
import * as schema from '../db/schema';
import {
  boardCategories,
  boardItems,
  boards,
  follows,
  followRequests,
  notifications,
  users,
} from '../db/schema';
import { MESSAGES } from '../common/messages';
import { USERNAME_PATTERN } from '../../../shared/index';
import { CountersService } from '../counters/counters.service';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { UpdateSettingsDto } from './dto/update-settings.dto';
import type { DeleteMyAccountDto } from './dto/delete-account.dto';
import { BoardsService } from '../boards/boards.service';
import { BoardsGateway } from '../boards/boards.gateway';
import { BlocksService } from '../social/blocks.service';

export interface SearchUser {
  id: string;
  name: string;
  avatarUrl: string | null;
}

export interface PublicProfile {
  id: string;
  name: string;
  username: string | null;
  avatarUrl: string | null;
  bannerUrl: string | null;
  bio: string | null;
  homeBase: string | null;
  onboardingInterests: string[];
  createdAt: string;
  followerCount: number | null;
  followingCount: number | null;
  publicBoardCount: number | null;
  isPrivateProfile: boolean;
  canViewContent: boolean;
  followRequestPending: boolean;
  /** Set when the requester is signed in and not viewing themselves. */
  isFollowing: boolean | null;
  isMe: boolean;
  blockedByMe: boolean;
}

export interface UserBoardFeedItem {
  id: string;
  title: string;
  coverImageUrl: string | null;
  destination: string | null;
  boardType: string;
  category: {
    id: string;
    name: string;
    slug: string;
    icon: string | null;
    color: string | null;
  } | null;
  itemCount: number;
  likeCount: number;
  saveCount: number;
  startDate: string | null;
  endDate: string | null;
  createdAt: string;
}

@Injectable()
export class UsersService {
  constructor(
    @Inject(PG_CONNECTION) private readonly db: NodePgDatabase<typeof schema>,
    private readonly countersService: CountersService,
    private readonly boardService: BoardsService,
    private readonly boardGateway: BoardsGateway,
    private readonly blocks: BlocksService,
  ) {}

  async deleteAccount(userId: string, dto: DeleteMyAccountDto) {
    const removeAccount = () =>
      this.db.transaction(async (tx) => {
        const [account] = await tx
          .select({ email: users.email, passwordHash: users.passwordHash })
          .from(users)
          .where(eq(users.id, userId))
          .for('update');
        if (!account) throw new NotFoundException(MESSAGES.AUTH.USER_NOT_FOUND);
        if (account.email.toLowerCase() !== dto.email.toLowerCase()) {
          throw new BadRequestException(
            MESSAGES.SETTINGS.DELETE_EMAIL_MISMATCH,
          );
        }
        if (
          account.passwordHash &&
          (!dto.password ||
            !(await bcrypt.compare(dto.password, account.passwordHash)))
        ) {
          throw new BadRequestException(
            MESSAGES.SETTINGS.DELETE_PASSWORD_MISMATCH,
          );
        }
        const owned = await tx
          .select({ id: boards.id })
          .from(boards)
          .where(eq(boards.ownerId, userId));
        await tx.delete(users).where(eq(users.id, userId));
        return owned;
      });
    const owned = await removeAccount().catch((error: unknown) => {
      const failure = error instanceof Error ? (error.cause ?? error) : error;
      if (
        !failure ||
        typeof failure !== 'object' ||
        !('code' in failure) ||
        failure.code !== '40P01'
      )
        throw error;
      // Concurrent account deletions can cascade through the same trip chat.
      return removeAccount();
    });
    await this.boardService.bumpFeedVersion();
    const at = new Date().toISOString();
    for (const board of owned)
      this.boardGateway.broadcastBoardChange({
        type: 'board:removed',
        boardId: board.id,
        actorId: userId,
        at,
      });
    await this.boardGateway.disconnectAccount(userId);
    return { deleted: true };
  }

  /**
   * Per-user preferences (1:1 with `users`). Lazily created on first read —
   * avoids a backfill migration and a write on every signup path.
   */
  async getSettings(userId: string): Promise<schema.UserSettingsRow> {
    const existing = await this.db.query.userSettings.findFirst({
      where: eq(schema.userSettings.userId, userId),
    });
    if (existing) return existing;

    const [created] = await this.db
      .insert(schema.userSettings)
      .values({ userId })
      .onConflictDoNothing()
      .returning();

    // Lost an insert race — re-read the winner's row.
    if (!created) {
      const winner = await this.db.query.userSettings.findFirst({
        where: eq(schema.userSettings.userId, userId),
      });
      if (!winner) throw new NotFoundException(MESSAGES.SETTINGS.NOT_FOUND);
      return winner;
    }
    return created;
  }

  async updateSettings(
    userId: string,
    dto: UpdateSettingsDto,
  ): Promise<schema.UserSettingsRow> {
    // Ensure the row exists before updating.
    const current = await this.getSettings(userId);

    const [updated] = await this.db
      .update(schema.userSettings)
      .set({
        ...(dto.themeMode !== undefined ? { themeMode: dto.themeMode } : {}),
        ...(dto.notificationsEnabled !== undefined
          ? { notificationsEnabled: dto.notificationsEnabled }
          : {}),
        ...(dto.notificationPreferences !== undefined
          ? {
              notificationPreferences: {
                ...current.notificationPreferences,
                ...dto.notificationPreferences,
              },
            }
          : {}),
        ...(dto.emailUpdates !== undefined
          ? { emailUpdates: dto.emailUpdates }
          : {}),
        ...(dto.currency !== undefined ? { currency: dto.currency } : {}),
        updatedAt: new Date(),
      })
      .where(eq(schema.userSettings.userId, userId))
      .returning();

    if (!updated) throw new NotFoundException(MESSAGES.SETTINGS.NOT_FOUND);
    return updated;
  }

  /** Find an active user by name or by exact email without returning addresses. */
  async search(
    query: string,
    viewerId?: string,
  ): Promise<{ users: SearchUser[] }> {
    const q = query.trim();
    if (!q) {
      return { users: [] };
    }
    const blockedIds = viewerId ? await this.blocks.blockedIds(viewerId) : [];
    const rows = await this.db
      .select({ id: users.id, name: users.name, avatarUrl: users.avatarUrl })
      .from(users)
      .where(
        and(
          isNull(users.suspendedAt),
          blockedIds.length > 0 ? notInArray(users.id, blockedIds) : undefined,
          q.includes('@')
            ? eq(users.email, q.toLowerCase())
            : ilike(users.name, `%${q}%`),
        ),
      )
      .limit(10);
    return { users: rows };
  }

  async profile(userId: string, viewerId?: string): Promise<PublicProfile> {
    const user = await this.db.query.users.findFirst({
      where: eq(users.id, userId),
    });
    if (!user) {
      throw new NotFoundException(MESSAGES.AUTH.USER_NOT_FOUND);
    }
    const blockState =
      viewerId && viewerId !== userId
        ? await this.blocks.state(viewerId, userId)
        : { blockedByMe: false, blockedByThem: false };
    if (blockState.blockedByThem) {
      throw new NotFoundException(MESSAGES.AUTH.USER_NOT_FOUND);
    }

    const [followerRow, followingRow, boardRow, followingSelf, pendingRequest] =
      await Promise.all([
        this.db
          .select({ total: count() })
          .from(follows)
          .where(
            and(eq(follows.targetType, 'USER'), eq(follows.targetId, userId)),
          ),
        this.db
          .select({ total: count() })
          .from(follows)
          .where(
            and(eq(follows.followerId, userId), eq(follows.targetType, 'USER')),
          ),
        this.db
          .select({ total: sql<number>`count(*)` })
          .from(boards)
          .where(
            and(
              eq(boards.ownerId, userId),
              eq(boards.visibility, 'PUBLIC'),
              isNull(boards.archivedAt),
            ),
          ),
        viewerId && viewerId !== userId
          ? this.db.query.follows.findFirst({
              columns: { followerId: true },
              where: and(
                eq(follows.followerId, viewerId),
                eq(follows.targetType, 'USER'),
                eq(follows.targetId, userId),
              ),
            })
          : Promise.resolve(null),
        viewerId && viewerId !== userId
          ? this.db.query.followRequests.findFirst({
              columns: { requesterId: true },
              where: and(
                eq(followRequests.requesterId, viewerId),
                eq(followRequests.targetId, userId),
                eq(followRequests.status, 'PENDING'),
              ),
            })
          : Promise.resolve(null),
      ]);

    const canViewContent =
      !blockState.blockedByMe &&
      (!user.privateProfile || viewerId === userId || Boolean(followingSelf));

    return {
      id: user.id,
      name: user.name,
      username: user.username,
      avatarUrl: user.avatarUrl,
      bannerUrl: canViewContent ? user.bannerUrl : null,
      bio: user.bio,
      homeBase: user.homeBase,
      onboardingInterests: user.onboardingInterests ?? [],
      createdAt: user.createdAt.toISOString(),
      followerCount: Number(followerRow[0]?.total ?? 0),
      followingCount: Number(followingRow[0]?.total ?? 0),
      publicBoardCount: Number(boardRow[0]?.total ?? 0),
      isPrivateProfile: user.privateProfile,
      canViewContent,
      followRequestPending: Boolean(pendingRequest),
      isFollowing:
        viewerId && viewerId !== userId ? Boolean(followingSelf) : null,
      isMe: viewerId === userId,
      blockedByMe: blockState.blockedByMe,
    };
  }

  /** Public boards owned by a user, decorated with counts (profile grid). */
  async userBoards(
    userId: string,
    limit: number,
    offset: number,
    viewerId?: string,
  ): Promise<{ items: UserBoardFeedItem[]; hasMore: boolean }> {
    const owner = await this.db.query.users.findFirst({
      columns: { id: true, privateProfile: true },
      where: eq(users.id, userId),
    });
    if (!owner) throw new NotFoundException(MESSAGES.AUTH.USER_NOT_FOUND);
    if (viewerId && viewerId !== userId) {
      const blocked = await this.blocks.state(viewerId, userId);
      if (blocked.blockedByThem)
        throw new NotFoundException(MESSAGES.AUTH.USER_NOT_FOUND);
      if (blocked.blockedByMe) return { items: [], hasMore: false };
    }
    if (
      owner.privateProfile &&
      viewerId !== userId &&
      (!viewerId ||
        !(await this.db.query.follows.findFirst({
          columns: { followerId: true },
          where: and(
            eq(follows.followerId, viewerId),
            eq(follows.targetType, 'USER'),
            eq(follows.targetId, userId),
          ),
        })))
    ) {
      return { items: [], hasMore: false };
    }
    const rows = await this.db.query.boards.findMany({
      where: and(
        eq(boards.ownerId, userId),
        eq(boards.visibility, 'PUBLIC'),
        isNull(boards.archivedAt),
      ),
      orderBy: [desc(boards.createdAt)],
      limit: limit + 1,
      offset,
    });
    const hasMore = rows.length > limit;
    const page = rows.slice(0, limit);
    if (page.length === 0) {
      return { items: [], hasMore };
    }

    const boardIds = page.map((b) => b.id);
    const categoryIds = [
      ...new Set(
        page
          .map((board) => board.categoryId)
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    const [itemCountRows, counts, categories] = await Promise.all([
      this.db
        .select({ boardId: boardItems.boardId, count: sql<number>`count(*)` })
        .from(boardItems)
        .where(inArray(boardItems.boardId, boardIds))
        .groupBy(boardItems.boardId),
      Promise.all(
        boardIds.map(async (id) => ({
          id,
          likeCount: await this.countersService.likeCount(id),
          saveCount: await this.countersService.saveCount(id),
        })),
      ),
      categoryIds.length > 0
        ? this.db.query.boardCategories.findMany({
            where: inArray(boardCategories.id, categoryIds),
          })
        : Promise.resolve([] as schema.BoardCategory[]),
    ]);
    const categoryById = new Map(
      categories.map((category) => [category.id, category]),
    );
    const itemCountByBoard = new Map(
      itemCountRows.map((r) => [r.boardId, Number(r.count)]),
    );
    const countsById = new Map(counts.map((c) => [c.id, c]));

    return {
      hasMore,
      items: page.map((b) => {
        const category = b.categoryId
          ? categoryById.get(b.categoryId)
          : undefined;
        return {
          id: b.id,
          title: b.title,
          coverImageUrl: b.coverImageUrl,
          destination: b.destination,
          boardType: b.boardType,
          category: category
            ? {
                id: category.id,
                name: category.name,
                slug: category.slug,
                icon: category.icon,
                color: category.color,
              }
            : null,
          itemCount: itemCountByBoard.get(b.id) ?? 0,
          likeCount: countsById.get(b.id)?.likeCount ?? 0,
          saveCount: countsById.get(b.id)?.saveCount ?? 0,
          startDate: b.startDate ?? null,
          endDate: b.endDate ?? null,
          createdAt: b.createdAt.toISOString(),
        };
      }),
    };
  }

  /** True when a username passes the format and is not used by another account. */
  async usernameAvailable(userId: string, rawUsername: string) {
    const username = rawUsername.trim().toLowerCase();
    if (!USERNAME_PATTERN.test(username)) return { available: false };
    const taken = await this.db.query.users.findFirst({
      where: and(eq(users.username, username), ne(users.id, userId)),
      columns: { id: true },
    });
    return { available: !taken };
  }

  async updateProfile(userId: string, dto: UpdateProfileDto) {
    const {
      name,
      bio,
      homeBase,
      onboardingInterests,
      avatarUrl,
      bannerUrl,
      privateProfile,
    } = dto;
    const username = dto.username?.toLowerCase();
    const updated = await this.db.transaction(async (tx) => {
      if (username) {
        const taken = await tx.query.users.findFirst({
          where: and(eq(users.username, username), ne(users.id, userId)),
          columns: { id: true },
        });
        if (taken) {
          throw new ConflictException(MESSAGES.AUTH.USERNAME_TAKEN);
        }
      }
      const [row] = await tx
        .update(users)
        .set({
          name,
          username,
          // An empty string means "clear the bio" — store NULL, not ''.
          // `undefined` keeps Drizzle's skip-undefined behavior for partials.
          bio: bio === undefined ? undefined : bio === '' ? null : bio,
          homeBase:
            homeBase === undefined
              ? undefined
              : homeBase === null || homeBase.trim() === ''
                ? null
                : homeBase.trim(),
          onboardingInterests,
          avatarUrl,
          bannerUrl,
          privateProfile,
          updatedAt: new Date(),
        })
        .where(eq(users.id, userId))
        .returning({
          id: users.id,
          email: users.email,
          username: users.username,
          name: users.name,
          avatarUrl: users.avatarUrl,
          bannerUrl: users.bannerUrl,
          bio: users.bio,
          homeBase: users.homeBase,
          onboardingInterests: users.onboardingInterests,
          privateProfile: users.privateProfile,
        });
      if (!row) throw new NotFoundException(MESSAGES.AUTH.USER_NOT_FOUND);
      if (privateProfile === false) {
        await tx
          .delete(followRequests)
          .where(
            and(
              eq(followRequests.targetId, userId),
              eq(followRequests.status, 'PENDING'),
            ),
          );
        await tx
          .update(notifications)
          .set({ read: true })
          .where(
            and(
              eq(notifications.userId, userId),
              eq(notifications.type, 'FOLLOW_REQUEST'),
              eq(notifications.read, false),
            ),
          );
      }
      return row;
    });
    return { user: updated };
  }
}
