import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  and,
  asc,
  desc,
  eq,
  exists,
  gt,
  inArray,
  isNull,
  or,
  sql,
} from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { Redis } from '@upstash/redis';
import {
  comparePosition,
  defaultTravelPosition,
  insertVisit,
  isDestination,
} from '../../../shared/travel-workspace';
import {
  MAX_TRIP_DAYS,
  tripDateAt,
  tripDateCount,
  validTripClocks,
} from '../../../shared/trip';
import type { BoardRole, InviteRole } from '../../../shared/collaboration';
import { addBoardChatMembers } from '../chat/board-conversation';
import { PG_CONNECTION } from '../db/dbProvider';
import * as schema from '../db/schema';
import {
  boardCategories,
  boardInvitations,
  boardItems,
  boardItineraryShares,
  boardMembers,
  boardMemberPermissionOverrides,
  boards,
  boardSections,
  boardSaves,
  collaborationInvitations,
  conversationMembers,
  conversations,
  likes,
  users,
} from '../db/schema';
import { REDIS_CLIENT } from '../common/redis/redis.constants';
import { MESSAGES } from '../common/messages';
import { CountersService } from '../counters/counters.service';
import { BlocksService } from '../social/blocks.service';
import type { AuthUser } from '../auth/auth.service';
import { CreateBoardDto } from './dto/create-board.dto';
import { UpdateBoardDto } from './dto/update-board.dto';
import { CreateSectionDto, UpdateSectionDto } from './dto/section.dto';
import { CreateItemDto, UpdateItemDto } from './dto/item.dto';
import { ReorderItemsDto } from './dto/reorder-items.dto';
import { MoveItemDto } from './dto/move-item.dto';
import { BatchItemsDto } from './dto/batch-items.dto';
import { SaveItemToBoardDto } from './dto/save-item.dto';
import { CopySectionToBoardDto } from './dto/copy-section.dto';
import { ReorderSectionsDto } from './dto/reorder-sections.dto';
import { AddMemberDto, UpdateMemberRoleDto } from './dto/member.dto';
import { UpdateCanvasNodesDto } from './dto/canvas.dto';
import { SectionFrameBodyDto } from './dto/section.dto';
import { normalizeMetadata } from './item-metadata';

export type { BoardRole } from '../../../shared/collaboration';
export type BoardTransaction = Parameters<
  Parameters<NodePgDatabase<typeof schema>['transaction']>[0]
>[0];
export interface BoardMemberRow {
  userId: string;
  role: BoardRole;
  permissions: {
    editBoardContent: boolean;
    editBoardContentOverride: boolean | null;
  };
  user?: { id: string; name: string; email: string; avatarUrl: string | null };
}

@Injectable()
export class BoardsService {
  constructor(
    @Inject(PG_CONNECTION) private readonly db: NodePgDatabase<typeof schema>,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    private readonly countersService: CountersService,
    private readonly blocks: BlocksService,
  ) {}

  // ── Permission helpers ────────────────────────────────────

  async getRole(
    boardId: string,
    userId: string | undefined,
  ): Promise<BoardRole | null> {
    if (!userId) {
      return null;
    }
    const board = await this.db.query.boards.findFirst({
      columns: { ownerId: true },
      where: eq(boards.id, boardId),
    });
    if (!board) {
      return null;
    }
    if (board.ownerId === userId) {
      return 'OWNER';
    }
    const member = await this.db.query.boardMembers.findFirst({
      where: and(
        eq(boardMembers.boardId, boardId),
        eq(boardMembers.userId, userId),
      ),
    });
    return member?.role ?? null;
  }

  private assertIsOwner(role: BoardRole | null): void {
    if (role !== 'OWNER') {
      throw new ForbiddenException(MESSAGES.BOARDS.OWNER_ONLY);
    }
  }

  assertBoardEditable(board: Pick<schema.Board, 'completedAt'>): void {
    if (board.completedAt) {
      throw new ConflictException(MESSAGES.BOARDS.COMPLETED);
    }
  }

  async requireWorkspaceMember(
    boardId: string,
    user: AuthUser,
    minimum?: 'EDITOR' | 'OWNER',
    tx?: BoardTransaction,
  ) {
    const database = tx ?? this.db;
    const board = tx
      ? (
          await tx
            .select()
            .from(boards)
            .where(eq(boards.id, boardId))
            .for('update')
        )[0]
      : await database.query.boards.findFirst({
          where: eq(boards.id, boardId),
        });
    if (!board) throw new NotFoundException(MESSAGES.BOARDS.NOT_FOUND);
    const member =
      board.ownerId === user.id
        ? null
        : await database.query.boardMembers.findFirst({
            where: and(
              eq(boardMembers.boardId, boardId),
              eq(boardMembers.userId, user.id),
            ),
          });
    const role: BoardRole | null =
      board.ownerId === user.id ? 'OWNER' : (member?.role ?? null);
    if (!role) throw new NotFoundException(MESSAGES.BOARDS.NOT_FOUND);
    if (minimum === 'EDITOR') {
      const override =
        role === 'OWNER'
          ? null
          : await database.query.boardMemberPermissionOverrides.findFirst({
              columns: { allowed: true },
              where: and(
                eq(boardMemberPermissionOverrides.boardId, boardId),
                eq(boardMemberPermissionOverrides.userId, user.id),
                eq(
                  boardMemberPermissionOverrides.permission,
                  'EDIT_BOARD_CONTENT',
                ),
              ),
            });
      const canEdit =
        role === 'OWNER' || (override?.allowed ?? role === 'EDITOR');
      if (!canEdit) {
        throw new ForbiddenException(MESSAGES.BOARDS.NEED_EDITOR_ACCESS);
      }
      this.assertBoardEditable(board);
    }
    if (minimum === 'OWNER') this.assertIsOwner(role);
    return { board, role };
  }

  private async unscheduledSection(tx: BoardTransaction, boardId: string) {
    const section = await tx.query.boardSections.findFirst({
      where: and(
        eq(boardSections.boardId, boardId),
        eq(boardSections.isUnscheduled, true),
      ),
    });
    if (section) return section;
    const [created] = await tx
      .insert(boardSections)
      .values({
        boardId,
        title: MESSAGES.BOARDS.UNSCHEDULED_TITLE,
        isUnscheduled: true,
        position: 100_001,
      })
      .returning();
    return created;
  }

  /** Feed version bump — invalidates cached explore feeds (architecture.md §5.5). */
  async bumpFeedVersion(): Promise<void> {
    await this.redis.incr('v:feed:explore').catch(() => undefined);
  }

  // ── Boards CRUD ───────────────────────────────────────────

  async create(user: AuthUser, dto: CreateBoardDto) {
    if (dto.boardType === 'FREEFORM') {
      throw new BadRequestException(MESSAGES.BOARDS.FREEFORM_COMING_SOON);
    }
    await this.requireCategory(dto.categoryId);
    this.assertTripDates(dto.startDate, dto.endDate);
    if (
      !validTripClocks(dto.startDate, dto.endDate, dto.startTime, dto.endTime)
    ) {
      throw new BadRequestException(MESSAGES.BOARDS.INVALID_TRIP_CLOCKS);
    }
    const dayCount = tripDateCount(dto.startDate, dto.endDate) ?? dto.dayCount;
    const memberIds = (dto.memberIds ?? []).filter((id) => id !== user.id);
    const board = await this.db.transaction(async (tx) => {
      if (memberIds.length) {
        const available = await tx
          .select({ id: users.id })
          .from(users)
          .where(and(inArray(users.id, memberIds), isNull(users.suspendedAt)));
        if (available.length !== memberIds.length)
          throw new BadRequestException(MESSAGES.BOARDS.INVALID_TRIP_MEMBERS);
      }
      const [created] = await tx
        .insert(boards)
        .values({
          ownerId: user.id,
          title: dto.title,
          description: dto.description,
          destination: dto.destination,
          boardType: dto.boardType ?? 'ITINERARY',
          experienceType: dto.experienceType ?? 'TRIP',
          activityPreferences: dto.activityPreferences ?? [],
          categoryId: dto.categoryId ?? null,
          visibility: dto.visibility ?? 'PUBLIC',
          startDate: dto.startDate ?? null,
          endDate: dto.endDate ?? null,
          startTime: dto.startTime ?? null,
          endTime: dto.endTime ?? null,
          ...(dto.currency ? { currency: dto.currency } : {}),
          reminderDays: dto.reminderDays ?? null,
          coverImageUrl: dto.coverImageUrl ?? null,
          coverCredit: dto.coverCredit ?? null,
          archivedAt: null,
        })
        .returning();
      await tx.insert(boardMembers).values([
        { boardId: created.id, userId: user.id, role: 'OWNER' },
        ...memberIds.map((userId) => ({
          boardId: created.id,
          userId,
          role: 'EDITOR' as const,
        })),
      ]);
      await addBoardChatMembers(tx, created, [user.id, ...memberIds]);
      if (
        dayCount &&
        (created.boardType === 'ITINERARY' ||
          (created.startDate && created.endDate))
      ) {
        await tx
          .insert(boardSections)
          .values(this.tripDays(created.id, 0, 0, dayCount));
      }
      return created;
    });

    if (board.visibility === 'PUBLIC') {
      await this.bumpFeedVersion();
    }
    return this.findOne(board.id, user);
  }

