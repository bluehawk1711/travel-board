import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, eq, inArray, or, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { DESTINATION_TYPES, tripDateAt } from '../../../shared/index';
import type { BoardOverview, TripCoverCredit } from '../../../shared/index';
import type { AuthUser } from '../auth/auth.service';
import { MESSAGES } from '../common/messages';
import { PG_CONNECTION } from '../db/dbProvider';
import * as schema from '../db/schema';
import { BoardsService } from './boards.service';

@Injectable()
export class BoardOverviewService {
  constructor(
    @Inject(PG_CONNECTION) private readonly db: NodePgDatabase<typeof schema>,
    private readonly boards: BoardsService,
  ) {}

  async get(boardId: string, viewer?: AuthUser): Promise<BoardOverview> {
    const {
      boards,
      boardItems,
      boardSections,
      boardMembers,
      users,
      boardBudgets,
      boardChecklistGroups,
      boardChecklistTasks,
      boardAnnouncements,
      boardItineraries,
    } = schema;
    const board = await this.db.query.boards.findFirst({
      where: eq(boards.id, boardId),
      columns: {
        id: true,
        title: true,
        description: true,
        destination: true,
        coverImageUrl: true,
        coverCredit: true,
        visibility: true,
        experienceType: true,
        startDate: true,
        endDate: true,
        startTime: true,
        endTime: true,
        completedAt: true,
        archivedAt: true,
      },
      with: { owner: { columns: { id: true, name: true, avatarUrl: true } } },
    });
    if (!board) throw new NotFoundException(MESSAGES.BOARDS.NOT_FOUND);
    const role = await this.boards.getRole(boardId, viewer?.id);
    if (!role && (board.visibility === 'PRIVATE' || board.archivedAt))
      throw new NotFoundException(MESSAGES.BOARDS.NOT_FOUND);

    const destination = and(
      eq(boardItems.boardId, boardId),
      inArray(boardItems.type, [...DESTINATION_TYPES]),
    );
    const [
      days,
      places,
      counts,
      memberCounts,
      travelers,
      budget,
      checklist,
      itinerary,
      announcement,
    ] = await Promise.all([
      this.db
        .select({
          id: boardSections.id,
          title: boardSections.title,
          isUnscheduled: boardSections.isUnscheduled,
          places: sql<number>`count(${boardItems.id})::int`,
        })
        .from(boardSections)
        .leftJoin(
          boardItems,
          and(eq(boardItems.sectionId, boardSections.id), destination),
        )
        .where(eq(boardSections.boardId, boardId))
        .groupBy(boardSections.id)
        .orderBy(
          asc(boardSections.isUnscheduled),
          asc(boardSections.position),
          asc(boardSections.id),
        ),
      this.db
        .select({
          id: boardItems.id,
          title: boardItems.title,
          imageUrl: boardItems.imageUrl,
          isUnscheduled: boardSections.isUnscheduled,
          photoCredit: sql<TripCoverCredit | null>`${boardItems.visit}->'photoCredit'`,
          lat: boardItems.lat,
          lng: boardItems.lng,
          canvasX: boardItems.canvasX,
          canvasY: boardItems.canvasY,
        })
        .from(boardItems)
        .innerJoin(boardSections, eq(boardSections.id, boardItems.sectionId))
        .where(destination)
        .orderBy(
          asc(boardSections.isUnscheduled),
          asc(boardSections.position),
          asc(boardItems.position),
          asc(boardItems.id),
        )
        .limit(8),
      this.db
        .select({
          places: sql<number>`count(*)::int`,
          scheduled: sql<number>`count(*) filter (where not ${boardSections.isUnscheduled})::int`,
        })
        .from(boardItems)
        .innerJoin(boardSections, eq(boardSections.id, boardItems.sectionId))
        .where(destination),
      this.db
        .select({ total: sql<number>`count(*)::int` })
        .from(boardMembers)
        .where(eq(boardMembers.boardId, boardId)),
      role
        ? this.db
            .select({
              id: users.id,
              name: users.name,
              avatarUrl: users.avatarUrl,
            })
            .from(boardMembers)
            .innerJoin(users, eq(users.id, boardMembers.userId))
            .where(eq(boardMembers.boardId, boardId))
            .orderBy(asc(boardMembers.createdAt), asc(users.id))
            .limit(12)
        : Promise.resolve([]),
      role
        ? this.db.query.boardBudgets.findFirst({
            where: eq(boardBudgets.boardId, boardId),
            columns: { currency: true, limitMinor: true },
          })
        : Promise.resolve(undefined),
      role
        ? this.db
            .select({
              total: sql<number>`count(*)::int`,
              completed: sql<number>`count(*) filter (where ${boardChecklistTasks.completed})::int`,
            })
            .from(boardChecklistTasks)
            .innerJoin(
              boardChecklistGroups,
              eq(boardChecklistGroups.id, boardChecklistTasks.groupId),
            )
            .where(
              and(
                eq(boardChecklistGroups.boardId, boardId),
                or(
                  eq(boardChecklistGroups.visibility, 'SHARED'),
                  eq(boardChecklistGroups.createdBy, viewer!.id),
                ),
              ),
            )
        : Promise.resolve([]),
      role
        ? this.db.query.boardItineraries.findFirst({
            where: eq(boardItineraries.boardId, boardId),
            columns: { revision: true },
          })
        : Promise.resolve(undefined),
      role
        ? this.db.query.boardAnnouncements.findFirst({
            where: and(
              eq(boardAnnouncements.boardId, boardId),
              eq(boardAnnouncements.pinned, true),
            ),
            columns: { title: true, content: true },
          })
        : Promise.resolve(undefined),
    ]);

    return {
      ...board,
      completedAt: board.completedAt?.toISOString() ?? null,
      archivedAt: board.archivedAt?.toISOString() ?? null,
      role,
      memberCount: Number(memberCounts[0].total),
      placeCount: Number(counts[0].places),
      scheduledCount: Number(counts[0].scheduled),
      days: days
        .filter((day) => !day.isUnscheduled)
        .map((day, index) => ({
          id: day.id,
          title: day.title,
          number: index + 1,
          date: board.startDate ? tripDateAt(board.startDate, index) : null,
          places: Number(day.places),
        })),
      places: places.map(({ isUnscheduled, ...place }, index) => ({
        ...place,
        sequence: isUnscheduled ? null : index + 1,
      })),
      travelers,
      budget: budget ?? null,
      checklist: checklist[0] ?? null,
      itineraryRevision: itinerary?.revision ?? null,
      announcement: announcement
        ? {
            title: announcement.title,
            content: announcement.content.slice(0, 400),
          }
        : null,
    };
  }
}
