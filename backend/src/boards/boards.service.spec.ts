import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { BoardsService } from './boards.service';
import { CountersService } from '../counters/counters.service';
import { PG_CONNECTION } from '../db/dbProvider';
import { REDIS_CLIENT } from '../common/redis/redis.constants';

describe('BoardsService', () => {
  let service: BoardsService;

  const mockDb = {
    query: {
      boards: { findFirst: jest.fn() },
      boardMembers: { findFirst: jest.fn() },
      boardSections: { findFirst: jest.fn() },
      boardItems: { findFirst: jest.fn(), findMany: jest.fn() },
      boardSaves: { findFirst: jest.fn() },
      boardCategories: { findFirst: jest.fn(), findMany: jest.fn() },
    },
    select: jest.fn(),
    insert: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    execute: jest.fn(),
    transaction: jest.fn(),
  };

  const mockRedis = {
    incr: jest.fn().mockResolvedValue(1),
    zrem: jest.fn(),
    sadd: jest.fn(),
  };

  const mockCountersService = {
    likeCount: jest.fn().mockResolvedValue(0),
    saveCount: jest.fn().mockResolvedValue(0),
    didUserLike: jest.fn().mockResolvedValue(false),
    toggleLike: jest.fn(),
    toggleSave: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BoardsService,
        { provide: PG_CONNECTION, useValue: mockDb },
        { provide: REDIS_CLIENT, useValue: mockRedis },
        { provide: CountersService, useValue: mockCountersService },
      ],
    }).compile();

    service = module.get(BoardsService);
  });

  describe('findOne', () => {
    it('should throw NotFoundException for non-existent board', async () => {
      mockDb.query.boards.findFirst.mockResolvedValue(null);

      await expect(service.findOne('nonexistent')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw NotFoundException for private board without membership', async () => {
      mockDb.query.boards.findFirst.mockResolvedValue({
        id: 'board-1',
        visibility: 'PRIVATE',
        ownerId: 'owner-1',
      });
      mockDb.query.boardMembers.findFirst.mockResolvedValue(null);
      mockDb.select.mockResolvedValue([{ count: 0 }]);

      await expect(
        service.findOne('board-1', {
          id: 'user-1',
          email: 'test@test.com',
          name: 'Test',
          bio: null,
          avatarUrl: null,
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('should return board with counts', async () => {
      mockDb.query.boards.findFirst.mockResolvedValue({
        id: 'board-1',
        visibility: 'PUBLIC',
        ownerId: 'owner-1',
        title: 'Test Board',
        description: null,
        coverImageUrl: null,
        destination: null,
        boardType: 'FREEFORM',
        startDate: null,
        endDate: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        owner: { id: 'owner-1', name: 'Owner', avatarUrl: null },
        sections: [],
      });
      mockDb.select.mockReturnValue({
        from: jest.fn().mockReturnValue({
          where: jest.fn().mockResolvedValue([{ count: 0 }]),
        }),
      });

      const result = await service.findOne('board-1');
      expect(result.id).toBe('board-1');
      expect(result.title).toBe('Test Board');
    });
  });

  describe('taxonomy', () => {
    const user = {
      id: 'owner-1',
      email: 'test@test.com',
      name: 'Test',
      bio: null,
      avatarUrl: null,
    };

    it('rejects an unknown or inactive category on update', async () => {
      mockDb.query.boards.findFirst.mockResolvedValue({ ownerId: 'owner-1' });
      mockDb.query.boardCategories.findFirst.mockResolvedValue(null);

      await expect(
        service.update('board-1', user, {
          categoryId: '55555555-5555-4555-8555-555555555555',
        }),
      ).rejects.toThrow(BadRequestException);
      expect(mockDb.update).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('should throw NotFoundException for non-existent board', async () => {
      mockDb.query.boards.findFirst.mockResolvedValue(null);

      await expect(
        service.remove('nonexistent', {
          id: 'user-1',
          email: 'test@test.com',
          name: 'Test',
          bio: null,
          avatarUrl: null,
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw ForbiddenException for non-owner member', async () => {
      mockDb.query.boards.findFirst.mockResolvedValue({
        id: 'board-1',
        ownerId: 'owner-1',
      });
      mockDb.query.boardMembers.findFirst.mockResolvedValue({
        userId: 'user-2',
        role: 'VIEWER',
      });

      await expect(
        service.remove('board-1', {
          id: 'user-2',
          email: 'other@test.com',
          name: 'Other',
          bio: null,
          avatarUrl: null,
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should throw NotFoundException for non-member (board stays hidden)', async () => {
      mockDb.query.boards.findFirst.mockResolvedValue({
        id: 'board-1',
        ownerId: 'owner-1',
      });
      mockDb.query.boardMembers.findFirst.mockResolvedValue(null);

      await expect(
        service.remove('board-1', {
          id: 'user-2',
          email: 'other@test.com',
          name: 'Other',
          bio: null,
          avatarUrl: null,
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('moveItem (cross-day drag)', () => {
    const owner = {
      id: 'owner-1',
      email: 'owner@test.com',
      name: 'Owner',
      bio: null,
      avatarUrl: null,
    };
    const viewer = { ...owner, id: 'user-2' };
    const board = { id: 'board-1', ownerId: owner.id, startDate: '2030-02-16' };
    const item = {
      id: 'item-1',
      boardId: board.id,
      sectionId: 'sec-1',
      position: 0,
      date: '2030-02-16',
    };
    const days = [
      { id: 'sec-1', boardId: board.id },
      { id: 'sec-2', boardId: board.id },
    ];
    const sibling = (id: string, sectionId: string, position: number) => ({
      id,
      sectionId,
      position,
    });

    function useTransaction(rows: ReturnType<typeof sibling>[], saved = item) {
      const set = jest
        .fn<unknown, [Record<string, unknown>]>()
        .mockReturnValue({
          where: jest.fn().mockReturnValue({
            returning: jest.fn().mockResolvedValue([saved]),
          }),
        });
      const lockBoard = jest.fn().mockResolvedValue([board]);
      const lockItems = jest.fn().mockResolvedValue(rows);
      const tx = {
        query: {
          boardItems: { findFirst: jest.fn().mockResolvedValue(item) },
          boardSections: { findMany: jest.fn().mockResolvedValue(days) },
          boardMembers: {
            findFirst: jest.fn().mockResolvedValue({ role: 'VIEWER' }),
          },
        },
        select: jest.fn().mockReturnValue({
          from: jest.fn().mockReturnValue({
            where: jest.fn().mockReturnValue({
              for: lockBoard,
              orderBy: jest.fn().mockReturnValue({ for: lockItems }),
            }),
          }),
        }),
        update: jest.fn().mockReturnValue({ set }),
      };
      mockDb.query.boardItems.findFirst.mockResolvedValue(item);
      mockDb.transaction.mockImplementation(
        (cb: (t: typeof tx) => Promise<unknown>) => cb(tx),
      );
      return { tx, set, lockBoard, lockItems };
    }

    it('moves an item into another section and closes the source gap', async () => {
      const { set, lockBoard, lockItems } = useTransaction(
        [
          item,
          sibling('item-0', 'sec-1', 1),
          sibling('item-b', 'sec-2', 0),
          sibling('item-c', 'sec-2', 1),
        ],
        { ...item, sectionId: 'sec-2', position: 1, date: '2030-02-17' },
      );

      const result = await service.moveItem(owner, item.id, {
        sectionId: 'sec-2',
        beforeId: 'item-c',
      });

      expect(result).toMatchObject({
        id: item.id,
        sectionId: 'sec-2',
        position: 1,
        date: '2030-02-17',
      });
      expect(lockBoard).toHaveBeenCalledWith('update');
      expect(lockItems).toHaveBeenCalledWith('update');
      expect(set.mock.calls.map(([value]) => value)).toEqual([
        { sectionId: 'sec-2', position: 1, date: '2030-02-17' },
        { position: 2 },
        { position: 0 },
      ]);
    });

    it('reorders inside the day without changing the scheduled date', async () => {
      const { set } = useTransaction([item, sibling('item-b', 'sec-1', 1)]);
      await service.moveItem(owner, item.id, {
        sectionId: 'sec-1',
        position: 1,
      });
      expect(set.mock.calls.map(([value]) => value)).toEqual([
        { sectionId: 'sec-1', position: 1, date: '2030-02-16' },
        { position: 0 },
      ]);
    });

    it('rejects a viewer before updating any rows', async () => {
      const { set } = useTransaction([]);
      await expect(
        service.moveItem(viewer, item.id, { sectionId: 'sec-2' }),
      ).rejects.toThrow(ForbiddenException);
      expect(set).not.toHaveBeenCalled();
    });

    it('rejects an unrelated section and stale placement expectations', async () => {
      const { set } = useTransaction([]);
      await expect(
        service.moveItem(owner, item.id, { sectionId: 'sec-x' }),
      ).rejects.toThrow(BadRequestException);
      await expect(
        service.moveItem(owner, item.id, {
          sectionId: 'sec-2',
          expectedPosition: 2,
        }),
      ).rejects.toThrow(ConflictException);
      expect(set).not.toHaveBeenCalled();
    });
  });

  describe('updateCanvasNodes', () => {
    const owner = {
      id: 'owner-1',
      email: 'owner@test.com',
      name: 'Owner',
      bio: null,
      avatarUrl: null,
    };
    const viewer = {
      id: 'user-2',
      email: 'viewer@test.com',
      name: 'Viewer',
      bio: null,
      avatarUrl: null,
    };

    const stubTransaction = (
      row: unknown,
      nodes = [
        { id: 'item-1', x: 0, y: 0 },
        { id: 'item-2', x: 30, y: 10 },
      ],
    ) => {
      const returning = jest.fn().mockResolvedValue([row]);
      const tx = {
        query: mockDb.query,
        select: jest
          .fn()
          .mockReturnValueOnce({
            from: jest.fn().mockReturnValue({
              where: jest.fn().mockReturnValue({
                for: jest
                  .fn()
                  .mockResolvedValue([{ id: 'board-1', ownerId: owner.id }]),
              }),
            }),
          })
          .mockReturnValueOnce({
            from: jest.fn().mockReturnValue({
              where: jest.fn().mockReturnValue({
                orderBy: jest
                  .fn()
                  .mockReturnValue({ for: jest.fn().mockResolvedValue(nodes) }),
              }),
            }),
          }),
        update: jest.fn().mockReturnValue({
          set: jest.fn().mockReturnValue({
            where: jest.fn().mockReturnValue({ returning }),
          }),
        }),
      };
      mockDb.transaction.mockImplementation(
        (fn: (trx: typeof tx) => Promise<unknown>) => fn(tx),
      );
      return tx;
    };

    it('rejects a VIEWER before writing anything', async () => {
      mockDb.query.boardMembers.findFirst.mockResolvedValue({
        userId: 'user-2',
        role: 'VIEWER',
      });
      const tx = stubTransaction(null);

      await expect(
        service.updateCanvasNodes('board-1', viewer, {
          nodes: [{ id: 'item-1', x: 10, y: 20 }],
        }),
      ).rejects.toThrow(ForbiddenException);
      expect(tx.update).not.toHaveBeenCalled();
    });

    it('rejects the whole batch when one item belongs to another board', async () => {
      const tx = stubTransaction(null, [{ id: 'item-1', x: 0, y: 0 }]);

      await expect(
        service.updateCanvasNodes('board-1', owner, {
          nodes: [
            { id: 'item-1', x: 10 },
            { id: 'item-2', x: 30 },
          ],
        }),
      ).rejects.toThrow(BadRequestException);
      expect(tx.update).not.toHaveBeenCalled();
    });

    it('writes every node in one transaction and returns the updated rows', async () => {
      const tx = stubTransaction({ id: 'item-1', canvasX: 12, zIndex: 3 });

      const result = await service.updateCanvasNodes('board-1', owner, {
        nodes: [
          { id: 'item-1', x: 12, y: 34, zIndex: 3 },
          { id: 'item-2', w: 240, h: 180, rotation: 15 },
        ],
      });

      expect(mockDb.transaction).toHaveBeenCalledTimes(1);
      expect(tx.update).toHaveBeenCalledTimes(2);
      expect(result).toHaveLength(2);
    });

    it('rejects stale positions for the full batch before writing', async () => {
      const tx = stubTransaction(null);
      await expect(
        service.updateCanvasNodes('board-1', owner, {
          nodes: [
            { id: 'item-1', x: 10, expectedX: 0 },
            { id: 'item-2', x: 25, expectedX: 0 },
          ],
        }),
      ).rejects.toThrow(ConflictException);
      expect(tx.update).not.toHaveBeenCalled();
    });
  });

  describe('updateSectionFrame', () => {
    const owner = {
      id: 'owner-1',
      email: 'owner@test.com',
      name: 'Owner',
      bio: null,
      avatarUrl: null,
    };

    it('rejects a section from another board', async () => {
      mockDb.query.boards.findFirst.mockResolvedValue({
        id: 'board-1',
        ownerId: 'owner-1',
      });
      mockDb.query.boardSections.findFirst.mockResolvedValue({
        id: 'sec-1',
        boardId: 'board-2',
      });

      await expect(
        service.updateSectionFrame('board-1', 'sec-1', owner, { canvasX: 0 }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects an empty frame body', async () => {
      mockDb.query.boards.findFirst.mockResolvedValue({
        id: 'board-1',
        ownerId: 'owner-1',
      });
      mockDb.query.boardSections.findFirst.mockResolvedValue({
        id: 'sec-1',
        boardId: 'board-1',
      });

      await expect(
        service.updateSectionFrame('board-1', 'sec-1', owner, {}),
      ).rejects.toThrow(BadRequestException);
    });

    it('stores the frame geometry', async () => {
      mockDb.query.boards.findFirst.mockResolvedValue({
        id: 'board-1',
        ownerId: 'owner-1',
      });
      mockDb.query.boardSections.findFirst.mockResolvedValue({
        id: 'sec-1',
        boardId: 'board-1',
      });
      const returning = jest
        .fn()
        .mockResolvedValue([{ id: 'sec-1', canvasX: 80, canvasY: 120 }]);
      mockDb.update.mockReturnValue({
        set: jest.fn().mockReturnValue({
          where: jest.fn().mockReturnValue({ returning }),
        }),
      });

      const result = await service.updateSectionFrame(
        'board-1',
        'sec-1',
        owner,
        { canvasX: 80, canvasY: 120 },
      );
      expect(result.canvasX).toBe(80);
    });
  });

  describe('toggleLike', () => {
    it('should throw NotFoundException for non-visible board', async () => {
      mockDb.query.boards.findFirst.mockResolvedValue(null);

      await expect(
        service.toggleLike('nonexistent', {
          id: 'user-1',
          email: 'test@test.com',
          name: 'Test',
          bio: null,
          avatarUrl: null,
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('batchMoveItems (bulk move/copy)', () => {
    const owner = {
      id: 'owner-1',
      email: 'owner@test.com',
      name: 'Owner',
      bio: null,
      avatarUrl: null,
    };
    const viewer = {
      id: 'user-2',
      email: 'viewer@test.com',
      name: 'Viewer',
      bio: null,
      avatarUrl: null,
    };

    /** `db.select(...).from(...).where(...)` → the awaited rows. */
    const mockSelectRows = (rows: Record<string, unknown>[]) => ({
      from: jest.fn().mockReturnValue({
        where: jest.fn().mockResolvedValue(rows),
      }),
    });

    /** Transaction stub: current rows + a chainable update. */
    const makeBatchTx = (current: { id: string; sectionId: string }[]) => {
      const update = jest.fn().mockImplementation(() => ({
        set: jest.fn().mockReturnValue({
          where: jest.fn().mockResolvedValue(undefined),
        }),
      }));
      const txSelect = jest.fn().mockReturnValue({
        from: jest.fn().mockReturnValue({
          where: jest.fn().mockReturnValue({
            orderBy: jest.fn().mockResolvedValue(current),
          }),
        }),
      });
      return { update, select: txSelect };
    };

    it('moves several stops into one day in a single transaction', async () => {
      mockDb.query.boards.findFirst.mockResolvedValue({
        id: 'board-1',
        ownerId: 'owner-1',
      });
      mockDb.select
        .mockReturnValueOnce(
          mockSelectRows([
            { id: 'item-1', sectionId: 'sec-1' },
            { id: 'item-2', sectionId: 'sec-1' },
          ]),
        )
        .mockReturnValueOnce(mockSelectRows([{ id: 'sec-2' }]));

      const tx = makeBatchTx([
        { id: 'item-1', sectionId: 'sec-1' },
        { id: 'item-2', sectionId: 'sec-1' },
      ]);
      mockDb.transaction.mockImplementation(
        (cb: (t: typeof tx) => Promise<unknown>) => cb(tx),
      );

      const result = await service.batchMoveItems('board-1', owner, {
        moves: [
          { itemId: 'item-1', sectionId: 'sec-2', position: 0 },
          { itemId: 'item-2', sectionId: 'sec-2', position: 1 },
        ],
      });

      expect(result.moved).toEqual(['item-1', 'item-2']);
      expect(mockDb.transaction).toHaveBeenCalledTimes(1);
      // 2 section changes + 2 positions in the destination day.
      expect(tx.update).toHaveBeenCalledTimes(4);
    });

    it('rejects a viewer (permissions live in the service layer)', async () => {
      mockDb.query.boards.findFirst.mockResolvedValue({
        id: 'board-1',
        ownerId: 'owner-1',
      });
      mockDb.query.boardMembers.findFirst.mockResolvedValue({
        userId: 'user-2',
        role: 'VIEWER',
      });

      await expect(
        service.batchMoveItems('board-1', viewer, {
          moves: [{ itemId: 'item-1', sectionId: 'sec-2' }],
        }),
      ).rejects.toThrow(ForbiddenException);
      expect(mockDb.transaction).not.toHaveBeenCalled();
    });

    it('rejects a stop that belongs to another board', async () => {
      mockDb.query.boards.findFirst.mockResolvedValue({
        id: 'board-1',
        ownerId: 'owner-1',
      });
      // Only one of the two stops came back → the other is foreign.
      mockDb.select.mockReturnValueOnce(
        mockSelectRows([{ id: 'item-1', sectionId: 'sec-1' }]),
      );

      await expect(
        service.batchMoveItems('board-1', owner, {
          moves: [
            { itemId: 'item-1', sectionId: 'sec-2' },
            { itemId: 'foreign-item', sectionId: 'sec-2' },
          ],
        }),
      ).rejects.toThrow(BadRequestException);
      expect(mockDb.transaction).not.toHaveBeenCalled();
    });

    it('rejects a batch without any move or copy', async () => {
      mockDb.query.boards.findFirst.mockResolvedValue({
        id: 'board-1',
        ownerId: 'owner-1',
      });

      await expect(
        service.batchMoveItems('board-1', owner, {}),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('saveItemToBoard (save a stop into my board)', () => {
    const owner = {
      id: 'owner-1',
      email: 'owner@test.com',
      name: 'Owner',
      bio: null,
      avatarUrl: null,
    };

    it('copies a stop from a public board into my board', async () => {
      // Source board: public, the viewer is not a member.
      mockDb.query.boardItems.findFirst.mockResolvedValue({
        id: 'item-1',
        boardId: 'source-board',
        sectionId: 'src-sec',
        type: 'PLACE',
        placeId: 'place-1',
        title: 'Ichiran Ramen',
        description: null,
        imageUrl: null,
        url: null,
        lat: 35.6,
        lng: 139.7,
        date: null,
        startTime: null,
        metadata: null,
      });
      // Calls: source board (role), source board (visibility), target board (role).
      mockDb.query.boards.findFirst
        .mockResolvedValueOnce({ id: 'source-board', ownerId: 'someone-else' })
        .mockResolvedValueOnce({
          id: 'source-board',
          ownerId: 'someone-else',
          visibility: 'PUBLIC',
        })
        .mockResolvedValueOnce({ id: 'board-1', ownerId: 'owner-1' });
      mockDb.query.boardMembers.findFirst.mockResolvedValue(null);
      mockDb.query.boardSections.findFirst.mockResolvedValue({
        id: 'sec-1',
        boardId: 'board-1',
      });
      mockDb.select.mockReturnValue({
        from: jest.fn().mockReturnValue({
          where: jest.fn().mockResolvedValue([{ id: 'item-0' }]),
        }),
      });
      mockDb.insert.mockReturnValue({
        values: jest.fn().mockReturnValue({
          returning: jest
            .fn()
            .mockResolvedValue([
              { id: 'copy-1', boardId: 'board-1', sectionId: 'sec-1' },
            ]),
        }),
      });

      const saved = await service.saveItemToBoard('item-1', owner, {
        boardId: 'board-1',
      });

      expect(saved).toMatchObject({ id: 'copy-1', boardId: 'board-1' });
      expect(mockDb.insert).toHaveBeenCalledTimes(1);
    });

    it('rejects a viewer of the destination board', async () => {
      mockDb.query.boardItems.findFirst.mockResolvedValue({
        id: 'item-1',
        boardId: 'source-board',
      });
      mockDb.query.boards.findFirst
        .mockResolvedValueOnce({ id: 'source-board', ownerId: 'someone-else' })
        .mockResolvedValueOnce({
          id: 'source-board',
          ownerId: 'someone-else',
          visibility: 'PUBLIC',
        })
        .mockResolvedValueOnce({ id: 'board-1', ownerId: 'someone-else' });
      // Source: not a member. Destination: viewer.
      mockDb.query.boardMembers.findFirst
        .mockResolvedValueOnce(null)
        .mockResolvedValue({ userId: 'owner-1', role: 'VIEWER' });

      await expect(
        service.saveItemToBoard('item-1', owner, { boardId: 'board-1' }),
      ).rejects.toThrow(ForbiddenException);
      expect(mockDb.insert).not.toHaveBeenCalled();
    });
  });

  describe('duplicateSection (copy a day with its stops)', () => {
    const owner = {
      id: 'owner-1',
      email: 'owner@test.com',
      name: 'Owner',
      bio: null,
      avatarUrl: null,
    };
    const viewer = {
      id: 'user-2',
      email: 'viewer@test.com',
      name: 'Viewer',
      bio: null,
      avatarUrl: null,
    };

    it('copies the day and its stops right after the source', async () => {
      mockDb.query.boards.findFirst.mockResolvedValue({
        id: 'board-1',
        ownerId: 'owner-1',
      });
      mockDb.query.boardSections.findFirst.mockResolvedValue({
        id: 'sec-1',
        boardId: 'board-1',
        title: 'Day 1',
        position: 0,
        color: '#E86A4C',
      });
      // The stops of the source day.
      mockDb.select.mockReturnValue({
        from: jest.fn().mockReturnValue({
          where: jest.fn().mockReturnValue({
            orderBy: jest
              .fn()
              .mockResolvedValue([
                { id: 'item-1', type: 'PLACE', title: 'Stop', position: 0 },
              ]),
          }),
        }),
      });

      const update = jest.fn().mockReturnValue({
        set: jest.fn().mockReturnValue({
          where: jest.fn().mockResolvedValue(undefined),
        }),
      });
      const insertSection = jest.fn().mockReturnValue({
        returning: jest
          .fn()
          .mockResolvedValue([
            { id: 'sec-copy', boardId: 'board-1', title: 'Day 1', position: 1 },
          ]),
      });
      const insertItems = jest.fn().mockReturnValue(undefined);
      const tx = {
        update,
        insert: jest
          .fn()
          .mockReturnValueOnce({ values: insertSection })
          .mockReturnValueOnce({ values: insertItems }),
      };
      mockDb.transaction.mockImplementation(
        (cb: (t: typeof tx) => Promise<unknown>) => cb(tx),
      );

      const result = await service.duplicateSection('board-1', 'sec-1', owner);

      expect(result).toMatchObject({ id: 'sec-copy', position: 1 });
      expect(result.itemCount).toBe(1);
      expect(tx.insert).toHaveBeenCalledTimes(2);
      // The stops are copied with the new section id.
      expect(insertItems).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({ sectionId: 'sec-copy', title: 'Stop' }),
        ]),
      );
    });

    it('rejects a viewer (permissions live in the service layer)', async () => {
      mockDb.query.boards.findFirst.mockResolvedValue({
        id: 'board-1',
        ownerId: 'someone-else',
      });
      mockDb.query.boardMembers.findFirst.mockResolvedValue({
        userId: 'user-2',
        role: 'VIEWER',
      });

      await expect(
        service.duplicateSection('board-1', 'sec-1', viewer),
      ).rejects.toThrow(ForbiddenException);
      expect(mockDb.transaction).not.toHaveBeenCalled();
    });

    it('rejects a day from another board', async () => {
      mockDb.query.boards.findFirst.mockResolvedValue({
        id: 'board-1',
        ownerId: 'owner-1',
      });
      mockDb.query.boardSections.findFirst.mockResolvedValue({
        id: 'sec-1',
        boardId: 'other-board',
        title: 'Day 1',
        position: 0,
      });

      await expect(
        service.duplicateSection('board-1', 'sec-1', owner),
      ).rejects.toThrow(BadRequestException);
      expect(mockDb.transaction).not.toHaveBeenCalled();
    });
  });

  describe('copySectionToBoard (copy a day into another board)', () => {
    const owner = {
      id: 'owner-1',
      email: 'owner@test.com',
      name: 'Owner',
      bio: null,
      avatarUrl: null,
    };
    const viewer = {
      id: 'user-2',
      email: 'viewer@test.com',
      name: 'Viewer',
      bio: null,
      avatarUrl: null,
    };

    it('copies the day and its stops into the target board', async () => {
      mockDb.query.boardSections.findFirst.mockResolvedValue({
        id: 'sec-1',
        boardId: 'board-1',
        title: 'Day 1',
        position: 0,
        color: '#E86A4C',
      });
      // Source board: owned by the caller. Target board: owned by the caller.
      mockDb.query.boards.findFirst.mockResolvedValue({
        id: 'board-1',
        ownerId: 'owner-1',
      });
      mockDb.select
        .mockReturnValueOnce({
          from: jest.fn().mockReturnValue({
            where: jest.fn().mockReturnValue({
              orderBy: jest
                .fn()
                .mockResolvedValue([
                  { id: 'item-1', type: 'PLACE', title: 'Stop', position: 0 },
                ]),
            }),
          }),
        })
        .mockReturnValueOnce({
          from: jest.fn().mockReturnValue({
            where: jest.fn().mockReturnValue({
              orderBy: jest.fn().mockReturnValue({
                limit: jest.fn().mockResolvedValue([{ position: 2 }]),
              }),
            }),
          }),
        });

      const insertSection = jest.fn().mockReturnValue({
        returning: jest
          .fn()
          .mockResolvedValue([
            { id: 'sec-copy', boardId: 'board-2', title: 'Day 1', position: 3 },
          ]),
      });
      const insertItems = jest.fn().mockReturnValue(undefined);
      const tx = {
        select: jest.fn().mockReturnValue({
          from: jest.fn().mockReturnValue({
            where: jest.fn().mockReturnValue({
              orderBy: jest.fn().mockReturnValue({
                limit: jest.fn().mockResolvedValue([{ position: 2 }]),
              }),
            }),
          }),
        }),
        insert: jest
          .fn()
          .mockReturnValueOnce({ values: insertSection })
          .mockReturnValueOnce({ values: insertItems }),
      };
      mockDb.transaction.mockImplementation(
        (cb: (t: typeof tx) => Promise<unknown>) => cb(tx),
      );

      const result = await service.copySectionToBoard(
        'board-1',
        'sec-1',
        owner,
        { boardId: 'board-2' },
      );

      expect(result).toMatchObject({ id: 'sec-copy', boardId: 'board-2' });
      expect(result.itemCount).toBe(1);
      expect(insertItems).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({
            boardId: 'board-2',
            sectionId: 'sec-copy',
            title: 'Stop',
          }),
        ]),
      );
    });

    it('rejects a viewer of the destination board', async () => {
      mockDb.query.boardSections.findFirst.mockResolvedValue({
        id: 'sec-1',
        boardId: 'board-1',
        title: 'Day 1',
        position: 0,
      });
      // Source board: public and not owned by the caller. Target: viewer.
      mockDb.query.boards.findFirst
        .mockResolvedValueOnce({ id: 'board-1', ownerId: 'someone-else' })
        .mockResolvedValueOnce({
          id: 'board-1',
          ownerId: 'someone-else',
          visibility: 'PUBLIC',
        })
        .mockResolvedValueOnce({ id: 'board-2', ownerId: 'someone-else' });
      mockDb.query.boardMembers.findFirst
        .mockResolvedValueOnce(null)
        .mockResolvedValue({ userId: 'viewer', role: 'VIEWER' });

      await expect(
        service.copySectionToBoard('board-1', 'sec-1', viewer, {
          boardId: 'board-2',
        }),
      ).rejects.toThrow(ForbiddenException);
      expect(mockDb.transaction).not.toHaveBeenCalled();
    });

    it('rejects a day from another board', async () => {
      mockDb.query.boardSections.findFirst.mockResolvedValue({
        id: 'sec-1',
        boardId: 'other-board',
        title: 'Day 1',
        position: 0,
      });

      await expect(
        service.copySectionToBoard('board-1', 'sec-1', owner, {
          boardId: 'board-2',
        }),
      ).rejects.toThrow(BadRequestException);
      expect(mockDb.transaction).not.toHaveBeenCalled();
    });
  });
});
