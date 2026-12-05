import { createHash, randomBytes, randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, eq, isNull } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import {
  DEFAULT_ITINERARY_SETTINGS,
  generateTripItinerary,
  scheduleConflicts,
  sortItinerary,
} from '../../../shared/trip-itinerary';
import type {
  ItineraryDocument,
  ItineraryEntry,
  ItineraryPlan,
  ItineraryPresentation,
  ScheduleDay,
  ScheduleStop,
} from '../../../shared/trip-itinerary';
import {
  isDestination,
  orderedTripDays,
  visitingOrder,
} from '../../../shared/travel-workspace';
import { tripDateAt } from '../../../shared/trip';
import type { AuthUser } from '../auth/auth.service';
import { MESSAGES } from '../common/messages';
import { PG_CONNECTION } from '../db/dbProvider';
import * as schema from '../db/schema';
import { BoardDrivingService } from './board-driving.service';
import { BoardsService } from './boards.service';
import type { BoardTransaction } from './boards.service';
import type {
  EditItineraryDto,
  GenerateItineraryDto,
  ShareItineraryDto,
} from './dto/workspace.dto';
import { TripBudgetService } from './trip-budget.service';

const {
  boardExpenses,
  boardItems,
  boardItineraries,
  boardItineraryShares,
  boardSections,
  boards,
} = schema;
const digest = (value: string) =>
  createHash('sha256').update(value).digest('hex');

function stop(item: schema.BoardItem): ScheduleStop {
  const { id, title, startTime, imageUrl, visit } = item;
  return { id, title, startTime, imageUrl, visit };
}

@Injectable()
export class TripItineraryService {
  constructor(
    @Inject(PG_CONNECTION) private readonly db: NodePgDatabase<typeof schema>,
    private readonly boards: BoardsService,
    private readonly driving: BoardDrivingService,
    private readonly budget: TripBudgetService,
  ) {}

  private async source(
    board: schema.Board,
    db: Pick<NodePgDatabase<typeof schema>, 'query'> = this.db,
  ) {
    const [sections, expenses, saved, budget] = await Promise.all([
      db.query.boardSections.findMany({
        where: eq(boardSections.boardId, board.id),
        orderBy: [asc(boardSections.position), asc(boardSections.id)],
        with: {
          items: { orderBy: [asc(boardItems.position), asc(boardItems.id)] },
        },
      }),
      db.query.boardExpenses.findMany({
        where: eq(boardExpenses.boardId, board.id),
        columns: {
          baseAmountMinor: true,
          date: true,
          sectionId: true,
          itemId: true,
          status: true,
        },
        orderBy: [asc(boardExpenses.id)],
      }),
      db.query.boardItineraries.findFirst({
        where: eq(boardItineraries.boardId, board.id),
      }),
      this.budget.settings(board, db),
    ]);
    const costed = new Set(expenses.map(({ itemId }) => itemId));
    const sameCurrency = (board.currency ?? 'INR') === budget.currency;
    const days: ScheduleDay[] = orderedTripDays(sections).map(
      (section, index) => {
        const date = tripDateAt(board.startDate, index);
        const planned = expenses.filter(
          (expense) =>
            expense.status === 'planned' &&
            (expense.sectionId === section.id ||
              (!expense.sectionId && expense.date === date)),
        );
        const spending =
          planned.reduce(
            (total, expense) => total + expense.baseAmountMinor,
            0,
          ) +
          section.items.reduce(
            (total, item) =>
              total +
              (sameCurrency && !costed.has(item.id)
                ? (item.visit?.estimatedCostMinor ?? 0)
                : 0),
            0,
          );
        const stops = section.items.filter(isDestination).map(stop);
        const activities: ItineraryEntry[] = section.items.flatMap((item) =>
          item.type === 'NOTE' || item.type === 'RESERVATION'
            ? [
                {
                  id: item.id,
                  itemId: item.id,
                  title: item.title,
                  kind: 'activity',
                  startTime: item.startTime,
                  durationMinutes: null,
                  notes: item.description,
                  imageUrl: item.imageUrl,
                },
              ]
            : [],
        );
        return {
          id: section.id,
          title: section.title,
          date,
          notes: section.notes,
          accommodation: section.accommodation,
          spendingMinor: spending || null,
          spendingCurrency: spending ? budget.currency : null,
          stops,
          activities,
        };
      },
    );
    const unassigned = sections
      .filter((section) => section.isUnscheduled)
      .flatMap((section) => section.items.filter(isDestination).map(stop));
    const geographic = visitingOrder(sections).map(({ item }) => [
      item.id,
      item.lat,
      item.lng,
    ]);
    const revision = digest(
      JSON.stringify([
        board.startDate,
        board.endDate,
        days,
        unassigned,
        geographic,
      ]),
    );
    return { days, unassigned, revision, saved, sections };
  }

