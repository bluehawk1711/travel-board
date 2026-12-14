import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  and,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNull,
  or,
  sql,
} from 'drizzle-orm';
import { isUUID } from 'class-validator';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { PG_CONNECTION } from '../db/dbProvider';
import * as schema from '../db/schema';
import type { AdminQueryDto } from './admin-query.dto';
import type { AdminAccountDto, AdminBoardDto } from './admin-management.dto';
import { BoardsService } from '../boards/boards.service';
import { MESSAGES } from '../common/messages';
import { AdminGuard } from './admin.guard';

const PAGE_SIZE = 20;
const { users, boards, boardItems } = schema;

@Injectable()
export class AdminService {
  private readonly logger = new Logger(AdminService.name);

  constructor(
    @Inject(PG_CONNECTION) private readonly db: NodePgDatabase<typeof schema>,
    private readonly boardService: BoardsService,
    private readonly access: AdminGuard,
  ) {}

  async overview() {
    const [accounts, trips, publicTrips, stops] = await Promise.all([
      this.db.$count(users),
      this.db.$count(boards),
      this.db.$count(boards, eq(boards.visibility, 'PUBLIC')),
      this.db.$count(boardItems),
    ]);
    return { accounts, trips, publicTrips, stops };
  }

  async publicComments(page: number) {
    const { comments } = schema;
    const rows = await this.db
      .select({
        id: comments.id,
        body: comments.body,
        createdAt: comments.createdAt,
        boardId: boards.id,
        boardTitle: boards.title,
        author: users.name,
      })
      .from(comments)
      .innerJoin(boards, eq(boards.id, comments.boardId))
      .innerJoin(users, eq(users.id, comments.userId))
      .where(eq(boards.visibility, 'PUBLIC'))
      .orderBy(desc(comments.createdAt), desc(comments.id))
      .limit(PAGE_SIZE + 1)
      .offset((page - 1) * PAGE_SIZE);
    return { rows: rows.slice(0, PAGE_SIZE), hasNext: rows.length > PAGE_SIZE };
  }

  async removePublicComment(id: string, actorId: string) {
    const { comments } = schema;
    const publicBoards = this.db
      .select({ id: boards.id })
      .from(boards)
      .where(eq(boards.visibility, 'PUBLIC'));
    const [comment] = await this.db
      .delete(comments)
      .where(and(eq(comments.id, id), inArray(comments.boardId, publicBoards)))
      .returning({ id: comments.id });
    if (!comment) throw new NotFoundException(MESSAGES.COMMENTS.NOT_FOUND);
    this.logger.log({
      action: 'public-comment.removed',
      actorId,
      targetId: id,
    });
    return comment;
  }

  async analytics(days: number) {
    const start = new Date();
    start.setUTCHours(0, 0, 0, 0);
    start.setUTCDate(start.getUTCDate() - days + 1);
    const accountDay = sql<string>`to_char(${users.createdAt} at time zone 'UTC', 'YYYY-MM-DD')`;
    const boardDay = sql<string>`to_char(${boards.createdAt} at time zone 'UTC', 'YYYY-MM-DD')`;
    const reportDay = sql<string>`to_char(${schema.boardReports.createdAt} at time zone 'UTC', 'YYYY-MM-DD')`;
    const count = sql<number>`count(*)`.mapWith(Number);
    const [accounts, trips, reports] = await Promise.all([
      this.db
        .select({ day: accountDay, count })
        .from(users)
        .where(gte(users.createdAt, start))
        .groupBy(accountDay),
      this.db
        .select({ day: boardDay, count })
        .from(boards)
        .where(gte(boards.createdAt, start))
        .groupBy(boardDay),
      this.db
        .select({ day: reportDay, count })
        .from(schema.boardReports)
        .where(gte(schema.boardReports.createdAt, start))
        .groupBy(reportDay),
    ]);
    const series = [accounts, trips, reports].map(
      (rows) => new Map(rows.map(({ day, count }) => [day, count])),
    );
    return Array.from({ length: days }, (_, index) => {
      const date = new Date(start);
      date.setUTCDate(date.getUTCDate() + index);
      const day = date.toISOString().slice(0, 10);
      return {
        day,
        accounts: series[0].get(day) ?? 0,
        trips: series[1].get(day) ?? 0,
        reports: series[2].get(day) ?? 0,
      };
    });
  }