  private assertTripDates(start?: string | null, end?: string | null) {
    if (start && end && start.slice(0, 10) > end.slice(0, 10)) {
      throw new BadRequestException(MESSAGES.BOARDS.INVALID_TRIP_DATES);
    }
    if ((tripDateCount(start, end) ?? 0) > MAX_TRIP_DAYS) {
      throw new BadRequestException(MESSAGES.BOARDS.TOO_MANY_TRIP_DAYS);
    }
  }

  private tripDays(
    boardId: string,
    firstDay: number,
    firstPosition: number,
    count: number,
  ) {
    return Array.from({ length: count }, (_, index) => ({
      boardId,
      title: `Day ${firstDay + index + 1}`,
      position: firstPosition + index,
    }));
  }

  /** Boards the user owns, is a member of, or has saved. */
  async findMine(user: AuthUser) {
    const savedByViewer = this.db
      .select({ id: boardSaves.boardId })
      .from(boardSaves)
      .where(
        and(eq(boardSaves.boardId, boards.id), eq(boardSaves.userId, user.id)),
      );
    const rows = await this.db
      .select()
      .from(boards)
      .where(
        or(
          this.viewerMembership(user.id),
          and(this.publiclyVisible(), exists(savedByViewer)),
        ),
      )
      .orderBy(desc(boards.createdAt), desc(boards.id));
    return this.decorateBoards(rows, user);
  }

  /** Public + visible boards the user has saved (mobile "Saved" tab). */
  async findSaved(user: AuthUser) {
    const rows = await this.db
      .select({ board: boards })
      .from(boardSaves)
      .innerJoin(boards, eq(boards.id, boardSaves.boardId))
      .where(
        and(
          eq(boardSaves.userId, user.id),
          or(this.viewerMembership(user.id), this.publiclyVisible()),
        ),
      )
      .orderBy(desc(boardSaves.createdAt), desc(boards.id));
    return this.decorateBoards(
      rows.map(({ board }) => board),
      user,
    );
  }

  private publiclyVisible() {
    return and(eq(boards.visibility, 'PUBLIC'), isNull(boards.archivedAt));
  }

  private viewerMembership(userId: string) {
    const member = this.db
      .select({ id: boardMembers.boardId })
      .from(boardMembers)
      .where(
        and(
          eq(boardMembers.boardId, boards.id),
          eq(boardMembers.userId, userId),
        ),
      );
    return or(eq(boards.ownerId, userId), exists(member));
  }

  async findOne(boardId: string, viewer?: AuthUser) {
    const board = await this.db.query.boards.findFirst({
      where: eq(boards.id, boardId),
      with: {
        owner: { columns: { id: true, name: true, avatarUrl: true } },
        category: {
          columns: {
            id: true,
            name: true,
            slug: true,
            icon: true,
            color: true,
          },
        },
        sections: {
          orderBy: (s, { asc }) => [
            asc(s.isUnscheduled),
            asc(s.position),
            asc(s.id),
          ],
          with: {
            items: { orderBy: (i, { asc }) => [asc(i.position), asc(i.id)] },
          },
        },
      },
    });
    if (!board) {
      throw new NotFoundException(MESSAGES.BOARDS.NOT_FOUND);
    }

    const role = await this.getRole(boardId, viewer?.id);
    // Archived boards are retired from the public web: only the owner and
    // collaborators keep access, everyone else gets the same 404 as a private
    // board so an archived trip never leaks.
    if ((board.visibility === 'PRIVATE' || board.archivedAt) && !role) {
      throw new NotFoundException(MESSAGES.BOARDS.NOT_FOUND);
    }
    const editBoardContentOverride =
      role && role !== 'OWNER'
        ? ((
            await this.db.query.boardMemberPermissionOverrides.findFirst({
              columns: { allowed: true },
              where: and(
                eq(boardMemberPermissionOverrides.boardId, boardId),
                eq(boardMemberPermissionOverrides.userId, viewer!.id),
                eq(
                  boardMemberPermissionOverrides.permission,
                  'EDIT_BOARD_CONTENT',
                ),
              ),
            })
          )?.allowed ?? null)
        : null;
    const permissions = role
      ? {
          editBoardContent:
            role === 'OWNER' || (editBoardContentOverride ?? role === 'EDITOR'),
          editBoardContentOverride,
        }
      : null;

    const [memberCount, itemCount] = await Promise.all([
      this.countRows(boardMembers, boardId),
      this.countRows(boardItems, boardId),
    ]);
    const [likeCount, saveCount, liked, saved] = await Promise.all([
      this.countersService.likeCount(boardId),
      this.countersService.saveCount(boardId),
      viewer
        ? this.countersService.didUserLike(boardId, viewer.id)
        : Promise.resolve(false),
      viewer ? this.didUserSave(boardId, viewer.id) : Promise.resolve(false),
    ]);

    return {
      ...board,
      permissions,
      sections: role
        ? board.sections
        : board.sections.map((section) => ({
            ...section,
            notes: null,
            accommodation: null,
            items: section.items.map((item) => ({
              ...item,
              visit: item.visit
                ? { ...item.visit, notes: null, estimatedCostMinor: null }
                : null,
            })),
          })),
      role,
      memberCount,
      itemCount,
      likeCount,
      saveCount,
      liked,
      saved,
    };
  }

  async update(boardId: string, user: AuthUser, dto: UpdateBoardDto) {
    const { archived, dayCount, ...fields } = dto;
    await this.requireCategory(dto.categoryId);
    await this.db.transaction(async (tx) => {
      const { board: current, role } = await this.requireWorkspaceMember(
        boardId,
        user,
        'EDITOR',
        tx,
      );
      if (
        (archived !== undefined && archived !== Boolean(current.archivedAt)) ||
        (dto.visibility !== undefined &&
          dto.visibility !== current.visibility) ||
        (dto.boardType !== undefined && dto.boardType !== current.boardType) ||
        (dto.currency !== undefined && dto.currency !== current.currency)
      )
        this.assertIsOwner(role);
      const startDate =
        dto.startDate === undefined
          ? current.startDate
          : (dto.startDate?.slice(0, 10) ?? null);
      const endDate =
        dto.endDate === undefined
          ? current.endDate
          : (dto.endDate?.slice(0, 10) ?? null);
      this.assertTripDates(startDate, endDate);
      const startTime =
        dto.startTime === undefined
          ? startDate
            ? current.startTime
            : null
          : dto.startTime;
      const endTime =
        dto.endTime === undefined
          ? endDate
            ? current.endTime
            : null
          : dto.endTime;
      if (!validTripClocks(startDate, endDate, startTime, endTime)) {
        throw new BadRequestException(MESSAGES.BOARDS.INVALID_TRIP_CLOCKS);
      }
      await tx
        .update(boards)
        .set({
          ...fields,
          startDate,
          endDate,
          startTime,
          endTime,
          ...(dto.coverImageUrl !== undefined && dto.coverCredit === undefined
            ? { coverCredit: null }
            : {}),
          ...(archived !== undefined
            ? { archivedAt: archived ? new Date() : null }
            : {}),
          updatedAt: new Date(),
        })
        .where(eq(boards.id, boardId));
      if (dto.visibility === 'PRIVATE' || archived) {
        await tx
          .delete(boardItineraryShares)
          .where(eq(boardItineraryShares.boardId, boardId));
      }
      if (
        startDate !== current.startDate ||
        endDate !== current.endDate ||
        (dayCount !== undefined && !tripDateCount(startDate, endDate))
      ) {
        await this.resizeTripDays(
          tx,
          boardId,
          startDate,
          tripDateCount(startDate, endDate) ?? dayCount,
        );
      }
    });

    await this.bumpFeedVersion();
    return this.findOne(boardId, user);
  }

