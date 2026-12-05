import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, desc, eq } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import {
  budgetTotals,
  convertExpense,
  equalExpenseShares,
} from '../../../shared/trip-budget';
import type {
  TripBudget,
  TripBudgetDetail,
  TripExpense,
} from '../../../shared/trip-budget';
import { TRIP_CURRENCIES } from '../../../shared/trip';
import type { AuthUser } from '../auth/auth.service';
import { MESSAGES } from '../common/messages';
import { PG_CONNECTION } from '../db/dbProvider';
import * as schema from '../db/schema';
import { BoardsService } from './boards.service';
import type { BoardTransaction } from './boards.service';
import type { TripBudgetDto, TripExpenseDto } from './dto/workspace.dto';

const MAX_EXPENSES = 1000;
const {
  boardBudgets,
  boardExpenses,
  boardItems,
  boardMembers,
  boardSections,
  users,
} = schema;

function expenseResponse(row: schema.BoardExpense): TripExpense {
  return {
    ...row,
    convertedAt: row.convertedAt?.toISOString() ?? null,
    updatedAt: row.updatedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}

@Injectable()
export class TripBudgetService {
  constructor(
    @Inject(PG_CONNECTION) private readonly db: NodePgDatabase<typeof schema>,
    private readonly boards: BoardsService,
  ) {}

  async settings(
    board: schema.Board,
    db: Pick<NodePgDatabase<typeof schema>, 'query'>,
  ): Promise<TripBudget> {
    const row = await db.query.boardBudgets.findFirst({
      where: eq(boardBudgets.boardId, board.id),
    });
    if (row) {
      const {
        currency,
        limitMinor,
        dailyLimitMinor,
        categoryLimits,
        travelerCount,
      } = row;
      return {
        currency,
        limitMinor,
        dailyLimitMinor,
        categoryLimits,
        travelerCount,
      };
    }
    return {
      currency:
        TRIP_CURRENCIES.find((currency) => currency === board.currency) ??
        'INR',
      limitMinor: null,
      dailyLimitMinor: null,
      categoryLimits: [],
      travelerCount: null,
    };
  }

  async snapshot(
    board: schema.Board,
    db: Pick<NodePgDatabase<typeof schema>, 'query' | 'select'> = this.db,
  ): Promise<TripBudgetDetail> {
    const [settings, rows, travelers, days] = await Promise.all([
      this.settings(board, db),
      db.query.boardExpenses.findMany({
        where: eq(boardExpenses.boardId, board.id),
        orderBy: [
          desc(boardExpenses.date),
          desc(boardExpenses.createdAt),
          desc(boardExpenses.id),
        ],
      }),
      this.travelers(board, db),
      db.query.boardSections.findMany({
        columns: { id: true },
        where: and(
          eq(boardSections.boardId, board.id),
          eq(boardSections.isUnscheduled, false),
        ),
      }),
    ]);
    const expenses = rows.map(expenseResponse);
    return {
      settings,
      expenses,
      travelers,
      summary: budgetTotals(settings, expenses, days.length, travelers.length),
    };
  }

  private async travelers(
    board: schema.Board,
    db: Pick<NodePgDatabase<typeof schema>, 'select' | 'query'>,
  ) {
    const fields = {
      id: users.id,
      name: users.name,
      avatarUrl: users.avatarUrl,
    };
    const result = await db
      .select(fields)
      .from(boardMembers)
      .innerJoin(users, eq(users.id, boardMembers.userId))
      .where(eq(boardMembers.boardId, board.id))
      .orderBy(asc(users.name), asc(users.id));
    if (!result.some(({ id }) => id === board.ownerId)) {
      const [owner] = await db
        .select(fields)
        .from(users)
        .where(eq(users.id, board.ownerId));
      if (owner) result.unshift(owner);
    }
    return result;
  }

  async detail(boardId: string, user: AuthUser) {
    const { board } = await this.boards.requireWorkspaceMember(boardId, user);
    return this.snapshot(board);
  }

  async configure(boardId: string, user: AuthUser, dto: TripBudgetDto) {
    await this.db.transaction(async (tx) => {
      const { board } = await this.boards.requireWorkspaceMember(
        boardId,
        user,
        'EDITOR',
        tx,
      );
      const current = await this.settings(board, tx);
      if (dto.currency !== current.currency) {
        const existing = await tx.query.boardExpenses.findFirst({
          where: eq(boardExpenses.boardId, boardId),
          columns: { id: true },
        });
        if (existing)
          throw new ConflictException(MESSAGES.BOARDS.BUDGET_CURRENCY_LOCKED);
      }
      const settings = {
        ...dto,
        categoryLimits: dto.categoryLimits.map((limit) => ({
          ...limit,
          category: limit.category.trim(),
        })),
      };
      await tx
        .insert(boardBudgets)
        .values({ boardId, ...settings })
        .onConflictDoUpdate({ target: boardBudgets.boardId, set: settings });
    });
    return this.detail(boardId, user);
  }

  private async checkReferences(
    tx: BoardTransaction,
    boardId: string,
    dto: TripExpenseDto,
  ) {
    if (dto.sectionId) {
      const section = await tx.query.boardSections.findFirst({
        where: and(
          eq(boardSections.id, dto.sectionId),
          eq(boardSections.boardId, boardId),
          eq(boardSections.isUnscheduled, false),
        ),
        columns: { id: true },
      });
      if (!section)
        throw new BadRequestException(MESSAGES.BOARDS.SECTION_NOT_IN_BOARD);
    }
    if (dto.itemId) {
      const item = await tx.query.boardItems.findFirst({
        where: and(
          eq(boardItems.id, dto.itemId),
          eq(boardItems.boardId, boardId),
        ),
        columns: { sectionId: true },
      });
      if (!item || (dto.sectionId && item.sectionId !== dto.sectionId)) {
        throw new BadRequestException(MESSAGES.BOARDS.ITEM_NOT_IN_BOARD);
      }
    }
  }

  async save(
    boardId: string,
    user: AuthUser,
    dto: TripExpenseDto,
    expenseId?: string,
  ) {
    const expense = await this.db.transaction(async (tx) => {
      const { board } = await this.boards.requireWorkspaceMember(
        boardId,
        user,
        'EDITOR',
        tx,
      );
      const existing = expenseId
        ? await tx.query.boardExpenses.findFirst({
            where: and(
              eq(boardExpenses.id, expenseId),
              eq(boardExpenses.boardId, boardId),
            ),
          })
        : null;
      if (expenseId && !existing)
        throw new NotFoundException(MESSAGES.BOARDS.EXPENSE_NOT_FOUND);
      if (
        existing &&
        dto.expectedUpdatedAt !== existing.updatedAt.toISOString()
      ) {
        throw new ConflictException(MESSAGES.BOARDS.WORKSPACE_CONFLICT);
      }
      if (
        !existing &&
        (await tx.$count(boardExpenses, eq(boardExpenses.boardId, boardId))) >=
          MAX_EXPENSES
      ) {
        throw new BadRequestException(MESSAGES.BOARDS.TOO_MANY_EXPENSES);
      }
      await this.checkReferences(tx, boardId, dto);
      const settings = await this.settings(board, tx);
      // Record the base currency as soon as the first expense is entered.
      await tx
        .insert(boardBudgets)
        .values({ boardId, ...settings })
        .onConflictDoNothing();
      const exchangeRate =
        dto.currency === settings.currency ? null : (dto.exchangeRate ?? null);
      const baseAmountMinor = convertExpense(
        dto.amountMinor,
        dto.currency,
        settings.currency,
        exchangeRate,
      );
      if (!baseAmountMinor)
        throw new BadRequestException(MESSAGES.BOARDS.INVALID_EXPENSE_RATE);
      const travelers = new Set(
        (await this.travelers(board, tx)).map(({ id }) => id),
      );
      const paidBy = dto.paidBy ?? (dto.status === 'actual' ? user.id : null);
      const participants = dto.participantIds ?? (paidBy ? [paidBy] : []);
      const shares =
        dto.shares ?? equalExpenseShares(baseAmountMinor, participants);
      const badPaidBy = paidBy !== null && !travelers.has(paidBy);
      if (
        badPaidBy ||
        (dto.shares && dto.participantIds) ||
        shares.some(({ userId }) => !travelers.has(userId)) ||
        (dto.status === 'actual' && !shares.length) ||
        (shares.length &&
          shares.reduce((sum, share) => sum + share.amountMinor, 0) !==
            baseAmountMinor)
      ) {
        throw new BadRequestException(MESSAGES.BOARDS.INVALID_EXPENSE_SPLIT);
      }
      const now = new Date(
        Math.max(Date.now(), (existing?.updatedAt.getTime() ?? 0) + 1),
      );
      const convertedAt = exchangeRate
        ? existing?.exchangeRate === exchangeRate &&
          existing.currency === dto.currency
          ? existing.convertedAt
          : now
        : null;
      const values = {
        title: dto.title.trim(),
        amountMinor: dto.amountMinor,
        currency: dto.currency,
        baseAmountMinor,
        exchangeRate,
        convertedAt,
        category: dto.category.trim(),
        date: dto.date,
        sectionId: dto.sectionId ?? null,
        itemId: dto.itemId ?? null,
        paidBy,
        shares,
        status: dto.status,
        notes: dto.notes?.trim() || null,
        updatedAt: now,
      };
      const [saved] = existing
        ? await tx
            .update(boardExpenses)
            .set(values)
            .where(eq(boardExpenses.id, existing.id))
            .returning()
        : await tx
            .insert(boardExpenses)
            .values({ ...values, boardId, createdBy: user.id })
            .returning();
      return saved;
    });
    return expenseResponse(expense);
  }

  async remove(boardId: string, user: AuthUser, expenseId: string) {
    await this.db.transaction(async (tx) => {
      await this.boards.requireWorkspaceMember(boardId, user, 'EDITOR', tx);
      const [deleted] = await tx
        .delete(boardExpenses)
        .where(
          and(
            eq(boardExpenses.id, expenseId),
            eq(boardExpenses.boardId, boardId),
          ),
        )
        .returning({ id: boardExpenses.id });
      if (!deleted)
        throw new NotFoundException(MESSAGES.BOARDS.EXPENSE_NOT_FOUND);
    });
    return { deleted: true };
  }
}
