import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { AuthUser } from '../auth/auth.service';
import { MESSAGES } from '../common/messages';
import { PG_CONNECTION } from '../db/dbProvider';
import * as schema from '../db/schema';
import {
  boardAnnouncementReads,
  boardAnnouncements,
  boardMembers,
  boards,
  users,
} from '../db/schema';
import { NotificationsService } from '../notifications/notifications.service';
import { BoardsService } from './boards.service';
import type {
  CreateAnnouncementDto,
  UpdateAnnouncementDto,
} from './dto/announcement.dto';

const MAX_ANNOUNCEMENTS_PER_BOARD = 100;

@Injectable()
export class BoardAnnouncementsService {
  private readonly logger = new Logger(BoardAnnouncementsService.name);

  constructor(
    @Inject(PG_CONNECTION) private readonly db: NodePgDatabase<typeof schema>,
    private readonly boardsService: BoardsService,
    private readonly notifications: NotificationsService,
  ) {}

  async list(boardId: string, user: AuthUser) {
    await this.boardsService.requireWorkspaceMember(boardId, user);
    const announcements = await this.db
      .select({
        id: boardAnnouncements.id,
        boardId: boardAnnouncements.boardId,
        title: boardAnnouncements.title,
        content: boardAnnouncements.content,
        pinned: boardAnnouncements.pinned,
        createdBy: boardAnnouncements.createdBy,
        createdAt: boardAnnouncements.createdAt,
        updatedAt: boardAnnouncements.updatedAt,
        authorName: users.name,
        authorAvatarUrl: users.avatarUrl,
      })
      .from(boardAnnouncements)
      .innerJoin(users, eq(boardAnnouncements.createdBy, users.id))
      .where(eq(boardAnnouncements.boardId, boardId))
      .orderBy(
        desc(boardAnnouncements.pinned),
        desc(boardAnnouncements.createdAt),
      )
      .limit(MAX_ANNOUNCEMENTS_PER_BOARD);
    if (!announcements.length) return [];

    const receipts = await this.db
      .select({
        announcementId: boardAnnouncementReads.announcementId,
        userId: boardAnnouncementReads.userId,
        readAt: boardAnnouncementReads.readAt,
      })
      .from(boardAnnouncementReads)
      .where(
        inArray(
          boardAnnouncementReads.announcementId,
          announcements.map(({ id }) => id),
        ),
      );
    const readsByAnnouncement = new Map<
      string,
      { userId: string; readAt: Date }[]
    >();
    for (const receipt of receipts) {
      const rows = readsByAnnouncement.get(receipt.announcementId) ?? [];
      rows.push({ userId: receipt.userId, readAt: receipt.readAt });
      readsByAnnouncement.set(receipt.announcementId, rows);
    }
    return announcements.map(
      ({ authorName, authorAvatarUrl, ...announcement }) => {
        const reads = readsByAnnouncement.get(announcement.id) ?? [];
        const ownRead = reads.find((read) => read.userId === user.id);
        return {
          ...announcement,
          author: {
            id: announcement.createdBy,
            name: authorName,
            avatarUrl: authorAvatarUrl,
          },
          readAt: ownRead?.readAt.toISOString() ?? null,
          readCount: reads.length,
        };
      },
    );
  }

  async create(boardId: string, user: AuthUser, dto: CreateAnnouncementDto) {
    const title = dto.title.trim();
    const content = dto.content.trim();
    if (!title || !content) {
      throw new BadRequestException(MESSAGES.BOARDS.ANNOUNCEMENT_INVALID);
    }
    const { board } = await this.boardsService.requireWorkspaceMember(
      boardId,
      user,
      'EDITOR',
    );
    this.boardsService.assertBoardEditable(board);
    const [{ count }] = await this.db
      .select({ count: sql<number>`count(*)` })
      .from(boardAnnouncements)
      .where(eq(boardAnnouncements.boardId, boardId));
    if (Number(count) >= MAX_ANNOUNCEMENTS_PER_BOARD) {
      throw new ConflictException(MESSAGES.BOARDS.ANNOUNCEMENT_LIMIT_REACHED);
    }
    const [created] = await this.db
      .insert(boardAnnouncements)
      .values({
        boardId,
        title,
        content,
        createdBy: user.id,
      })
      .returning();
    if (dto.notifyMembers)
      this.notifyMembers(boardId, user.id, board.title, created.title);
    return {
      ...created,
      author: { id: user.id, name: user.name, avatarUrl: user.avatarUrl },
      readAt: null,
      readCount: 0,
    };
  }