  private async resizeTripDays(
    tx: BoardTransaction,
    boardId: string,
    start: string | null,
    count?: number,
  ) {
    const days = await tx.query.boardSections.findMany({
      where: and(
        eq(boardSections.boardId, boardId),
        eq(boardSections.isUnscheduled, false),
      ),
      orderBy: [asc(boardSections.position), asc(boardSections.id)],
    });
    if (count !== undefined && count < days.length) {
      const removedDays = days.splice(count);
      const unscheduled = await this.unscheduledSection(tx, boardId);
      const notes = removedDays.flatMap((day) =>
        day.notes || day.accommodation
          ? [
              [day.title, day.notes, day.accommodation]
                .filter(Boolean)
                .join('\n'),
            ]
          : [],
      );
      if (notes.length > 0) {
        await tx
          .update(boardSections)
          .set({
            notes: [unscheduled.notes, ...notes].filter(Boolean).join('\n\n'),
          })
          .where(eq(boardSections.id, unscheduled.id));
      }
      const [last] = await tx
        .select({
          position: sql<number>`coalesce(max(${boardItems.position}), -1)`,
        })
        .from(boardItems)
        .where(eq(boardItems.sectionId, unscheduled.id));
      let position = Number(last.position) + 1;
      for (const day of removedDays) {
        const items = await tx.query.boardItems.findMany({
          where: eq(boardItems.sectionId, day.id),
          orderBy: [asc(boardItems.position), asc(boardItems.id)],
        });
        for (const item of items) {
          await tx
            .update(boardItems)
            .set({
              sectionId: unscheduled.id,
              position: position++,
              date: null,
            })
            .where(eq(boardItems.id, item.id));
        }
      }
      await tx.delete(boardSections).where(
        inArray(
          boardSections.id,
          removedDays.map(({ id }) => id),
        ),
      );
    }
    if (count !== undefined && count > days.length) {
      await tx
        .insert(boardSections)
        .values(
          this.tripDays(
            boardId,
            days.length,
            (days.at(-1)?.position ?? -1) + 1,
            count - days.length,
          ),
        );
    }
    if (start) {
      for (const [index, day] of days.entries()) {
        const date = tripDateAt(start, index);
        await tx
          .update(boardItems)
          .set({ date })
          .where(eq(boardItems.sectionId, day.id));
      }
    }
  }

  async remove(boardId: string, user: AuthUser) {
    const affected = await this.db.transaction(async (tx) => {
      const { board } = await this.requireWorkspaceMember(
        boardId,
        user,
        'OWNER',
        tx,
      );
      const members = await tx
        .select({ userId: boardMembers.userId })
        .from(boardMembers)
        .where(eq(boardMembers.boardId, boardId));
      await tx.delete(boards).where(eq(boards.id, boardId));
      return [
        ...new Set([board.ownerId, ...members.map(({ userId }) => userId)]),
      ];
    });
    await this.bumpFeedVersion();
    return { deleted: true, affected };
  }

  async complete(boardId: string, user: AuthUser) {
    return this.db.transaction(async (tx) => {
      const { board } = await this.requireWorkspaceMember(
        boardId,
        user,
        'OWNER',
        tx,
      );
      if (board.completedAt)
        return { completedAt: board.completedAt, recipients: [] };
      const completedAt = new Date();
      await tx
        .update(boards)
        .set({ completedAt, updatedAt: completedAt })
        .where(eq(boards.id, boardId));
      await tx
        .delete(boardInvitations)
        .where(
          and(
            eq(boardInvitations.boardId, boardId),
            isNull(boardInvitations.acceptedAt),
          ),
        );
      const cancelled = await tx
        .delete(collaborationInvitations)
        .where(eq(collaborationInvitations.boardId, boardId))
        .returning({ recipientId: collaborationInvitations.recipientId });
      return {
        completedAt,
        recipients: cancelled.map(({ recipientId }) => recipientId),
      };
    });
  }

  /**
   * Duplicate a public board into a new board owned by the caller (Pinterest-
   * style "save a copy"). Sections and items are cloned in order; likes,
   * saves, members, and comments are NOT copied — the copy starts clean and
   * private so the owner can edit before sharing. The original is untouched.
   */
  async copyBoard(boardId: string, user: AuthUser) {
    const source = await this.db.query.boards.findFirst({
      where: eq(boards.id, boardId),
      with: {
        sections: {
          orderBy: (s, { asc }) => [asc(s.position)],
          with: { items: { orderBy: (i, { asc }) => [asc(i.position)] } },
        },
      },
    });
    if (!source) {
      throw new NotFoundException(MESSAGES.BOARDS.NOT_FOUND);
    }
    const isMember = await this.getRole(boardId, user.id);
    if (!isMember && (source.visibility !== 'PUBLIC' || source.archivedAt)) {
      throw new ForbiddenException(MESSAGES.BOARDS.COPY_SOURCE_NOT_PUBLIC);
    }
    // A block is symmetric: neither account may reuse the other's public
    // board once either side has blocked the other. Report it as missing so
    // the copy cannot be used to confirm a block.
    if (
      !isMember &&
      (await this.blocks.isBlockedEither(user.id, source.ownerId))
    ) {
      throw new NotFoundException(MESSAGES.BOARDS.NOT_FOUND);
    }

    const copy = await this.db.transaction(async (tx) => {
      const [created] = await tx
        .insert(boards)
        .values({
          ownerId: user.id,
          title: source.title,
          description: source.description,
          destination: source.destination,
          boardType: source.boardType,
          experienceType: source.experienceType,
          activityPreferences: source.activityPreferences,
          categoryId: source.categoryId,
          // Private by default: the copier edits first, then publishes.
          visibility: 'PRIVATE',
          startDate: source.startDate,
          endDate: source.endDate,
          startTime: source.startTime,
          endTime: source.endTime,
          currency: source.currency,
          reminderDays: source.reminderDays,
          coverCredit: source.coverCredit,
          coverImageUrl: source.coverImageUrl,
        })
        .returning();
      await tx
        .insert(boardMembers)
        .values({ boardId: created.id, userId: user.id, role: 'OWNER' });
      await addBoardChatMembers(tx, created, [user.id]);

      for (const section of source.sections) {
        const [copiedSection] = await tx
          .insert(boardSections)
          .values({
            boardId: created.id,
            title: section.title,
            position: section.position,
            color: section.color,
            isUnscheduled: section.isUnscheduled,
            notes: isMember ? section.notes : null,
            accommodation: isMember ? section.accommodation : null,
            canvasX: section.canvasX,
            canvasY: section.canvasY,
            canvasW: section.canvasW,
            canvasH: section.canvasH,
          })
          .returning();
        if (section.items.length > 0) {
          await tx.insert(boardItems).values(
            section.items.map((item) => ({
              boardId: created.id,
              sectionId: copiedSection.id,
              type: item.type,
              placeId: item.placeId,
              placeCategory: item.placeCategory,
              title: item.title,
              description: item.description,
              imageUrl: item.imageUrl,
              url: item.url,
              position: item.position,
              lat: item.lat,
              lng: item.lng,
              date: item.date,
              startTime: item.startTime,
              visit:
                isMember || !item.visit
                  ? item.visit
                  : { ...item.visit, notes: null, estimatedCostMinor: null },
              metadata: item.metadata,
              canvasX: item.canvasX,
              canvasY: item.canvasY,
              canvasW: item.canvasW,
              canvasH: item.canvasH,
              rotation: item.rotation,
              zIndex: item.zIndex,
            })),
          );
        }
      }
      return created;
    });

    return this.findOne(copy.id, user);
  }

  /**
   * Saves a stop from any board the viewer can see into one of their own
   * boards (features.md §4 — "Save an individual item into one of my boards").
   *
   * The stop is copied, not moved: the original board keeps it. The viewer
   * needs edit access to the destination board.
   */
  async saveItemToBoard(
    itemId: string,
    user: AuthUser,
    dto: SaveItemToBoardDto,
  ) {
    const source = await this.requireItem(itemId);

    // The source board must be visible to the viewer (public, or one they
    // are a member of) — a private board's stops never leak.
    const sourceRole = await this.getRole(source.boardId, user.id);
    if (!sourceRole) {
      const sourceBoard = await this.db.query.boards.findFirst({
        where: eq(boards.id, source.boardId),
      });
      if (
        !sourceBoard ||
        sourceBoard.visibility !== 'PUBLIC' ||
        sourceBoard.archivedAt
      ) {
        throw new ForbiddenException(MESSAGES.BOARDS.COPY_SOURCE_NOT_PUBLIC);
      }
    }

    return this.db.transaction(async (tx) => {
      const { board: target } = await this.requireWorkspaceMember(
        dto.boardId,
        user,
        'EDITOR',
        tx,
      );
      // Destination section: the requested one, else the board's first.
      let sectionId = dto.sectionId;
      if (sectionId) {
        const section = await tx.query.boardSections.findFirst({
          where: eq(boardSections.id, sectionId),
        });
        if (!section || section.boardId !== dto.boardId) {
          throw new BadRequestException(MESSAGES.BOARDS.SECTION_NOT_IN_BOARD);
        }
      } else {
        const section = await tx.query.boardSections.findFirst({
          where: eq(boardSections.boardId, dto.boardId),
        });
        if (!section) {
          const [created] = await tx
            .insert(boardSections)
            .values({
              boardId: dto.boardId,
              title: target?.boardType === 'ITINERARY' ? 'Day 1' : 'Saved',
              position: 0,
            })
            .returning();
          sectionId = created.id;
        } else {
          sectionId = section.id;
        }
      }

      // Append after the existing stops of the destination day.
      const siblings = await tx
        .select({ id: boardItems.id })
        .from(boardItems)
        .where(
          and(
            eq(boardItems.boardId, dto.boardId),
            eq(boardItems.sectionId, sectionId),
          ),
        );

      const [created] = await tx
        .insert(boardItems)
        .values({
          boardId: dto.boardId,
          sectionId,
          type: source.type,
          placeId: source.placeId,
          placeCategory: source.placeCategory,
          title: source.title,
          description: source.description,
          imageUrl: source.imageUrl,
          url: source.url,
          position: siblings.length,
          lat: source.lat,
          lng: source.lng,
          date: source.date,
          startTime: source.startTime,
          visit:
            sourceRole || !source.visit
              ? source.visit
              : { ...source.visit, notes: null, estimatedCostMinor: null },
          metadata: source.metadata,
        })
        .returning();

      return created;
    });
  }