  private document(
    source: Awaited<ReturnType<TripItineraryService['source']>>,
  ): ItineraryDocument {
    return {
      plan: source.saved?.plan ?? null,
      settings: source.saved?.settings ?? DEFAULT_ITINERARY_SETTINGS,
      revision: source.saved?.revision ?? 0,
      sourceRevision: source.revision,
      outdated: Boolean(
        source.saved && source.saved.sourceRevision !== source.revision,
      ),
    };
  }

  async detail(boardId: string, user: AuthUser) {
    const { board } = await this.boards.requireWorkspaceMember(boardId, user);
    return this.document(await this.source(board));
  }

  private assertRevision(
    source: Awaited<ReturnType<TripItineraryService['source']>>,
    dto: GenerateItineraryDto,
  ) {
    if (
      source.revision !== dto.sourceRevision ||
      (source.saved?.revision ?? 0) !== dto.revision
    ) {
      throw new ConflictException(MESSAGES.BOARDS.WORKSPACE_CONFLICT);
    }
  }

  private async prepare(
    boardId: string,
    user: AuthUser,
    dto: GenerateItineraryDto,
  ) {
    const { board } = await this.boards.requireWorkspaceMember(
      boardId,
      user,
      'EDITOR',
    );
    const source = await this.source(board);
    this.assertRevision(source, dto);
    if (dto.settings.startTime >= dto.settings.endTime) {
      throw new BadRequestException(MESSAGES.BOARDS.INVALID_DAILY_HOURS);
    }
    const input = source.days
      .filter((day) => !dto.dayId || day.id === dto.dayId)
      .map((day) => ({
        ...day,
        accommodation:
          dto.settings.includeAccommodation === false
            ? null
            : day.accommodation,
        spendingMinor: dto.settings.includeExpenses ? day.spendingMinor : null,
        spendingCurrency: dto.settings.includeExpenses
          ? day.spendingCurrency
          : null,
      }));
    if (dto.dayId && !input.length)
      throw new NotFoundException(MESSAGES.BOARDS.SECTION_NOT_IN_BOARD);
    const minutes: Record<string, number> = {};
    if (dto.settings.includeTravel && dto.settings.travelMode !== 'transit') {
      const routed = input.filter((day) => day.stops.length > 1).slice(0, 12);
      const stops = new Map(
        source.sections.map(({ id, items }) => [id, items]),
      );
      for (let i = 0; i < routed.length; i += 4) {
        await Promise.all(
          routed.slice(i, i + 4).map(async (day) => {
            const route = await this.driving
              .forStops(stops.get(day.id) ?? [], dto.settings.travelMode)
              .catch(() => null);
            if (route?.status === 'ready') {
              for (const leg of route.legs)
                minutes[leg.fromId + ':' + leg.toId] = Math.ceil(
                  leg.durationSeconds / 60,
                );
            }
          }),
        );
      }
    }
    const plan = generateTripItinerary(
      input,
      source.unassigned,
      dto.settings,
      minutes,
      dto.replaceManual ? null : source.saved?.plan,
    );
    return { plan, source };
  }

  async preview(boardId: string, user: AuthUser, dto: GenerateItineraryDto) {
    return (await this.prepare(boardId, user, dto)).plan;
  }

  private async syncOrder(
    tx: BoardTransaction,
    source: Awaited<ReturnType<TripItineraryService['source']>>,
    plan: ItineraryPlan,
    respectOrder: boolean,
  ) {
    const pending = new Set(source.unassigned.map(({ id }) => id));
    for (const day of plan.days) {
      const section = source.sections.find(({ id }) => day.id === id);
      if (!section) continue;
      const newOrder = day.entries
        .filter((entry) => entry.kind === 'visit')
        .flatMap((entry) => entry.itemId ?? []);
      const assignments = newOrder.filter((id) => pending.has(id));
      if (respectOrder) {
        let position =
          Math.max(-1, ...section.items.map((item) => item.position)) + 1;
        for (const id of assignments) {
          await tx
            .update(boardItems)
            .set({ sectionId: day.id, position: position++, date: day.date })
            .where(eq(boardItems.id, id));
        }
        continue;
      }
      let visit = 0;
      const items = section.items.map((item) =>
        isDestination(item) ? newOrder[visit++] : item.id,
      );
      items.push(...newOrder.slice(visit));
      const original = new Map(
        section.items.map((item) => [item.id, item.position]),
      );
      for (const [position, itemId] of items.entries()) {
        if (original.get(itemId) !== position) {
          await tx
            .update(boardItems)
            .set({ sectionId: day.id, position, date: day.date })
            .where(eq(boardItems.id, itemId));
        }
      }
    }
  }

