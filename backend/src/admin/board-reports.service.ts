import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { MESSAGES } from '../common/messages';
import { PG_CONNECTION } from '../db/dbProvider';
import * as schema from '../db/schema';
import type {
  BoardReportQueueDto,
  ReviewBoardReportDto,
  SubmitBoardReportDto,
  SubmitUserReportDto,
} from './board-reports.dto';

const { boardReports, boards, users } = schema;
const PAGE_SIZE = 20;

@Injectable()
export class BoardReportsService {
  constructor(
    @Inject(PG_CONNECTION) private readonly db: NodePgDatabase<typeof schema>,
  ) {}

  async submit(reporterId: string, report: SubmitBoardReportDto) {
    await this.db.transaction(async (tx) => {
      const [board] = await tx
        .select({ id: boards.id })
        .from(boards)
        .where(
          and(eq(boards.id, report.boardId), eq(boards.visibility, 'PUBLIC')),
        )
        .for('share');
      if (!board)
        throw new NotFoundException(MESSAGES.REPORTS.BOARD_UNAVAILABLE);
      await tx
        .insert(boardReports)
        .values({ ...report, reporterId })
        .onConflictDoNothing();
    });

    return { message: MESSAGES.REPORTS.SUBMITTED };
  }

  async submitUser(
    reporterId: string,
    targetUserId: string,
    report: SubmitUserReportDto,
  ) {
    if (reporterId === targetUserId) {
      throw new BadRequestException(MESSAGES.REPORTS.SELF_REPORT);
    }
    const [target] = await this.db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, targetUserId))
      .limit(1);
    if (!target) throw new NotFoundException(MESSAGES.REPORTS.USER_UNAVAILABLE);
    await this.db
      .insert(boardReports)
      .values({
        reportType: 'USER',
        targetUserId,
        reporterId,
        reason: report.reason,
        details: report.details,
      })
      .onConflictDoNothing();
    return { message: MESSAGES.REPORTS.SUBMITTED };
  }

  async list({ status, page }: BoardReportQueueDto) {
    const results = await this.db
      .select({
        id: boardReports.id,
        reportType: boardReports.reportType,
        boardId: boardReports.boardId,
        boardTitle: boards.title,
        boardVisibility: boards.visibility,
        targetUserId: boardReports.targetUserId,
        targetUserName: users.name,
        reason: boardReports.reason,
        details: boardReports.details,
        createdAt: boardReports.createdAt,
        status: boardReports.status,
        reviewedBy: boardReports.reviewedBy,
        reviewedAt: boardReports.reviewedAt,
        reviewNote: boardReports.reviewNote,
      })
      .from(boardReports)
      .leftJoin(boards, eq(boardReports.boardId, boards.id))
      .leftJoin(users, eq(boardReports.targetUserId, users.id))
      .where(eq(boardReports.status, status))
      .orderBy(desc(boardReports.createdAt), desc(boardReports.id))
      .limit(PAGE_SIZE + 1)
      .offset((page - 1) * PAGE_SIZE);

    return {
      rows: results.slice(0, PAGE_SIZE),
      hasNext: results.length > PAGE_SIZE,
    };
  }

  async review(
    id: string,
    reviewerId: string,
    { status, note }: ReviewBoardReportDto,
  ) {
    return this.db.transaction(async (tx) => {
      const [reviewed] = await tx
        .update(boardReports)
        .set({
          status,
          reviewNote: note,
          reviewedBy: reviewerId,
          reviewedAt: new Date(),
        })
        .where(and(eq(boardReports.id, id), eq(boardReports.status, 'OPEN')))
        .returning({ id: boardReports.id, status: boardReports.status });
      if (reviewed) {
        await tx.insert(schema.adminActions).values({
          actorId: reviewerId,
          targetId: id,
          action: `report.${status.toLowerCase()}`,
        });
        return reviewed;
      }

      const existing = await tx.query.boardReports.findFirst({
        columns: { id: true },
        where: eq(boardReports.id, id),
      });
      if (!existing)
        throw new NotFoundException(MESSAGES.ADMIN.REPORT_NOT_FOUND);
      throw new ConflictException(MESSAGES.ADMIN.REPORT_ALREADY_REVIEWED);
    });
  }
}