  // ── Sections ──────────────────────────────────────────────

  async createSection(boardId: string, user: AuthUser, dto: CreateSectionDto) {
    return this.db.transaction(async (tx) => {
      const { board } = await this.requireWorkspaceMember(
        boardId,
        user,
        'EDITOR',
        tx,
      );
      const siblings = await tx
        .select({ id: boardSections.id, position: boardSections.position })
        .from(boardSections)
        .where(
          and(
            eq(boardSections.boardId, boardId),
            eq(boardSections.isUnscheduled, false),
          ),
        )
        .orderBy(
          asc(boardSections.position),
          asc(boardSections.createdAt),
          asc(boardSections.id),
        )
        .for('update');
      const at = Math.min(dto.position ?? siblings.length, siblings.length);
      if (siblings.length >= MAX_TRIP_DAYS)
        throw new BadRequestException(MESSAGES.BOARDS.TOO_MANY_TRIP_DAYS);

      for (const [index, sibling] of siblings.entries()) {
        const position = index < at ? index : index + 1;
        if (position !== sibling.position) {
          await tx
            .update(boardSections)
            .set({ position })
            .where(eq(boardSections.id, sibling.id));
        }
      }

      const [section] = await tx
        .insert(boardSections)
        .values({
          boardId,
          title: dto.title,
          position: at,
          color: dto.color || null,
        })
        .returning();
      const date = tripDateAt(board.startDate, siblings.length);
      if (
        board.boardType === 'ITINERARY' &&
        board.endDate &&
        date &&
        date > board.endDate
      ) {
        await tx
          .update(boards)
          .set({ endDate: date, updatedAt: new Date() })
          .where(eq(boards.id, boardId));
      }
      return section;
    });
  }

  /**
   * Duplicates a day (section) together with all of its stops
   * (EDITOR_V2_PLAN.md Phase 4.2 — copy a day).
   *
   * The copy is inserted right after the source so the plan keeps its shape,
   * and every following day shifts down by one. Canvas geometry is copied too,
   * so a duplicated day keeps its layout on the canvas.
   */
  async duplicateSection(boardId: string, sectionId: string, user: AuthUser) {
    return this.db.transaction(async (tx) => {
      await this.requireWorkspaceMember(boardId, user, 'EDITOR', tx);
      const source = await this.requireSection(sectionId, tx);
      if (source.boardId !== boardId) {
        throw new BadRequestException(MESSAGES.BOARDS.SECTION_NOT_IN_BOARD);
      }
      if (source.isUnscheduled)
        throw new BadRequestException(MESSAGES.BOARDS.UNSCHEDULED_SECTION);

      const items = await tx
        .select()
        .from(boardItems)
        .where(eq(boardItems.sectionId, sectionId))
        .orderBy(asc(boardItems.position));

      // Shift every day after the source one step down.
      await tx
        .update(boardSections)
        .set({ position: sql`${boardSections.position} + 1` })
        .where(
          and(
            eq(boardSections.boardId, boardId),
            eq(boardSections.isUnscheduled, false),
            gt(boardSections.position, source.position),
          ),
        );

      const [created] = await tx
        .insert(boardSections)
        .values({
          boardId,
          title: source.title,
          position: source.position + 1,
          color: source.color,
          notes: source.notes,
          accommodation: source.accommodation,
        })
        .returning();

      if (items.length > 0) {
        await tx.insert(boardItems).values(
          items.map((item) => ({
            boardId,
            sectionId: created.id,
            type: item.type,
            placeId: item.placeId,
            placeCategory: item.placeCategory,
            title: item.title,
            description: item.description,
            imageUrl: item.imageUrl,
            url: item.url,
            position: item.position,
            lat: item.lat,
            lng: item.lng,
            date: item.date,
            startTime: item.startTime,
            visit: item.visit,
            metadata: item.metadata,
            canvasX: item.canvasX,
            canvasY: item.canvasY,
            canvasW: item.canvasW,
            canvasH: item.canvasH,
            rotation: item.rotation,
            zIndex: item.zIndex,
          })),
        );
      }

      return { ...created, itemCount: items.length };
    });
  }

  /**
   * Copies a day (section) with all of its stops into another board
   * (EDITOR_V2_PLAN.md Phase 4.2 — "move/copy a day to another board").
   *
   * The copy is non-destructive: the source board keeps the day. The viewer
   * needs edit access to the destination board and at least read access to
   * the source board.
   */
  async copySectionToBoard(
    boardId: string,
    sectionId: string,
    user: AuthUser,
    dto: CopySectionToBoardDto,
  ) {
    const source = await this.requireSection(sectionId);
    if (source.boardId !== boardId) {
      throw new BadRequestException(MESSAGES.BOARDS.SECTION_NOT_IN_BOARD);
    }

    // The source day must be visible to the viewer (public, or one they are
    // a member of) — a private board's days never leak.
    const sourceRole = await this.getRole(boardId, user.id);
    if (!sourceRole) {
      const sourceBoard = await this.db.query.boards.findFirst({
        where: eq(boards.id, boardId),
      });
      if (
        !sourceBoard ||
        sourceBoard.visibility !== 'PUBLIC' ||
        sourceBoard.archivedAt
      ) {
        throw new ForbiddenException(MESSAGES.BOARDS.COPY_SOURCE_NOT_PUBLIC);
      }
    }

    return this.db.transaction(async (tx) => {
      await this.requireWorkspaceMember(dto.boardId, user, 'EDITOR', tx);
      const items = await tx
        .select()
        .from(boardItems)
        .where(eq(boardItems.sectionId, sectionId))
        .orderBy(asc(boardItems.position));
      const last = await tx
        .select({ position: boardSections.position })
        .from(boardSections)
        .where(
          and(
            eq(boardSections.boardId, dto.boardId),
            eq(boardSections.isUnscheduled, false),
          ),
        )
        .orderBy(desc(boardSections.position))
        .limit(1);

      const [created] = await tx
        .insert(boardSections)
        .values({
          boardId: dto.boardId,
          title: dto.title?.trim() || source.title,
          position: (last[0]?.position ?? -1) + 1,
          color: source.color,
          notes: sourceRole ? source.notes : null,
          accommodation: sourceRole ? source.accommodation : null,
        })
        .returning();

      if (items.length > 0) {
        await tx.insert(boardItems).values(
          items.map((item) => ({
            boardId: dto.boardId,
            sectionId: created.id,
            type: item.type,
            placeId: item.placeId,
            placeCategory: item.placeCategory,
            title: item.title,
            description: item.description,
            imageUrl: item.imageUrl,
            url: item.url,
            position: item.position,
            lat: item.lat,
            lng: item.lng,
            date: item.date,
            startTime: item.startTime,
            visit:
              sourceRole || !item.visit
                ? item.visit
                : { ...item.visit, notes: null, estimatedCostMinor: null },
            metadata: item.metadata,
            canvasX: item.canvasX,
            canvasY: item.canvasY,
            canvasW: item.canvasW,
            canvasH: item.canvasH,
            rotation: item.rotation,
            zIndex: item.zIndex,
          })),
        );
      }

      return { ...created, itemCount: items.length };
    });
  }

  async updateSection(
    sectionId: string,
    user: AuthUser,
    dto: UpdateSectionDto,
  ) {
    const section = await this.requireSection(sectionId);
    return this.db.transaction(async (tx) => {
      await this.requireWorkspaceMember(section.boardId, user, 'EDITOR', tx);
      const [updated] = await tx
        .update(boardSections)
        .set({
          ...dto,
          // An empty colour string is the client's "no tint" — store null.
          ...(dto.color !== undefined ? { color: dto.color || null } : {}),
        })
        .where(eq(boardSections.id, sectionId))
        .returning();
      if (!updated)
        throw new NotFoundException(MESSAGES.BOARDS.SECTION_NOT_FOUND);
      return updated;
    });
  }