  async update(
    boardId: string,
    announcementId: string,
    user: AuthUser,
    dto: UpdateAnnouncementDto,
  ) {
    if (
      (dto.title !== undefined && !dto.title.trim()) ||
      (dto.content !== undefined && !dto.content.trim())
    ) {
      throw new BadRequestException(MESSAGES.BOARDS.ANNOUNCEMENT_INVALID);
    }
    const { board } = await this.boardsService.requireWorkspaceMember(
      boardId,
      user,
      'EDITOR',
    );
    this.boardsService.assertBoardEditable(board);
    const existing = await this.requireAnnouncement(boardId, announcementId);
    const changes = {
      ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
      ...(dto.content !== undefined ? { content: dto.content.trim() } : {}),
      ...(dto.pinned !== undefined ? { pinned: dto.pinned } : {}),
      updatedAt: new Date(),
    };
    if (dto.pinned === true) {
      return this.db.transaction(async (tx) => {
        await tx
          .update(boardAnnouncements)
          .set({ pinned: false, updatedAt: new Date() })
          .where(
            and(
              eq(boardAnnouncements.boardId, boardId),
              eq(boardAnnouncements.pinned, true),
            ),
          );
        const [updated] = await tx
          .update(boardAnnouncements)
          .set(changes)
          .where(eq(boardAnnouncements.id, existing.id))
          .returning();
        return this.withAuthor(updated);
      });
    }
    const [updated] = await this.db
      .update(boardAnnouncements)
      .set(changes)
      .where(eq(boardAnnouncements.id, existing.id))
      .returning();
    return this.withAuthor(updated);
  }

  async delete(boardId: string, announcementId: string, user: AuthUser) {
    const { board } = await this.boardsService.requireWorkspaceMember(
      boardId,
      user,
      'EDITOR',
    );
    this.boardsService.assertBoardEditable(board);
    const existing = await this.requireAnnouncement(boardId, announcementId);
    await this.db
      .delete(boardAnnouncements)
      .where(eq(boardAnnouncements.id, existing.id));
    return { deleted: true };
  }

  async markRead(boardId: string, announcementId: string, user: AuthUser) {
    await this.boardsService.requireWorkspaceMember(boardId, user);
    await this.requireAnnouncement(boardId, announcementId);
    const [receipt] = await this.db
      .insert(boardAnnouncementReads)
      .values({ announcementId, userId: user.id })
      .onConflictDoNothing()
      .returning();
    if (receipt) return { readAt: receipt.readAt.toISOString() };
    const existing = await this.db.query.boardAnnouncementReads.findFirst({
      where: and(
        eq(boardAnnouncementReads.announcementId, announcementId),
        eq(boardAnnouncementReads.userId, user.id),
      ),
    });
    return { readAt: existing?.readAt.toISOString() ?? null };
  }

  private async requireAnnouncement(boardId: string, announcementId: string) {
    const announcement = await this.db.query.boardAnnouncements.findFirst({
      where: and(
        eq(boardAnnouncements.id, announcementId),
        eq(boardAnnouncements.boardId, boardId),
      ),
    });
    if (!announcement) {
      throw new NotFoundException(MESSAGES.BOARDS.ANNOUNCEMENT_NOT_FOUND);
    }
    return announcement;
  }

  private async withAuthor(
    announcement: typeof boardAnnouncements.$inferSelect,
  ) {
    const [author] = await this.db
      .select({ name: users.name, avatarUrl: users.avatarUrl })
      .from(users)
      .where(eq(users.id, announcement.createdBy))
      .limit(1);
    return {
      ...announcement,
      author: {
        id: announcement.createdBy,
        name: author?.name ?? 'Traveler',
        avatarUrl: author?.avatarUrl ?? null,
      },
    };
  }

  private notifyMembers(
    boardId: string,
    actorId: string,
    boardTitle: string,
    title: string,
  ) {
    void this.db
      .select({ ownerId: boards.ownerId })
      .from(boards)
      .where(eq(boards.id, boardId))
      .limit(1)
      .then(async ([board]) => {
        if (!board) return;
        const members = await this.db
          .select({ userId: boardMembers.userId })
          .from(boardMembers)
          .where(eq(boardMembers.boardId, boardId));
        this.notifications.notifyMany(
          [board.ownerId, ...members.map(({ userId }) => userId)],
          {
            type: 'BOARD_ANNOUNCEMENT',
            actorId,
            targetId: boardId,
            targetType: 'BOARD',
            metadata: { boardTitle, announcementTitle: title },
            preference: 'announcements',
            push: {
              title: 'Board announcement',
              body: `${title} · ${boardTitle}`,
            },
          },
        );
      })
      .catch((error: unknown) => {
        this.logger.warn(
          `Could not notify board members about an announcement: ${String(error)}`,
        );
      });
  }
}
