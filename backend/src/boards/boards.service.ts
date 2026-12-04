import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, desc, eq, gt, inArray, isNull, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { Redis } from '@upstash/redis';
import { PG_CONNECTION } from '../db/dbProvider';
import * as schema from '../db/schema';
import {
  boardCategories,
  boardItems,
  boardMembers,
  boards,
  boardSections,
  boardSaves,
  likes,
  users,
} from '../db/schema';
import { REDIS_CLIENT } from '../common/redis/redis.constants';
import { MESSAGES } from '../common/messages';
import { CountersService } from '../counters/counters.service';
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

export type BoardRole = 'OWNER' | 'EDITOR' | 'VIEWER';
const EDITOR_ROLES: BoardRole[] = ['OWNER', 'EDITOR'];

export interface BoardMemberRow {
  userId: string;
  role: BoardRole;
  user?: { id: string; name: string; email: string; avatarUrl: string | null };
}

@Injectable()
export class BoardsService {
  constructor(
    @Inject(PG_CONNECTION) private readonly db: NodePgDatabase<typeof schema>,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    private readonly countersService: CountersService,
  ) {}

  // ── Permission helpers ────────────────────────────────────

  private async getRole(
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

  private assertCanEdit(role: BoardRole | null): void {
    if (!role || !EDITOR_ROLES.includes(role)) {
      throw new ForbiddenException(MESSAGES.BOARDS.NEED_EDITOR_ACCESS);
    }
  }

  private assertIsOwner(role: BoardRole | null): void {
    if (role !== 'OWNER') {
      throw new ForbiddenException(MESSAGES.BOARDS.OWNER_ONLY);
    }
  }

  /** Feed version bump — invalidates cached explore feeds (architecture.md §5.5). */
  async bumpFeedVersion(): Promise<void> {
    await this.redis.incr('v:feed:explore').catch(() => undefined);
  }

  // ── Boards CRUD ───────────────────────────────────────────

  async create(user: AuthUser, dto: CreateBoardDto) {
    await this.requireCategory(dto.categoryId);
    this.assertTripDates(dto.startDate, dto.endDate);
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
          boardType: dto.boardType ?? 'FREEFORM',
          categoryId: dto.categoryId ?? null,
          visibility: dto.visibility ?? 'PUBLIC',
          startDate: dto.startDate ?? null,
          endDate: dto.endDate ?? null,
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
      if (created.boardType === 'ITINERARY' && dto.dayCount) {
        await tx
          .insert(boardSections)
          .values(this.tripDays(created.id, 0, 0, dto.dayCount));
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
    // Single UNION query instead of 3 separate queries (M3).
    const result = await this.db.execute<schema.Board>(sql`
      SELECT DISTINCT b.* FROM boards b
      WHERE b.owner_id = ${user.id}
      UNION
      SELECT DISTINCT b.* FROM board_members bm
      JOIN boards b ON b.id = bm.board_id
      WHERE bm.user_id = ${user.id}
      UNION
      SELECT DISTINCT b.* FROM board_saves bs
      JOIN boards b ON b.id = bs.board_id
      WHERE bs.user_id = ${user.id}
      ORDER BY created_at DESC
    `);

    return this.decorateBoards(result.rows, user);
  }

  /** Public + visible boards the user has saved (mobile "Saved" tab). */
  async findSaved(user: AuthUser) {
    const rows = await this.db
      .select({ board: boards })
      .from(boardSaves)
      .innerJoin(boards, eq(boards.id, boardSaves.boardId))
      .where(eq(boardSaves.userId, user.id))
      .orderBy(desc(boardSaves.createdAt));

    // Filter out private boards the user can no longer see (e.g. removed
    // as a member after saving) — same visibility contract as findOne.
    const visible: schema.Board[] = [];
    for (const { board } of rows) {
      if (
        board.visibility === 'PUBLIC' ||
        (await this.getRole(board.id, user.id)) !== null
      ) {
        visible.push(board);
      }
    }
    return this.decorateBoards(visible, user);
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
          orderBy: (s, { asc }) => [asc(s.position)],
          with: {
            items: { orderBy: (i, { asc }) => [asc(i.position)] },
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
    const role = await this.getRole(boardId, user.id);
    if (!role) {
      throw new NotFoundException(MESSAGES.BOARDS.NOT_FOUND);
    }
    this.assertCanEdit(role);
    await this.requireCategory(dto.categoryId);

    const { archived, dayCount, ...fields } = dto;
    if (dto.startDate !== undefined || dto.endDate !== undefined) {
      const current = await this.db.query.boards.findFirst({
        where: eq(boards.id, boardId),
        columns: { startDate: true, endDate: true },
      });
      this.assertTripDates(
        dto.startDate === undefined ? current?.startDate : dto.startDate,
        dto.endDate === undefined ? current?.endDate : dto.endDate,
      );
    }
    const values = {
      ...fields,
      ...(dto.coverImageUrl !== undefined && dto.coverCredit === undefined
        ? { coverCredit: null }
        : {}),
      ...(archived !== undefined
        ? { archivedAt: archived ? new Date() : null }
        : {}),
      updatedAt: new Date(),
    };
    if (dayCount === undefined) {
      await this.db.update(boards).set(values).where(eq(boards.id, boardId));
    } else {
      await this.db.transaction(async (tx) => {
        const [updated] = await tx
          .update(boards)
          .set(values)
          .where(eq(boards.id, boardId))
          .returning({ boardType: boards.boardType });
        if (updated?.boardType !== 'ITINERARY') return;
        const days = await tx
          .select({ position: boardSections.position })
          .from(boardSections)
          .where(eq(boardSections.boardId, boardId))
          .orderBy(asc(boardSections.position));
        if (dayCount < days.length)
          throw new BadRequestException(MESSAGES.BOARDS.TRIP_DAYS_MINIMUM);
        if (dayCount > days.length) {
          await tx
            .insert(boardSections)
            .values(
              this.tripDays(
                boardId,
                days.length,
                (days.at(-1)?.position ?? -1) + 1,
                dayCount - days.length,
              ),
            );
        }
      });
    }

    await this.bumpFeedVersion();
    return this.findOne(boardId, user);
  }

  async remove(boardId: string, user: AuthUser): Promise<{ deleted: boolean }> {
    const role = await this.getRole(boardId, user.id);
    if (!role) {
      throw new NotFoundException(MESSAGES.BOARDS.NOT_FOUND);
    }
    this.assertIsOwner(role);
    await this.db.delete(boards).where(eq(boards.id, boardId));
    await this.bumpFeedVersion();
    return { deleted: true };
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
    // Members can already edit the original — copying is for everyone else
    // who can see it, so the source must be public.
    const isMember = await this.getRole(boardId, user.id);
    if (!isMember && source.visibility !== 'PUBLIC') {
      throw new ForbiddenException(MESSAGES.BOARDS.COPY_SOURCE_NOT_PUBLIC);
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
          categoryId: source.categoryId,
          // Private by default: the copier edits first, then publishes.
          visibility: 'PRIVATE',
          startDate: source.startDate,
          endDate: source.endDate,
          currency: source.currency,
          reminderDays: source.reminderDays,
          coverCredit: source.coverCredit,
          coverImageUrl: source.coverImageUrl,
        })
        .returning();
      await tx
        .insert(boardMembers)
        .values({ boardId: created.id, userId: user.id, role: 'OWNER' });

      for (const section of source.sections) {
        const [copiedSection] = await tx
          .insert(boardSections)
          .values({
            boardId: created.id,
            title: section.title,
            position: section.position,
            color: section.color,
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
      if (!sourceBoard || sourceBoard.visibility !== 'PUBLIC') {
        throw new ForbiddenException(MESSAGES.BOARDS.COPY_SOURCE_NOT_PUBLIC);
      }
    }

    // The destination board must be editable by the viewer.
    const targetRole = await this.getRole(dto.boardId, user.id);
    this.assertCanEdit(targetRole);

    // Destination section: the requested one, else the board's first.
    let sectionId = dto.sectionId;
    if (sectionId) {
      const section = await this.db.query.boardSections.findFirst({
        where: eq(boardSections.id, sectionId),
      });
      if (!section || section.boardId !== dto.boardId) {
        throw new BadRequestException(MESSAGES.BOARDS.SECTION_NOT_IN_BOARD);
      }
    } else {
      const section = await this.db.query.boardSections.findFirst({
        where: eq(boardSections.boardId, dto.boardId),
      });
      if (!section) {
        const target = await this.db.query.boards.findFirst({
          where: eq(boards.id, dto.boardId),
        });
        const [created] = await this.db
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
    const siblings = await this.db
      .select({ id: boardItems.id })
      .from(boardItems)
      .where(
        and(
          eq(boardItems.boardId, dto.boardId),
          eq(boardItems.sectionId, sectionId),
        ),
      );

    const [created] = await this.db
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
        metadata: source.metadata,
      })
      .returning();

    return created;
  }

  // ── Sections ──────────────────────────────────────────────

  async createSection(boardId: string, user: AuthUser, dto: CreateSectionDto) {
    const role = await this.getRole(boardId, user.id);
    this.assertCanEdit(role);

    return this.db.transaction(async (tx) => {
      await tx
        .select({ id: boards.id })
        .from(boards)
        .where(eq(boards.id, boardId))
        .for('update');
      const siblings = await tx
        .select({ id: boardSections.id, position: boardSections.position })
        .from(boardSections)
        .where(eq(boardSections.boardId, boardId))
        .orderBy(
          asc(boardSections.position),
          asc(boardSections.createdAt),
          asc(boardSections.id),
        )
        .for('update');
      const at = Math.min(dto.position ?? siblings.length, siblings.length);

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
    const role = await this.getRole(boardId, user.id);
    this.assertCanEdit(role);
    const source = await this.requireSection(sectionId);
    if (source.boardId !== boardId) {
      throw new BadRequestException(MESSAGES.BOARDS.SECTION_NOT_IN_BOARD);
    }

    const items = await this.db
      .select()
      .from(boardItems)
      .where(eq(boardItems.sectionId, sectionId))
      .orderBy(asc(boardItems.position));

    return this.db.transaction(async (tx) => {
      // Shift every day after the source one step down.
      await tx
        .update(boardSections)
        .set({ position: sql`${boardSections.position} + 1` })
        .where(
          and(
            eq(boardSections.boardId, boardId),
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
      if (!sourceBoard || sourceBoard.visibility !== 'PUBLIC') {
        throw new ForbiddenException(MESSAGES.BOARDS.COPY_SOURCE_NOT_PUBLIC);
      }
    }

    // The destination board must be editable by the viewer.
    const targetRole = await this.getRole(dto.boardId, user.id);
    this.assertCanEdit(targetRole);

    const items = await this.db
      .select()
      .from(boardItems)
      .where(eq(boardItems.sectionId, sectionId))
      .orderBy(asc(boardItems.position));

    return this.db.transaction(async (tx) => {
      const last = await tx
        .select({ position: boardSections.position })
        .from(boardSections)
        .where(eq(boardSections.boardId, dto.boardId))
        .orderBy(desc(boardSections.position))
        .limit(1);

      const [created] = await tx
        .insert(boardSections)
        .values({
          boardId: dto.boardId,
          title: dto.title?.trim() || source.title,
          position: (last[0]?.position ?? -1) + 1,
          color: source.color,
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
    const role = await this.getRole(section.boardId, user.id);
    this.assertCanEdit(role);
    const [updated] = await this.db
      .update(boardSections)
      .set({
        ...dto,
        // An empty colour string is the client's "no tint" — store null.
        ...(dto.color !== undefined ? { color: dto.color || null } : {}),
      })
      .where(eq(boardSections.id, sectionId))
      .returning();
    return updated;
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
    const role = await this.getRole(boardId, user.id);
    this.assertCanEdit(role);
    const section = await this.requireSection(sectionId);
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
    const [updated] = await this.db
      .update(boardSections)
      .set(dto)
      .where(eq(boardSections.id, sectionId))
      .returning();
    return updated;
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
    const role = await this.getRole(boardId, user.id);
    this.assertCanEdit(role);

    const ids = dto.nodes.map((node) => node.id);
    const rows = await this.db.query.boardItems.findMany({
      columns: { id: true, boardId: true },
      where: inArray(boardItems.id, ids),
    });
    const boardOf = new Map(rows.map((row) => [row.id, row.boardId]));
    if (ids.some((id) => boardOf.get(id) !== boardId)) {
      throw new BadRequestException(MESSAGES.BOARDS.ITEM_NOT_IN_BOARD);
    }

    return this.db.transaction(async (tx) => {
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
    const role = await this.getRole(section.boardId, user.id);
    this.assertCanEdit(role);
    await this.db.delete(boardSections).where(eq(boardSections.id, sectionId));
    return { deleted: true };
  }

  // ── Items ─────────────────────────────────────────────────

  async createItem(boardId: string, user: AuthUser, dto: CreateItemDto) {
    const role = await this.getRole(boardId, user.id);
    this.assertCanEdit(role);

    const section = await this.db.query.boardSections.findFirst({
      where: eq(boardSections.id, dto.sectionId),
    });
    if (!section || section.boardId !== boardId) {
      throw new BadRequestException(MESSAGES.BOARDS.SECTION_NOT_IN_BOARD);
    }

    const [item] = await this.db
      .insert(boardItems)
      .values({
        boardId,
        sectionId: dto.sectionId,
        type: dto.type,
        title: dto.title,
        description: dto.description ?? null,
        imageUrl: dto.imageUrl ?? null,
        url: dto.url ?? null,
        placeId: dto.placeId ?? null,
        placeCategory: dto.placeCategory ?? null,
        position: dto.position ?? 0,
        lat: dto.lat ?? null,
        lng: dto.lng ?? null,
        date: dto.date ?? null,
        canvasX: dto.canvasX ?? null,
        canvasY: dto.canvasY ?? null,
        startTime: dto.startTime ?? null,
        // Only the fields owned by this block type survive normalization.
        metadata: normalizeMetadata(dto.type, dto.metadata),
      })
      .returning();
    return item;
  }

  async updateItem(itemId: string, user: AuthUser, dto: UpdateItemDto) {
    const item = await this.requireItem(itemId);
    const role = await this.getRole(item.boardId, user.id);
    this.assertCanEdit(role);
    const [updated] = await this.db
      .update(boardItems)
      .set({
        ...dto,
        // Metadata is normalized against the row's own type, never the body.
        ...(dto.metadata !== undefined
          ? { metadata: normalizeMetadata(item.type, dto.metadata) }
          : {}),
      })
      .where(eq(boardItems.id, itemId))
      .returning();
    return updated;
  }

  async removeItem(
    itemId: string,
    user: AuthUser,
  ): Promise<{ deleted: boolean }> {
    const item = await this.requireItem(itemId);
    const role = await this.getRole(item.boardId, user.id);
    this.assertCanEdit(role);
    await this.db.delete(boardItems).where(eq(boardItems.id, itemId));
    return { deleted: true };
  }

  async bulkDeleteItems(boardId: string, user: AuthUser, itemIds: string[]) {
    this.assertCanEdit(await this.getRole(boardId, user.id));
    const rows = await this.db
      .delete(boardItems)
      .where(
        and(eq(boardItems.boardId, boardId), inArray(boardItems.id, itemIds)),
      )
      .returning({ id: boardItems.id });
    return { deletedIds: rows.map((row) => row.id) };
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
    // The route addresses the item directly (`PATCH /boards/items/:itemId/move`),
    // so the board comes from the row itself — never from a client parameter.
    const boardId = item.boardId;
    const role = await this.getRole(boardId, user.id);
    this.assertCanEdit(role);

    const target = await this.db.query.boardSections.findFirst({
      where: eq(boardSections.id, dto.sectionId),
    });
    if (!target || target.boardId !== boardId) {
      throw new BadRequestException(MESSAGES.BOARDS.SECTION_NOT_IN_BOARD);
    }

    // Siblings in the target, minus the moved item (a same-section reorder
    // must not count its own old position).
    const siblings = await this.db
      .select({ id: boardItems.id })
      .from(boardItems)
      .where(
        and(
          eq(boardItems.boardId, boardId),
          eq(boardItems.sectionId, dto.sectionId),
        ),
      )
      .orderBy(asc(boardItems.position));

    const order = siblings.map((row) => row.id).filter((id) => id !== itemId);
    const index = Math.max(
      0,
      Math.min(dto.position ?? order.length, order.length),
    );
    order.splice(index, 0, itemId);

    const moved = await this.db.transaction(async (tx) => {
      // Position is set here as well so the returned row (and therefore the
      // broadcast payload) already carries its final slot.
      const [updated] = await tx
        .update(boardItems)
        .set({ sectionId: dto.sectionId, position: index })
        .where(eq(boardItems.id, itemId))
        .returning();

      for (const [position, id] of order.entries()) {
        await tx
          .update(boardItems)
          .set({ position })
          .where(eq(boardItems.id, id));
      }

      // Close the gap left behind when the item changed sections.
      if (item.sectionId !== dto.sectionId) {
        const source = await tx
          .select({ id: boardItems.id })
          .from(boardItems)
          .where(
            and(
              eq(boardItems.boardId, boardId),
              eq(boardItems.sectionId, item.sectionId),
            ),
          )
          .orderBy(asc(boardItems.position));
        for (const [position, row] of source.entries()) {
          await tx
            .update(boardItems)
            .set({ position })
            .where(eq(boardItems.id, row.id));
        }
      }

      return updated;
    });

    return moved;
  }

  /**
   * Bulk move/copy of stops (EDITOR_V2_PLAN.md Phase 4.4).
   *
   * One request relocates many stops at once: every affected day is renumbered
   * inside a single transaction, so the board never shows duplicated or
   * colliding positions — and collaborators get one broadcast instead of N.
   */
  async batchMoveItems(boardId: string, user: AuthUser, dto: BatchItemsDto) {
    const role = await this.getRole(boardId, user.id);
    this.assertCanEdit(role);

    const moves = dto.moves ?? [];
    const copies = dto.copies ?? [];
    if (moves.length === 0 && copies.length === 0) {
      throw new BadRequestException(MESSAGES.BOARDS.BATCH_EMPTY);
    }

    const itemIds = [...moves, ...copies].map((entry) => entry.itemId);
    const sectionIds = [...moves, ...copies].map((entry) => entry.sectionId);

    // Everything must belong to this board — validated before any write.
    const rows = await this.db
      .select({ id: boardItems.id, sectionId: boardItems.sectionId })
      .from(boardItems)
      .where(
        and(eq(boardItems.boardId, boardId), inArray(boardItems.id, itemIds)),
      );
    if (rows.length !== new Set(itemIds).size) {
      throw new BadRequestException(MESSAGES.BOARDS.ITEM_NOT_IN_BOARD);
    }
    const sections = await this.db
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

    return this.db.transaction(async (tx) => {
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
    const role = await this.getRole(boardId, user.id);
    this.assertCanEdit(role);

    const section = await this.db.query.boardSections.findFirst({
      where: eq(boardSections.id, dto.sectionId),
    });
    if (!section || section.boardId !== boardId) {
      throw new BadRequestException(MESSAGES.BOARDS.SECTION_NOT_IN_BOARD);
    }

    const existing = await this.db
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

    await this.db.transaction(async (tx) => {
      for (const [index, id] of dto.orderedItemIds.entries()) {
        await tx
          .update(boardItems)
          .set({ position: index })
          .where(eq(boardItems.id, id));
      }
    });
    return { reordered: true };
  }

  /** Reorders sections by replacing their position values (drags across days). */
  async reorderSections(
    boardId: string,
    user: AuthUser,
    dto: ReorderSectionsDto,
  ) {
    const role = await this.getRole(boardId, user.id);
    this.assertCanEdit(role);

    const existing = await this.db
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

    await this.db.transaction(async (tx) => {
      for (const [index, id] of dto.orderedSectionIds.entries()) {
        await tx
          .update(boardSections)
          .set({ position: index })
          .where(eq(boardSections.id, id));
      }
    });
    return { reordered: true };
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
        name: users.name,
        email: users.email,
        avatarUrl: users.avatarUrl,
      })
      .from(boardMembers)
      .innerJoin(users, eq(boardMembers.userId, users.id))
      .where(eq(boardMembers.boardId, boardId));
    return rows.map((r) => ({
      userId: r.userId,
      role: r.role,
      user: {
        id: r.userId,
        name: r.name,
        email: r.email,
        avatarUrl: r.avatarUrl,
      },
    }));
  }

  async addMember(boardId: string, user: AuthUser, dto: AddMemberDto) {
    const role = await this.getRole(boardId, user.id);
    if (!role) {
      throw new NotFoundException(MESSAGES.BOARDS.NOT_FOUND);
    }
    this.assertIsOwner(role);

    const target = await this.db.query.users.findFirst({
      columns: { id: true, email: true, name: true, avatarUrl: true },
      where: eq(users.email, dto.email.toLowerCase()),
    });
    if (!target) {
      throw new NotFoundException(MESSAGES.BOARDS.USER_EMAIL_NOT_FOUND);
    }
    if (target.id === user.id) {
      throw new BadRequestException(MESSAGES.BOARDS.ALREADY_OWNER);
    }

    try {
      await this.db.insert(boardMembers).values({
        boardId,
        userId: target.id,
        role: dto.role ?? 'VIEWER',
      });
    } catch (error) {
      // 23505 = unique_violation in PostgreSQL (duplicate PK).
      if ((error as { code?: string }).code === '23505') {
        throw new ConflictException(MESSAGES.BOARDS.ALREADY_MEMBER);
      }
      throw error;
    }
    return {
      member: { userId: target.id, role: dto.role ?? 'VIEWER', user: target },
    };
  }

  async updateMemberRole(
    boardId: string,
    targetUserId: string,
    user: AuthUser,
    dto: UpdateMemberRoleDto,
  ) {
    const role = await this.getRole(boardId, user.id);
    if (!role) {
      throw new NotFoundException(MESSAGES.BOARDS.NOT_FOUND);
    }
    this.assertIsOwner(role);

    if (dto.role !== 'OWNER' && (await this.isOwnerOf(boardId, targetUserId))) {
      throw new BadRequestException(MESSAGES.BOARDS.CANNOT_CHANGE_OWNER_ROLE);
    }
    await this.db
      .update(boardMembers)
      .set({ role: dto.role })
      .where(
        and(
          eq(boardMembers.boardId, boardId),
          eq(boardMembers.userId, targetUserId),
        ),
      );
    return { updated: true };
  }

  async removeMember(boardId: string, targetUserId: string, user: AuthUser) {
    const role = await this.getRole(boardId, user.id);
    if (!role) {
      throw new NotFoundException(MESSAGES.BOARDS.NOT_FOUND);
    }
    this.assertIsOwner(role);
    if (await this.isOwnerOf(boardId, targetUserId)) {
      throw new BadRequestException(MESSAGES.BOARDS.CANNOT_REMOVE_OWNER);
    }
    await this.db
      .delete(boardMembers)
      .where(
        and(
          eq(boardMembers.boardId, boardId),
          eq(boardMembers.userId, targetUserId),
        ),
      );
    return { removed: true };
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
  async requireSection(sectionId: string) {
    const section = await this.db.query.boardSections.findFirst({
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
      columns: { id: true, visibility: true },
      where: eq(boards.id, boardId),
    });
    if (!board) {
      return false;
    }
    return board.visibility === 'PUBLIC' || role !== null;
  }

  private async requireVisibleBoard(boardId: string, user?: AuthUser) {
    if (!(await this.canView(boardId, user?.id))) {
      throw new NotFoundException(MESSAGES.BOARDS.NOT_FOUND);
    }
  }

  private async isOwnerOf(boardId: string, userId: string): Promise<boolean> {
    const board = await this.db.query.boards.findFirst({
      columns: { ownerId: true },
      where: eq(boards.id, boardId),
    });
    return board?.ownerId === userId;
  }
}