  /**
   * Moves/resizes a day frame on the canvas. The route is board-scoped so a
   * section id can never be aimed at another board's frame.
   */
  async updateSectionFrame(
    boardId: string,
    sectionId: string,
    user: AuthUser,
    dto: SectionFrameBodyDto,
  ) {
    return this.db.transaction(async (tx) => {
      await this.requireWorkspaceMember(boardId, user, 'EDITOR', tx);
      const section = await this.requireSection(sectionId, tx);
      if (section.boardId !== boardId) {
        throw new BadRequestException(MESSAGES.BOARDS.SECTION_NOT_IN_BOARD);
      }
      if (
        dto.canvasX === undefined &&
        dto.canvasY === undefined &&
        dto.canvasW === undefined &&
        dto.canvasH === undefined
      ) {
        throw new BadRequestException(MESSAGES.BOARDS.EMPTY_FRAME);
      }
      const [updated] = await tx
        .update(boardSections)
        .set(dto)
        .where(eq(boardSections.id, sectionId))
        .returning();
      return updated;
    });
  }

  /**
   * Batch canvas geometry (EDITOR_V2_PLAN.md §3.2). One transaction for every
   * node a gesture touched; foreign ids are rejected before anything is written
   * so a bad batch cannot half-apply.
   */
  async updateCanvasNodes(
    boardId: string,
    user: AuthUser,
    dto: UpdateCanvasNodesDto,
  ) {
    const ids = dto.nodes.map((node) => node.id);
    return this.db.transaction(async (tx) => {
      await this.requireWorkspaceMember(boardId, user, 'EDITOR', tx);
      if (
        dto.nodes.some(({ x, y, w, h, rotation, zIndex }) =>
          [x, y, w, h, rotation, zIndex].every((value) => value === undefined),
        )
      )
        throw new BadRequestException(MESSAGES.BOARDS.EMPTY_CANVAS_PATCH);
      const current = await tx
        .select({
          id: boardItems.id,
          x: boardItems.canvasX,
          y: boardItems.canvasY,
        })
        .from(boardItems)
        .where(
          and(eq(boardItems.boardId, boardId), inArray(boardItems.id, ids)),
        )
        .orderBy(asc(boardItems.id))
        .for('update');
      if (current.length !== ids.length)
        throw new BadRequestException(MESSAGES.BOARDS.ITEM_NOT_IN_BOARD);
      const byId = new Map(current.map((row) => [row.id, row]));
      const stale = dto.nodes.some(({ id, expectedX, expectedY }) => {
        const row = byId.get(id);
        return (
          (expectedX !== undefined && row?.x !== expectedX) ||
          (expectedY !== undefined && row?.y !== expectedY)
        );
      });
      if (stale) throw new ConflictException(MESSAGES.BOARDS.CANVAS_CONFLICT);
      const updated: schema.BoardItem[] = [];
      for (const node of dto.nodes) {
        const [row] = await tx
          .update(boardItems)
          .set({
            ...(node.x !== undefined ? { canvasX: node.x } : {}),
            ...(node.y !== undefined ? { canvasY: node.y } : {}),
            ...(node.w !== undefined ? { canvasW: node.w } : {}),
            ...(node.h !== undefined ? { canvasH: node.h } : {}),
            ...(node.rotation !== undefined ? { rotation: node.rotation } : {}),
            ...(node.zIndex !== undefined ? { zIndex: node.zIndex } : {}),
          })
          .where(eq(boardItems.id, node.id))
          .returning();
        if (!row) throw new ConflictException(MESSAGES.BOARDS.CANVAS_CONFLICT);
        updated.push(row);
      }
      return updated;
    });
  }

  async removeSection(
    sectionId: string,
    user: AuthUser,
  ): Promise<{ deleted: boolean }> {
    const section = await this.requireSection(sectionId);
    return this.db.transaction(async (tx) => {
      await this.requireWorkspaceMember(section.boardId, user, 'EDITOR', tx);
      if (section.isUnscheduled)
        throw new BadRequestException(MESSAGES.BOARDS.UNSCHEDULED_SECTION);
      await tx.delete(boardSections).where(eq(boardSections.id, sectionId));
      return { deleted: true };
    });
  }

  // ── Items ─────────────────────────────────────────────────

  async createItem(boardId: string, user: AuthUser, dto: CreateItemDto) {
    return this.db.transaction(async (tx) => {
      const { board } = await this.requireWorkspaceMember(
        boardId,
        user,
        'EDITOR',
        tx,
      );
      const sections = await tx.query.boardSections.findMany({
        where: eq(boardSections.boardId, boardId),
        orderBy: [
          asc(boardSections.isUnscheduled),
          asc(boardSections.position),
          asc(boardSections.id),
        ],
      });
      const section =
        dto.sectionId === null
          ? await this.unscheduledSection(tx, boardId)
          : sections.find(({ id }) => id === dto.sectionId);
      if (!section)
        throw new BadRequestException(MESSAGES.BOARDS.SECTION_NOT_IN_BOARD);
      const [slot] = await tx
        .select({
          lastPosition: sql<number>`coalesce(max(${boardItems.position}) filter (where ${boardItems.sectionId} = ${section.id}), -1)`,
          count: sql<number>`count(*)`,
        })
        .from(boardItems)
        .where(eq(boardItems.boardId, boardId));
      const destination = isDestination(dto);
      const position = defaultTravelPosition(Number(slot.count));
      const [item] = await tx
        .insert(boardItems)
        .values({
          boardId,
          sectionId: section.id,
          type: dto.type,
          title: dto.title,
          description: dto.description ?? null,
          imageUrl: dto.imageUrl ?? null,
          url: dto.url ?? null,
          placeId: dto.placeId ?? null,
          placeCategory: dto.placeCategory ?? null,
          position: dto.position ?? Number(slot.lastPosition) + 1,
          lat: dto.lat ?? null,
          lng: dto.lng ?? null,
          date: section.isUnscheduled
            ? null
            : (dto.date ??
              tripDateAt(board.startDate, sections.indexOf(section))),
          canvasX:
            dto.canvasX ??
            (destination && board.boardType === 'ITINERARY'
              ? position.x
              : null),
          canvasY:
            dto.canvasY ??
            (destination && board.boardType === 'ITINERARY'
              ? position.y
              : null),
          startTime: dto.startTime ?? null,
          visit: destination ? (dto.visit ?? null) : null,
          // Only the fields owned by this block type survive normalization.
          metadata: normalizeMetadata(dto.type, dto.metadata),
        })
        .returning();
      return item;
    });
  }

  async updateItem(itemId: string, user: AuthUser, dto: UpdateItemDto) {
    const item = await this.requireItem(itemId);
    return this.db.transaction(async (tx) => {
      await this.requireWorkspaceMember(item.boardId, user, 'EDITOR', tx);
      const [updated] = await tx
        .update(boardItems)
        .set({
          ...dto,
          ...(dto.visit !== undefined && isDestination(item)
            ? {
                visit: sql`coalesce(${boardItems.visit}, '{}'::jsonb) || ${JSON.stringify(dto.visit ?? {})}::jsonb`,
              }
            : { visit: undefined }),
          // Metadata is normalized against the row's own type, never the body.
          ...(dto.metadata !== undefined
            ? { metadata: normalizeMetadata(item.type, dto.metadata) }
            : {}),
        })
        .where(eq(boardItems.id, itemId))
        .returning();
      if (!updated) throw new NotFoundException(MESSAGES.BOARDS.ITEM_NOT_FOUND);
      return updated;
    });
  }

  async removeItem(
    itemId: string,
    user: AuthUser,
  ): Promise<{ deleted: boolean }> {
    const item = await this.requireItem(itemId);
    return this.db.transaction(async (tx) => {
      await this.requireWorkspaceMember(item.boardId, user, 'EDITOR', tx);
      await tx.delete(boardItems).where(eq(boardItems.id, itemId));
      return { deleted: true };
    });
  }

  async bulkDeleteItems(boardId: string, user: AuthUser, itemIds: string[]) {
    return this.db.transaction(async (tx) => {
      await this.requireWorkspaceMember(boardId, user, 'EDITOR', tx);
      const rows = await tx
        .delete(boardItems)
        .where(
          and(eq(boardItems.boardId, boardId), inArray(boardItems.id, itemIds)),
        )
        .returning({ id: boardItems.id });
      return { deletedIds: rows.map((row) => row.id) };
    });
  }

