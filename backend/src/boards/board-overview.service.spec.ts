import { NotFoundException } from '@nestjs/common';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { AuthUser } from '../auth/auth.service';
import * as schema from '../db/schema';
import { BoardsService } from './boards.service';
import { BoardOverviewService } from './board-overview.service';

function queryResult<T>(rows: T[]) {
  const query: Record<string, unknown> = {};
  for (const method of [
    'from',
    'leftJoin',
    'innerJoin',
    'where',
    'groupBy',
    'orderBy',
    'limit',
  ]) {
    query[method] = jest.fn(() => query);
  }
  query.then = (
    resolve: (value: T[]) => unknown,
    reject?: (reason: unknown) => unknown,
  ) => Promise.resolve(rows).then(resolve, reject);
  return query;
}

function setup(role: 'OWNER' | 'EDITOR' | 'VIEWER' | null) {
  const board = {
    id: 'board-id',
    title: 'Weekend in Jaipur',
    description: 'A short plan',
    destination: 'Jaipur',
    coverImageUrl: null,
    coverCredit: null,
    visibility: 'PUBLIC',
    experienceType: 'TRIP',
    startDate: '2026-12-20',
    endDate: '2026-12-21',
    startTime: null,
    endTime: null,
    completedAt: null,
    archivedAt: null,
    owner: { id: 'owner-id', name: 'Owner', avatarUrl: null },
  };
  const findFirst = jest.fn().mockResolvedValue(board);
  const query = {
    boards: { findFirst },
    boardBudgets: {
      findFirst: jest
        .fn()
        .mockResolvedValue({ currency: 'INR', limitMinor: 500000 }),
    },
    boardItineraries: {
      findFirst: jest.fn().mockResolvedValue({ revision: 2 }),
    },
    boardAnnouncements: {
      findFirst: jest
        .fn()
        .mockResolvedValue({ title: 'Meet at 9', content: 'At the station' }),
    },
  };
  const selections: unknown[][] = [
    [
      { id: 'day-1', title: 'Day 1', isUnscheduled: false, places: 1 },
      { id: 'later', title: 'Unscheduled', isUnscheduled: true, places: 1 },
    ],
    [
      {
        id: 'place-1',
        title: 'Amber Fort',
        imageUrl: null,
        isUnscheduled: false,
        photoCredit: null,
        lat: 26.98,
        lng: 75.85,
        canvasX: 10,
        canvasY: 20,
      },
      {
        id: 'place-2',
        title: 'Saved idea',
        imageUrl: null,
        isUnscheduled: true,
        photoCredit: null,
        lat: null,
        lng: null,
        canvasX: 80,
        canvasY: 40,
      },
    ],
    [{ places: 2, scheduled: 1 }],
    [{ total: 3 }],
    [{ id: 'member-id', name: 'Member', avatarUrl: null }],
    [{ total: 3, completed: 1 }],
  ];
  const select = jest.fn(() => queryResult(selections.shift() ?? []));
  const db = { query, select } as unknown as NodePgDatabase<typeof schema>;
  const boards = {
    getRole: jest.fn().mockResolvedValue(role),
  } as unknown as BoardsService;
  return {
    service: new BoardOverviewService(db, boards),
    query,
    select,
    board,
  };
}

describe('BoardOverviewService', () => {
  it('returns a compact member projection with scheduled sequences and unscheduled places separated', async () => {
    const { service } = setup('EDITOR');
    const overview = await service.get('board-id', {
      id: 'member-id',
    } as AuthUser);

    expect(overview.role).toBe('EDITOR');
    expect(overview.memberCount).toBe(3);
    expect(overview.placeCount).toBe(2);
    expect(overview.days).toHaveLength(1);
    expect(overview.places.map(({ sequence }) => sequence)).toEqual([1, null]);
    expect(overview.budget).toEqual({ currency: 'INR', limitMinor: 500000 });
    expect(overview.checklist).toEqual({ total: 3, completed: 1 });
    expect(overview.travelers).toHaveLength(1);
    expect(JSON.stringify(overview)).not.toContain('estimatedCost');
    expect(JSON.stringify(overview)).not.toContain('private note');
  });

  it('omits member-only summaries for a public visitor', async () => {
    const { service, query, select } = setup(null);
    const overview = await service.get('board-id');

    expect(overview.role).toBeNull();
    expect(overview.travelers).toEqual([]);
    expect(overview.budget).toBeNull();
    expect(overview.checklist).toBeNull();
    expect(overview.itineraryRevision).toBeNull();
    expect(overview.announcement).toBeNull();
    expect(select).toHaveBeenCalledTimes(4);
    expect(query.boardBudgets.findFirst).not.toHaveBeenCalled();
  });

  it('hides private boards from non-members', async () => {
    const { service, query, board } = setup(null);
    query.boards.findFirst.mockResolvedValue({
      ...board,
      visibility: 'PRIVATE',
    });

    await expect(service.get('board-id')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