  async updateAccount(id: string, dto: AdminAccountDto, actorId: string) {
    const [account] = await this.db
      .update(users)
      .set({ name: dto.name, bio: dto.bio || null, updatedAt: new Date() })
      .where(eq(users.id, id))
      .returning({ id: users.id });
    if (!account) throw new NotFoundException(MESSAGES.AUTH.USER_NOT_FOUND);
    this.logger.log({ action: 'account.updated', actorId, targetId: id });
    return account;
  }

  async revokeAccountSessions(id: string, actorId: string) {
    const revoked = await this.db.transaction(async (tx) => {
      const [account] = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, id))
        .for('update');
      if (!account) throw new NotFoundException(MESSAGES.AUTH.USER_NOT_FOUND);
      const result = await tx
        .update(schema.refreshTokens)
        .set({ revokedAt: new Date() })
        .where(
          and(
            eq(schema.refreshTokens.userId, id),
            isNull(schema.refreshTokens.revokedAt),
            gte(schema.refreshTokens.expiresAt, new Date()),
          ),
        );
      return result.rowCount ?? 0;
    });
    this.logger.log({
      action: 'account.refresh-sessions-revoked',
      actorId,
      targetId: id,
    });
    return { revoked };
  }

  async updateBoard(id: string, dto: AdminBoardDto, actorId: string) {
    const [board] = await this.db
      .update(boards)
      .set({
        ...dto,
        destination: dto.destination || null,
        description: dto.description || null,
        updatedAt: new Date(),
      })
      .where(eq(boards.id, id))
      .returning({ id: boards.id });
    if (!board) throw new NotFoundException(MESSAGES.BOARDS.NOT_FOUND);
    await this.boardService.bumpFeedVersion();
    this.logger.log({
      action: dto.visibility ? 'board.made-private' : 'board.updated',
      actorId,
      targetId: id,
    });
    return board;
  }

  async catalog({ catalog, q, page }: AdminQueryDto) {
    const exactId = q && isUUID(q) ? q : undefined;
    const pattern = q ? `%${q.replace(/[\\%_]/g, '\\$&')}%` : undefined;
    const offset = (page - 1) * PAGE_SIZE;

    if (catalog !== 'boards') {
      const accessFilter =
        catalog === 'staff'
          ? or(
              eq(users.adminStaff, true),
              inArray(users.id, this.access.bootstrapIds()),
            )
          : undefined;
      const rows = await this.db
        .select({
          id: users.id,
          name: users.name,
          bio: users.bio,
          adminStaff: users.adminStaff,
          suspendedAt: users.suspendedAt,
          onboardingPlan: users.onboardingPlan,
          onboardingInterests: users.onboardingInterests,
          onboardingCompletedAt: users.onboardingCompletedAt,
          createdAt: users.createdAt,
        })
        .from(users)
        .where(
          and(
            accessFilter,
            exactId
              ? eq(users.id, exactId)
              : pattern
                ? ilike(users.name, pattern)
                : undefined,
          ),
        )
        .orderBy(desc(users.createdAt), desc(users.id))
        .limit(PAGE_SIZE + 1)
        .offset(offset);
      return {
        catalog: 'accounts' as const,
        rows: rows.slice(0, PAGE_SIZE).map((row) => ({
          ...row,
          bootstrapAdmin: this.access.isBootstrap(row.id),
        })),
        hasNext: rows.length > PAGE_SIZE,
      };
    }

    const rows = await this.db
      .select({
        id: boards.id,
        title: boards.title,
        description: boards.description,
        destination: boards.destination,
        boardType: boards.boardType,
        visibility: boards.visibility,
        createdAt: boards.createdAt,
      })
      .from(boards)
      .where(
        exactId
          ? eq(boards.id, exactId)
          : pattern
            ? or(
                ilike(boards.title, pattern),
                ilike(boards.destination, pattern),
              )
            : undefined,
      )
      .orderBy(desc(boards.createdAt), desc(boards.id))
      .limit(PAGE_SIZE + 1)
      .offset(offset);
    return {
      catalog,
      rows: rows.slice(0, PAGE_SIZE),
      hasNext: rows.length > PAGE_SIZE,
    };
  }
}