  /**
   * Moves an item to any position in any section of the same board.
   *
   * Cross-day drags land here: both the source and target sections are
   * renumbered inside one transaction so positions never collide and the
   * ordered lists are gapless afterwards (features.md §2 "move item between
   * sections", promoted to Must by EDITOR_V2_PLAN.md).
   */
  async moveItem(user: AuthUser, itemId: string, dto: MoveItemDto) {
    const item = await this.requireItem(itemId);
    const boardId = item.boardId;
    return this.db.transaction(async (tx) => {
      const { board } = await this.requireWorkspaceMember(
        boardId,
        user,
        'EDITOR',
        tx,
      );
      const moving = await tx.query.boardItems.findFirst({
        where: eq(boardItems.id, itemId),
      });
      if (
        !moving ||
        (dto.expectedSectionId !== undefined &&
          moving.sectionId !== dto.expectedSectionId) ||
        (dto.expectedPosition !== undefined &&
          moving.position !== dto.expectedPosition)
      ) {
        throw new ConflictException(MESSAGES.BOARDS.WORKSPACE_CONFLICT);
      }
      const sections = await tx.query.boardSections.findMany({
        where: eq(boardSections.boardId, boardId),
        orderBy: [
          asc(boardSections.isUnscheduled),
          asc(boardSections.position),
          asc(boardSections.id),
        ],
      });
      const target =
        dto.sectionId === null
          ? await this.unscheduledSection(tx, boardId)
          : sections.find(({ id }) => id === dto.sectionId);
      if (!target)
        throw new BadRequestException(MESSAGES.BOARDS.SECTION_NOT_IN_BOARD);
      const siblings = await tx
        .select({
          id: boardItems.id,
          sectionId: boardItems.sectionId,
          position: boardItems.position,
        })
        .from(boardItems)
        .where(
          and(
            eq(boardItems.boardId, boardId),
            inArray(boardItems.sectionId, [
              ...new Set([moving.sectionId, target.id]),
            ]),
          ),
        )
        .orderBy(asc(boardItems.id))
        .for('update');
      const ordered = insertVisit(
        siblings.filter((row) => row.sectionId === target.id),
        moving,
        dto.beforeId,
        dto.position,
      );
      if (!ordered)
        throw new ConflictException(MESSAGES.BOARDS.WORKSPACE_CONFLICT);
      const position = ordered.findIndex((row) => row.id === itemId);
      const date = target.isUnscheduled
        ? null
        : tripDateAt(board.startDate, sections.indexOf(target));
      const [updated] = await tx
        .update(boardItems)
        .set({
          sectionId: target.id,
          position,
          date: target.id === moving.sectionId ? moving.date : date,
        })
        .where(eq(boardItems.id, itemId))
        .returning();
      if (!updated)
        throw new ConflictException(MESSAGES.BOARDS.WORKSPACE_CONFLICT);
      const source =
        moving.sectionId === target.id
          ? []
          : siblings
              .filter(
                (row) =>
                  row.sectionId === moving.sectionId && row.id !== itemId,
              )
              .sort(comparePosition)
              .map((row, index) => ({ ...row, position: index }));
      const previous = new Map(siblings.map((row) => [row.id, row.position]));
      for (const row of [...ordered, ...source]) {
        if (row.id !== itemId && previous.get(row.id) !== row.position) {
          await tx
            .update(boardItems)
            .set({ position: row.position })
            .where(eq(boardItems.id, row.id));
        }
      }
      return updated;
    });
  }

  /**
   * Bulk move/copy of stops (EDITOR_V2_PLAN.md Phase 4.4).
   *
   * One request relocates many stops at once: every affected day is renumbered
   * inside a single transaction, so the board never shows duplicated or
   * colliding positions — and collaborators get one broadcast instead of N.
   */
  async batchMoveItems(boardId: string, user: AuthUser, dto: BatchItemsDto) {
    return this.db.transaction(async (tx) => {
      await this.requireWorkspaceMember(boardId, user, 'EDITOR', tx);
      const moves = dto.moves ?? [];
      const copies = dto.copies ?? [];
      if (moves.length === 0 && copies.length === 0) {
        throw new BadRequestException(MESSAGES.BOARDS.BATCH_EMPTY);
      }

      const itemIds = [...moves, ...copies].map((entry) => entry.itemId);
      const sectionIds = [...moves, ...copies].map((entry) => entry.sectionId);

      // Everything must belong to this board — validated before any write.
      const rows = await tx
        .select({ id: boardItems.id, sectionId: boardItems.sectionId })
        .from(boardItems)
        .where(
          and(eq(boardItems.boardId, boardId), inArray(boardItems.id, itemIds)),
        );
      if (rows.length !== new Set(itemIds).size) {
        throw new BadRequestException(MESSAGES.BOARDS.ITEM_NOT_IN_BOARD);
      }
      const sections = await tx
        .select({ id: boardSections.id })
        .from(boardSections)
        .where(
          and(
            eq(boardSections.boardId, boardId),
            inArray(boardSections.id, sectionIds),
          ),
        );
      if (sections.length !== new Set(sectionIds).size) {
        throw new BadRequestException(MESSAGES.BOARDS.SECTION_NOT_IN_BOARD);
      }

      // Current order of every day on the board.
      const current = await tx
        .select({ id: boardItems.id, sectionId: boardItems.sectionId })
        .from(boardItems)
        .where(eq(boardItems.boardId, boardId))
        .orderBy(asc(boardItems.position));

      const lists = new Map<string, string[]>();
      for (const row of current) {
        const list = lists.get(row.sectionId) ?? [];
        list.push(row.id);
        lists.set(row.sectionId, list);
      }

      // Detach the moved stops from the days they are leaving.
      const sourceOf = new Map(rows.map((row) => [row.id, row.sectionId]));
      const affected = new Set<string>(sectionIds);
      for (const entry of moves) {
        const source = sourceOf.get(entry.itemId);
        if (!source) continue;
        affected.add(source);
        const list = lists.get(source);
        const index = list ? list.indexOf(entry.itemId) : -1;
        if (list && index >= 0) list.splice(index, 1);
      }

      // Re-insert them into the destination days.
      for (const entry of moves) {
        const list = lists.get(entry.sectionId) ?? [];
        lists.set(entry.sectionId, list);
        const index = Math.max(
          0,
          Math.min(entry.position ?? list.length, list.length),
        );
        list.splice(index, 0, entry.itemId);
      }

      // Copies: clone the source rows into the destination days.
      const copiedIds: string[] = [];
      if (copies.length > 0) {
        const sources = await tx
          .select()
          .from(boardItems)
          .where(
            inArray(
              boardItems.id,
              copies.map((entry) => entry.itemId),
            ),
          );
        for (const entry of copies) {
          const source = sources.find((row) => row.id === entry.itemId);
          if (!source) continue;
          const [inserted] = await tx
            .insert(boardItems)
            .values({
              boardId: source.boardId,
              sectionId: entry.sectionId,
              type: source.type,
              placeId: source.placeId,
              placeCategory: source.placeCategory,
              title: source.title,
              description: source.description,
              imageUrl: source.imageUrl,
              url: source.url,
              lat: source.lat,
              lng: source.lng,
              date: source.date,
              startTime: source.startTime,
              metadata: source.metadata,
              // A copy gets a fresh canvas slot instead of sitting on top of
              // the original card.
              canvasX: null,
              canvasY: null,
              canvasW: null,
              canvasH: null,
              rotation: source.rotation,
              zIndex: source.zIndex,
            })
            .returning({ id: boardItems.id });
          copiedIds.push(inserted.id);
          const list = lists.get(entry.sectionId) ?? [];
          lists.set(entry.sectionId, list);
          const index = Math.max(
            0,
            Math.min(entry.position ?? list.length, list.length),
          );
          list.splice(index, 0, inserted.id);
        }
      }

      // Persist the new section and the gapless positions of every touched day.
      for (const entry of moves) {
        await tx
          .update(boardItems)
          .set({ sectionId: entry.sectionId })
          .where(eq(boardItems.id, entry.itemId));
      }
      for (const sectionId of affected) {
        const list = lists.get(sectionId);
        if (!list) continue;
        for (const [position, itemId] of list.entries()) {
          await tx
            .update(boardItems)
            .set({ position })
            .where(eq(boardItems.id, itemId));
        }
      }

      return {
        moved: moves.map((entry) => entry.itemId),
        copied: copiedIds,
      };
    });
  }

  /** Reorders items within one section by replacing their position values. */
  async reorderItems(boardId: string, user: AuthUser, dto: ReorderItemsDto) {
    return this.db.transaction(async (tx) => {
      await this.requireWorkspaceMember(boardId, user, 'EDITOR', tx);
      const section = await tx.query.boardSections.findFirst({
        where: eq(boardSections.id, dto.sectionId),
      });
      if (!section || section.boardId !== boardId) {
        throw new BadRequestException(MESSAGES.BOARDS.SECTION_NOT_IN_BOARD);
      }

      const existing = await tx
        .select({ id: boardItems.id })
        .from(boardItems)
        .where(
          and(
            eq(boardItems.boardId, boardId),
            eq(boardItems.sectionId, dto.sectionId),
          ),
        );
      const validIds = new Set(existing.map((i) => i.id));
      if (
        dto.orderedItemIds.length !== existing.length ||
        dto.orderedItemIds.some((id) => !validIds.has(id))
      ) {
        throw new BadRequestException(MESSAGES.BOARDS.INVALID_REORDER);
      }

      for (const [index, id] of dto.orderedItemIds.entries()) {
        await tx
          .update(boardItems)
          .set({ position: index })
          .where(eq(boardItems.id, id));
      }
      return { reordered: true };
    });
  }

