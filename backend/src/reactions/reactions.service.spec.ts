import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { BoardsService } from '../boards/boards.service';
import { ChatService } from '../chat/chat.service';
import { PG_CONNECTION } from '../db/dbProvider';
import { ReactionsService } from './reactions.service';

describe('ReactionsService', () => {
  let service: ReactionsService;

  const mockDb = {
    query: {
      reactions: { findFirst: jest.fn() },
      messages: { findFirst: jest.fn() },
      boardItems: { findFirst: jest.fn() },
      comments: { findFirst: jest.fn() },
    },
    select: jest.fn(),
    insert: jest.fn(),
    delete: jest.fn(),
  };

  const mockBoardsService = {
    canView: jest.fn().mockResolvedValue(true),
  };
  const mockChatService = { isMember: jest.fn() };

  const user = {
    id: 'user-1',
    email: 'user@test.com',
    name: 'User',
    bio: null,
    avatarUrl: null,
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    mockDb.insert.mockReturnValue({
      values: jest.fn().mockReturnValue({
        onConflictDoNothing: jest.fn().mockResolvedValue(undefined),
      }),
    });
    mockDb.delete.mockReturnValue({
      where: jest.fn().mockResolvedValue(undefined),
    });
    mockDb.query.boardItems.findFirst.mockResolvedValue({
      boardId: 'board-1',
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ReactionsService,
        { provide: PG_CONNECTION, useValue: mockDb },
        { provide: BoardsService, useValue: mockBoardsService },
        { provide: ChatService, useValue: mockChatService },
      ],
    }).compile();

    service = module.get(ReactionsService);
  });

  /** Grouped counts, then the viewer's own rows. */
  function mockSummary(
    counts: { targetId: string; emoji: string; count: number }[],
    mine: { targetId: string; emoji: string }[],
  ) {
    mockDb.select
      .mockReturnValueOnce({
        from: jest.fn().mockReturnValue({
          where: jest.fn().mockReturnValue({
            groupBy: jest.fn().mockResolvedValue(counts),
          }),
        }),
      })
      .mockReturnValueOnce({
        from: jest.fn().mockReturnValue({
          where: jest.fn().mockResolvedValue(mine),
        }),
      });
  }

  it('adds a reaction and returns fresh counts for this viewer', async () => {
    mockDb.query.reactions.findFirst.mockResolvedValue(null);
    mockSummary(
      [{ targetId: 'item-1', emoji: '🔥', count: 2 }],
      [{ targetId: 'item-1', emoji: '🔥' }],
    );

    const result = await service.toggle(user, {
      targetType: 'ITEM',
      targetId: 'item-1',
      emoji: '🔥',
    });

    expect(mockDb.insert).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({
      boardId: 'board-1',
      summary: { counts: [{ emoji: '🔥', count: 2 }], mine: ['🔥'] },
    });
  });

  it('removes the reaction when the same emoji is toggled again', async () => {
    mockDb.query.reactions.findFirst.mockResolvedValue({ id: 'reaction-1' });
    mockSummary([], []);

    const result = await service.toggle(user, {
      targetType: 'ITEM',
      targetId: 'item-1',
      emoji: '🔥',
    });

    expect(mockDb.delete).toHaveBeenCalledTimes(1);
    expect(mockDb.insert).not.toHaveBeenCalled();
    expect(result.summary.counts).toEqual([]);
  });

  it('rejects text that is not an emoji', async () => {
    await expect(
      service.toggle(user, {
        targetType: 'ITEM',
        targetId: 'item-1',
        emoji: 'nice one',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('refuses reactions on a board the viewer cannot see', async () => {
    mockDb.query.comments.findFirst.mockResolvedValue({ boardId: 'board-1' });
    mockBoardsService.canView.mockResolvedValueOnce(false);

    await expect(
      service.toggle(user, {
        targetType: 'COMMENT',
        targetId: 'comment-1',
        emoji: '👏',
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('refuses message reactions from a non-member', async () => {
    mockDb.query.messages.findFirst.mockResolvedValue({
      conversationId: 'conv-1',
    });
    mockChatService.isMember.mockResolvedValue(false);

    await expect(
      service.toggle(user, {
        targetType: 'MESSAGE',
        targetId: '42',
        emoji: '😂',
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('reports a missing target', async () => {
    mockDb.query.boardItems.findFirst.mockResolvedValue(null);

    await expect(
      service.toggle(user, {
        targetType: 'ITEM',
        targetId: 'missing',
        emoji: '❤️',
      }),
    ).rejects.toThrow(NotFoundException);
  });

  describe('reactors', () => {
    /** join(users) → where → orderBy chain for the reactor query. */
    function mockReactors(rows: unknown[]) {
      mockDb.select.mockReturnValueOnce({
        from: jest.fn().mockReturnValue({
          innerJoin: jest.fn().mockReturnValue({
            where: jest.fn().mockReturnValue({
              orderBy: jest.fn().mockResolvedValue(rows),
            }),
          }),
        }),
      });
    }

    it('groups reactors by emoji with the biggest group first', async () => {
      mockReactors([
        { emoji: '🔥', id: 'user-2', name: 'Bea', avatarUrl: null },
        { emoji: '🔥', id: 'user-3', name: 'Cy', avatarUrl: 'c.png' },
        { emoji: '❤️', id: 'user-2', name: 'Bea', avatarUrl: null },
      ]);

      const result = await service.reactors(user.id, 'ITEM', 'item-1');

      expect(result.groups).toEqual([
        {
          emoji: '🔥',
          users: [
            { id: 'user-2', name: 'Bea', avatarUrl: null },
            { id: 'user-3', name: 'Cy', avatarUrl: 'c.png' },
          ],
        },
        {
          emoji: '❤️',
          users: [{ id: 'user-2', name: 'Bea', avatarUrl: null }],
        },
      ]);
    });

    it('refuses to list reactors when the target is not visible', async () => {
      mockBoardsService.canView.mockResolvedValueOnce(false);

      await expect(service.reactors(user.id, 'ITEM', 'item-1')).rejects.toThrow(
        ForbiddenException,
      );
      expect(mockDb.select).not.toHaveBeenCalled();
    });
  });
});