  async generate(boardId: string, user: AuthUser, dto: GenerateItineraryDto) {
    const { plan } = await this.prepare(boardId, user, dto);
    await this.db.transaction(async (tx) => {
      const { board } = await this.boards.requireWorkspaceMember(
        boardId,
        user,
        'EDITOR',
        tx,
      );
      const source = await this.source(board, tx);
      this.assertRevision(source, dto);
      await this.syncOrder(tx, source, plan, dto.settings.respectOrder);
      const current = await this.source(board, tx);
      const selectedDay = dto.dayId;
      const previous = source.saved;
      const merged =
        selectedDay && previous
          ? {
              ...plan,
              days: source.days.flatMap(({ id }) => {
                const day = (
                  id === selectedDay ? plan.days : previous.plan.days
                ).find((candidate) => candidate.id === id);
                return day ?? [];
              }),
              warnings: [
                ...previous.plan.warnings.filter(
                  ({ dayId }) => dayId !== selectedDay,
                ),
                ...plan.warnings,
              ],
            }
          : plan;
      const remainsOutdated =
        selectedDay && previous && previous.sourceRevision !== source.revision;
      const values = {
        revision: dto.revision + 1,
        settings: dto.settings,
        plan: merged,
        sourceRevision: remainsOutdated
          ? previous.sourceRevision
          : current.revision,
        updatedAt: new Date(),
      };
      await tx
        .insert(boardItineraries)
        .values({ boardId, ...values })
        .onConflictDoUpdate({ target: boardItineraries.boardId, set: values });
    });
    return this.detail(boardId, user);
  }

  async edit(boardId: string, user: AuthUser, dto: EditItineraryDto) {
    await this.db.transaction(async (tx) => {
      const { board } = await this.boards.requireWorkspaceMember(
        boardId,
        user,
        'EDITOR',
        tx,
      );
      const source = await this.source(board, tx);
      if (!source.saved || source.saved.revision !== dto.revision) {
        throw new ConflictException(MESSAGES.BOARDS.WORKSPACE_CONFLICT);
      }
      const { plan, settings } = source.saved;
      const entryId = dto.removeId ?? dto.entry?.id;
      const previousDay = plan.days.find((day) =>
        day.entries.some((entry) => entry.id === entryId),
      );
      const previous = previousDay?.entries.find(
        (entry) => entry.id === entryId,
      );
      if (entryId && !previous)
        throw new NotFoundException(MESSAGES.BOARDS.ITINERARY_ENTRY_NOT_FOUND);
      if (dto.entry) {
        const { dayId, id, ...edit } = dto.entry;
        const day = plan.days.find((candidate) => candidate.id === dayId);
        if (!day)
          throw new NotFoundException(MESSAGES.BOARDS.SECTION_NOT_IN_BOARD);
        if (previousDay && previous)
          previousDay.entries = previousDay.entries.filter(
            (entry) => entry.id !== previous.id,
          );
        day.entries = sortItinerary([
          ...day.entries,
          {
            ...previous,
            ...edit,
            id: id ?? randomUUID(),
            itemId: previous?.itemId ?? null,
            locked: Boolean(edit.startTime),
            manual: true,
          },
        ]);
      } else if (previousDay && previous) {
        previousDay.entries = previousDay.entries.filter(
          (entry) => entry.id !== previous.id,
        );
      } else {
        throw new BadRequestException(
          MESSAGES.BOARDS.ITINERARY_ENTRY_NOT_FOUND,
        );
      }
      plan.warnings = [
        ...plan.warnings.filter(
          (warning) =>
            warning.code !== 'time-conflict' && warning.code !== 'overbooked',
        ),
        ...plan.days.flatMap((day) => scheduleConflicts(day, settings)),
      ];
      await tx
        .update(boardItineraries)
        .set({ plan, revision: dto.revision + 1, updatedAt: new Date() })
        .where(eq(boardItineraries.boardId, boardId));
    });
    return this.detail(boardId, user);
  }