  /** Reorders sections by replacing their position values (drags across days). */
  async reorderSections(
    boardId: string,
    user: AuthUser,
    dto: ReorderSectionsDto,
  ) {
    return this.db.transaction(async (tx) => {
      await this.requireWorkspaceMember(boardId, user, 'EDITOR', tx);
      const existing = await tx
        .select({ id: boardSections.id })
        .from(boardSections)
        .where(eq(boardSections.boardId, boardId));
      const validIds = new Set(existing.map((s) => s.id));
      if (
        dto.orderedSectionIds.length !== existing.length ||
        dto.orderedSectionIds.some((id) => !validIds.has(id))
      ) {
        throw new BadRequestException(MESSAGES.BOARDS.INVALID_REORDER);
      }

      for (const [index, id] of dto.orderedSectionIds.entries()) {
        await tx
          .update(boardSections)
          .set({ position: index })
          .where(eq(boardSections.id, id));
      }
      return { reordered: true };
    });
  }

  // ── Members ───────────────────────────────────────────────

  async listMembers(
    boardId: string,
    user: AuthUser,
  ): Promise<BoardMemberRow[]> {
    const role = await this.getRole(boardId, user.id);
    if (!role) {
      throw new NotFoundException(MESSAGES.BOARDS.NOT_FOUND);
    }
    const rows = await this.db
      .select({
        userId: boardMembers.userId,
        role: boardMembers.role,
        editBoardContentOverride: boardMemberPermissionOverrides.allowed,
        name: users.name,
        email: users.email,
        avatarUrl: users.avatarUrl,
      })
      .from(boardMembers)
      .innerJoin(users, eq(boardMembers.userId, users.id))
      .leftJoin(
        boardMemberPermissionOverrides,
        and(
          eq(boardMemberPermissionOverrides.boardId, boardMembers.boardId),
          eq(boardMemberPermissionOverrides.userId, boardMembers.userId),
          eq(boardMemberPermissionOverrides.permission, 'EDIT_BOARD_CONTENT'),
        ),
      )
      .where(eq(boardMembers.boardId, boardId));
    return rows.map((r) => ({
      userId: r.userId,
      role: r.role,
      permissions: {
        editBoardContent:
          r.role === 'OWNER' ||
          (r.editBoardContentOverride ?? r.role === 'EDITOR'),
        editBoardContentOverride: r.editBoardContentOverride ?? null,
      },
      user: {
        id: r.userId,
        name: r.name,
        email: r.email,
        avatarUrl: r.avatarUrl,
      },
    }));
  }

  async addMember(boardId: string, user: AuthUser, dto: AddMemberDto) {
    return this.db.transaction(async (tx) => {
      const { board } = await this.requireWorkspaceMember(
        boardId,
        user,
        'OWNER',
        tx,
      );
      this.assertBoardEditable(board);
      const target = await tx.query.users.findFirst({
        columns: { id: true, email: true, name: true, avatarUrl: true },
        where: and(
          eq(users.email, dto.email.trim().toLowerCase()),
          isNull(users.suspendedAt),
        ),
      });
      if (!target)
        throw new NotFoundException(MESSAGES.BOARDS.USER_EMAIL_NOT_FOUND);
      if (target.id === board.ownerId)
        throw new BadRequestException(MESSAGES.BOARDS.ALREADY_OWNER);
      const role = dto.role ?? 'VIEWER';
      if (!(await this.joinBoard(tx, board, target.id, role))) {
        throw new ConflictException(MESSAGES.BOARDS.ALREADY_MEMBER);
      }
      return { member: { userId: target.id, role, user: target } };
    });
  }

  async joinBoard(
    tx: BoardTransaction,
    board: schema.Board,
    userId: string,
    role: InviteRole,
  ) {
    this.assertBoardEditable(board);
    const [membership] = await tx
      .insert(boardMembers)
      .values({ boardId: board.id, userId, role })
      .onConflictDoNothing()
      .returning({ userId: boardMembers.userId });
    await addBoardChatMembers(tx, board, [userId]);
    await tx
      .delete(collaborationInvitations)
      .where(
        and(
          eq(collaborationInvitations.boardId, board.id),
          eq(collaborationInvitations.recipientId, userId),
        ),
      );
    return Boolean(membership);
  }

  async updateMemberRole(
    boardId: string,
    targetUserId: string,
    user: AuthUser,
    dto: UpdateMemberRoleDto,
  ) {
    return this.db.transaction(async (tx) => {
      const { board } = await this.requireWorkspaceMember(
        boardId,
        user,
        'OWNER',
        tx,
      );
      this.assertBoardEditable(board);
      if (targetUserId === board.ownerId) {
        throw new BadRequestException(MESSAGES.BOARDS.CANNOT_CHANGE_OWNER_ROLE);
      }
      const where = and(
        eq(boardMembers.boardId, boardId),
        eq(boardMembers.userId, targetUserId),
      );
      const member = await tx.query.boardMembers.findFirst({ where });
      if (
        user.id !== board.ownerId &&
        (member?.role === 'OWNER' || dto.role === 'OWNER')
      ) {
        throw new ForbiddenException(MESSAGES.BOARDS.MANAGE_ADMINS);
      }
      await tx.update(boardMembers).set({ role: dto.role }).where(where);
      // A role change starts from that role's defaults rather than retaining
      // an override that may have been set for a different access level.
      await tx
        .delete(boardMemberPermissionOverrides)
        .where(
          and(
            eq(boardMemberPermissionOverrides.boardId, boardId),
            eq(boardMemberPermissionOverrides.userId, targetUserId),
          ),
        );
      return { updated: Boolean(member) };
    });
  }

  async updateMemberPermissions(
    boardId: string,
    targetUserId: string,
    user: AuthUser,
    editBoardContent: boolean | null,
  ) {
    return this.db.transaction(async (tx) => {
      const { board } = await this.requireWorkspaceMember(
        boardId,
        user,
        'OWNER',
        tx,
      );
      this.assertBoardEditable(board);
      if (targetUserId === board.ownerId) {
        throw new BadRequestException(MESSAGES.BOARDS.CANNOT_CHANGE_OWNER_ROLE);
      }
      const membership = await tx.query.boardMembers.findFirst({
        columns: { userId: true, role: true },
        where: and(
          eq(boardMembers.boardId, boardId),
          eq(boardMembers.userId, targetUserId),
        ),
      });
      if (!membership) {
        throw new NotFoundException(MESSAGES.BOARDS.MEMBER_NOT_FOUND);
      }
      if (membership.role === 'OWNER') {
        throw new BadRequestException(MESSAGES.BOARDS.CANNOT_CHANGE_OWNER_ROLE);
      }
      const where = and(
        eq(boardMemberPermissionOverrides.boardId, boardId),
        eq(boardMemberPermissionOverrides.userId, targetUserId),
        eq(boardMemberPermissionOverrides.permission, 'EDIT_BOARD_CONTENT'),
      );
      if (editBoardContent === null) {
        await tx.delete(boardMemberPermissionOverrides).where(where);
      } else {
        await tx
          .insert(boardMemberPermissionOverrides)
          .values({
            boardId,
            userId: targetUserId,
            permission: 'EDIT_BOARD_CONTENT',
            allowed: editBoardContent,
            updatedBy: user.id,
          })
          .onConflictDoUpdate({
            target: [
              boardMemberPermissionOverrides.boardId,
              boardMemberPermissionOverrides.userId,
              boardMemberPermissionOverrides.permission,
            ],
            set: {
              allowed: editBoardContent,
              updatedBy: user.id,
              updatedAt: new Date(),
            },
          });
      }
      const role = membership.role;
      const override = editBoardContent;
      return {
        permissions: {
          editBoardContent: override ?? role === 'EDITOR',
          editBoardContentOverride: override,
        },
      };
    });
  }