  async publish(boardId: string, user: AuthUser, options: ShareItineraryDto) {
    const token = randomBytes(24).toString('base64url');
    await this.db.transaction(async (tx) => {
      const { board } = await this.boards.requireWorkspaceMember(
        boardId,
        user,
        'OWNER',
        tx,
      );
      if (board.visibility !== 'PUBLIC' || board.archivedAt) {
        throw new BadRequestException(MESSAGES.BOARDS.ITINERARY_SHARE_PRIVATE);
      }
      const presentation = await this.buildPresentation(board, options, tx);
      const values = {
        tokenHash: digest(token),
        presentation,
        createdAt: new Date(),
      };
      await tx
        .insert(boardItineraryShares)
        .values({ boardId, ...values })
        .onConflictDoUpdate({
          target: boardItineraryShares.boardId,
          set: values,
        });
    });
    return { token };
  }

  async privatePresentation(boardId: string, user: AuthUser) {
    const { board } = await this.boards.requireWorkspaceMember(boardId, user);
    return this.buildPresentation(board, {
      notes: true,
      travelers: true,
      budget: true,
      map: true,
    });
  }

  private async buildPresentation(
    board: schema.Board,
    options: ShareItineraryDto,
    db: Pick<NodePgDatabase<typeof schema>, 'query' | 'select'> = this.db,
  ): Promise<ItineraryPresentation> {
    const source = await this.source(board, db);
    const { plan } = source.saved ?? {
      plan: generateTripItinerary(source.days, [], {
        ...DEFAULT_ITINERARY_SETTINGS,
        includeTravel: false,
      }),
    };
    const budget =
      options.budget || options.travelers
        ? await this.budget.snapshot(board, db)
        : null;
    const {
      title,
      destination,
      description,
      coverImageUrl,
      coverCredit,
      startDate,
      endDate,
    } = board;
    return {
      title,
      destination,
      description,
      coverImageUrl,
      coverCredit,
      startDate,
      endDate,
      travelers:
        options.travelers && budget
          ? budget.travelers.map(({ name, avatarUrl }) => ({ name, avatarUrl }))
          : [],
      days: plan.days.map(
        ({
          title,
          date,
          notes,
          accommodation,
          spendingMinor,
          spendingCurrency,
        }) => ({
          title,
          date,
          notes: options.notes ? notes : null,
          accommodation: options.notes ? accommodation : null,
          spendingMinor: options.budget ? spendingMinor : null,
          spendingCurrency: options.budget ? spendingCurrency : null,
        }),
      ),
      entries: plan.days.flatMap((day, index) =>
        day.entries
          .filter((entry) => options.notes || entry.kind !== 'activity')
          .map(
            ({
              title,
              kind,
              startTime,
              durationMinutes,
              notes,
              imageUrl,
              photoCredit,
            }) => ({
              day: index,
              entry: {
                title,
                kind,
                startTime,
                durationMinutes,
                notes: options.notes ? notes : null,
                imageUrl,
                photoCredit,
              },
            }),
          ),
      ),
      budget:
        options.budget && budget
          ? {
              currency: budget.settings.currency,
              estimate: budget.summary.estimate,
              actual: budget.summary.actual,
            }
          : null,
      places: options.map
        ? visitingOrder(source.sections).flatMap(({ item, number }) =>
            item.lat === null || item.lng === null
              ? []
              : [
                  {
                    name: item.title,
                    latitude: item.lat,
                    longitude: item.lng,
                    sequence: number,
                  },
                ],
          )
        : [],
    };
  }

  async revoke(boardId: string, user: AuthUser) {
    await this.db.transaction(async (tx) => {
      await this.boards.requireWorkspaceMember(boardId, user, 'OWNER', tx);
      await tx
        .delete(boardItineraryShares)
        .where(eq(boardItineraryShares.boardId, boardId));
    });
    return { revoked: true };
  }

  async publication(boardId: string, user: AuthUser) {
    await this.boards.requireWorkspaceMember(boardId, user, 'OWNER');
    const found = await this.db.query.boardItineraryShares.findFirst({
      where: eq(boardItineraryShares.boardId, boardId),
      columns: { createdAt: true },
    });
    return { publishedAt: found?.createdAt ?? null };
  }

  async publicPresentation(token: string) {
    if (!/^[A-Za-z0-9_-]{32}$/.test(token))
      throw new NotFoundException(MESSAGES.BOARDS.ITINERARY_SHARE_NOT_FOUND);
    const [share] = await this.db
      .select({ presentation: boardItineraryShares.presentation })
      .from(boardItineraryShares)
      .innerJoin(boards, eq(boards.id, boardItineraryShares.boardId))
      .where(
        and(
          eq(boardItineraryShares.tokenHash, digest(token)),
          eq(boards.visibility, 'PUBLIC'),
          isNull(boards.archivedAt),
        ),
      );
    if (!share)
      throw new NotFoundException(MESSAGES.BOARDS.ITINERARY_SHARE_NOT_FOUND);
    return share.presentation;
  }
}