  async removeMember(boardId: string, targetUserId: string, user: AuthUser) {
    return this.db.transaction(async (tx) => {
      const { board } = await this.requireWorkspaceMember(
        boardId,
        user,
        'OWNER',
        tx,
      );
      this.assertBoardEditable(board);
      if (targetUserId === board.ownerId)
        throw new BadRequestException(MESSAGES.BOARDS.CANNOT_REMOVE_OWNER);
      const where = and(
        eq(boardMembers.boardId, boardId),
        eq(boardMembers.userId, targetUserId),
      );
      const member = await tx.query.boardMembers.findFirst({ where });
      if (user.id !== board.ownerId && member?.role === 'OWNER') {
        throw new ForbiddenException(MESSAGES.BOARDS.MANAGE_ADMINS);
      }
      await tx.delete(boardMembers).where(where);
      await tx
        .delete(boardMemberPermissionOverrides)
        .where(
          and(
            eq(boardMemberPermissionOverrides.boardId, boardId),
            eq(boardMemberPermissionOverrides.userId, targetUserId),
          ),
        );
      await tx.delete(conversationMembers).where(
        and(
          eq(conversationMembers.userId, targetUserId),
          inArray(
            conversationMembers.conversationId,
            tx
              .select({ id: conversations.id })
              .from(conversations)
              .where(
                and(
                  eq(conversations.boardId, boardId),
                  eq(conversations.type, 'BOARD'),
                ),
              ),
          ),
        ),
      );
      await tx
        .delete(collaborationInvitations)
        .where(
          and(
            eq(collaborationInvitations.boardId, boardId),
            eq(collaborationInvitations.recipientId, targetUserId),
          ),
        );
      const target = await tx.query.users.findFirst({
        columns: { email: true },
        where: eq(users.id, targetUserId),
      });
      if (target)
        await tx
          .delete(boardInvitations)
          .where(
            and(
              eq(boardInvitations.boardId, boardId),
              eq(boardInvitations.email, target.email.toLowerCase()),
              isNull(boardInvitations.acceptedAt),
            ),
          );
      return { removed: Boolean(member) };
    });
  }

  // ── Likes & saves (delegate to counters, verify access first) ──

  async toggleLike(boardId: string, user: AuthUser) {
    await this.requireVisibleBoard(boardId, user);
    const result = await this.countersService.toggleLike(boardId, user.id);
    if (result.likeCount === 0) {
      await this.redis.zrem('trending:boards', boardId).catch(() => undefined);
    }
    return result;
  }

  async toggleSave(boardId: string, user: AuthUser) {
    await this.requireVisibleBoard(boardId, user);
    return this.countersService.toggleSave(boardId, user.id);
  }

  private async didUserSave(boardId: string, userId: string): Promise<boolean> {
    const row = await this.db.query.boardSaves.findFirst({
      where: and(
        eq(boardSaves.boardId, boardId),
        eq(boardSaves.userId, userId),
      ),
    });
    return Boolean(row);
  }

  // ── Helpers ───────────────────────────────────────────────

  /** Validates an optional taxonomy reference; `null` clears it. */
  private async requireCategory(categoryId: string | null | undefined) {
    if (!categoryId) {
      return;
    }
    const category = await this.db.query.boardCategories.findFirst({
      columns: { id: true },
      where: and(
        eq(boardCategories.id, categoryId),
        eq(boardCategories.active, true),
      ),
    });
    if (!category) {
      throw new BadRequestException(MESSAGES.BOARD_TAXONOMY.INACTIVE);
    }
  }

  private async decorateBoards(list: schema.Board[], viewer?: AuthUser) {
    const ids = list.map((b) => b.id);
    const memberCounts = await this.groupCounts(boardMembers, ids);
    const itemCounts = await this.groupCounts(boardItems, ids);
    const likeCounts = await this.groupCounts(likes, ids);
    const categoryIds = [
      ...new Set(
        list
          .map((board) => board.categoryId)
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    const categories =
      categoryIds.length > 0
        ? await this.db.query.boardCategories.findMany({
            where: inArray(boardCategories.id, categoryIds),
          })
        : [];
    const categoryById = new Map(
      categories.map((category) => [category.id, category]),
    );

    // Batch role lookups: fetch all memberships for this user in one query,
    // then resolve owner from the board rows themselves.
    const roles = await this.batchRoles(ids, viewer?.id);
    const editOverrides = await this.batchEditOverrides(ids, viewer?.id);

    return list.map((board) => {
      const category = board.categoryId
        ? categoryById.get(board.categoryId)
        : undefined;
      return {
        ...board,
        category: category
          ? {
              id: category.id,
              name: category.name,
              slug: category.slug,
              icon: category.icon,
              color: category.color,
            }
          : null,
        role: roles.get(board.id) ?? null,
        permissions: roles.has(board.id)
          ? {
              editBoardContent:
                roles.get(board.id) === 'OWNER' ||
                (editOverrides.get(board.id) ??
                  roles.get(board.id) === 'EDITOR'),
              editBoardContentOverride: editOverrides.get(board.id) ?? null,
            }
          : null,
        memberCount: memberCounts.get(board.id) ?? 0,
        itemCount: itemCounts.get(board.id) ?? 0,
        likeCount: likeCounts.get(board.id) ?? 0,
      };
    });
  }

  /** Batch role resolution for a set of boards and a single viewer. */
  private async batchRoles(
    boardIds: string[],
    userId: string | undefined,
  ): Promise<Map<string, BoardRole>> {
    const result = new Map<string, BoardRole>();
    if (!userId || boardIds.length === 0) return result;

    // Owner check — already have the ownerId from the board rows, but we need
    // the boards to resolve it. Batch-fetch owners.
    const boardRows = await this.db
      .select({ id: boards.id, ownerId: boards.ownerId })
      .from(boards)
      .where(inArray(boards.id, boardIds));
    const ownerMap = new Map(boardRows.map((r) => [r.id, r.ownerId]));

    for (const id of boardIds) {
      if (ownerMap.get(id) === userId) {
        result.set(id, 'OWNER');
      }
    }

    // Member check — single query for all remaining boards.
    const remainingIds = boardIds.filter((id) => !result.has(id));
    if (remainingIds.length > 0) {
      const memberRows = await this.db
        .select({ boardId: boardMembers.boardId, role: boardMembers.role })
        .from(boardMembers)
        .where(
          and(
            inArray(boardMembers.boardId, remainingIds),
            eq(boardMembers.userId, userId),
          ),
        );
      for (const row of memberRows) {
        result.set(row.boardId, row.role);
      }
    }

    return result;
  }

  private async batchEditOverrides(
    boardIds: string[],
    userId: string | undefined,
  ): Promise<Map<string, boolean>> {
    if (!userId || boardIds.length === 0) return new Map();
    const rows = await this.db
      .select({
        boardId: boardMemberPermissionOverrides.boardId,
        allowed: boardMemberPermissionOverrides.allowed,
      })
      .from(boardMemberPermissionOverrides)
      .where(
        and(
          inArray(boardMemberPermissionOverrides.boardId, boardIds),
          eq(boardMemberPermissionOverrides.userId, userId),
          eq(boardMemberPermissionOverrides.permission, 'EDIT_BOARD_CONTENT'),
        ),
      );
    return new Map(rows.map(({ boardId, allowed }) => [boardId, allowed]));
  }

  private async countRows(
    table: typeof boardMembers | typeof boardItems,
    boardId: string,
  ): Promise<number> {
    const [row] = await this.db
      .select({ count: sql<number>`count(*)` })
      .from(table)
      .where(eq(table.boardId, boardId));
    return Number(row?.count ?? 0);
  }

  private async groupCounts(
    table: typeof boardMembers | typeof boardItems | typeof likes,
    boardIds: string[],
  ): Promise<Map<string, number>> {
    if (boardIds.length === 0) {
      return new Map();
    }
    const rows = await this.db
      .select({ boardId: table.boardId, count: sql<number>`count(*)` })
      .from(table)
      .where(inArray(table.boardId, boardIds))
      .groupBy(table.boardId);
    return new Map(rows.map((r) => [r.boardId, Number(r.count)]));
  }

  /** Throws SECTION_NOT_FOUND when missing — used by controller broadcasts too. */
  async requireSection(sectionId: string, tx?: BoardTransaction) {
    const section = await (tx ?? this.db).query.boardSections.findFirst({
      where: eq(boardSections.id, sectionId),
    });
    if (!section) {
      throw new NotFoundException(MESSAGES.BOARDS.SECTION_NOT_FOUND);
    }
    return section;
  }

  /** Throws ITEM_NOT_FOUND when missing — used by controller broadcasts too. */
  async requireItem(itemId: string) {
    const item = await this.db.query.boardItems.findFirst({
      where: eq(boardItems.id, itemId),
    });
    if (!item) {
      throw new NotFoundException(MESSAGES.BOARDS.ITEM_NOT_FOUND);
    }
    return item;
  }

  /** Public boards for everyone; private boards require a membership role. */
  async canView(boardId: string, userId?: string): Promise<boolean> {
    const role = await this.getRole(boardId, userId);
    const board = await this.db.query.boards.findFirst({
      columns: { visibility: true, archivedAt: true },
      where: eq(boards.id, boardId),
    });
    if (!board) {
      return false;
    }
    return (
      role !== null || (board.visibility === 'PUBLIC' && !board.archivedAt)
    );
  }

  private async requireVisibleBoard(boardId: string, user?: AuthUser) {
    if (!(await this.canView(boardId, user?.id))) {
      throw new NotFoundException(MESSAGES.BOARDS.NOT_FOUND);
    }
  }
}
