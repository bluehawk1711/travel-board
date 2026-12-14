import 'reflect-metadata';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from '../db/schema';
import { PushService } from '../push/push.service';
import { BoardPlacePushService } from './board-place-push.service';

describe('BoardPlacePushService', () => {
  it('notifies other board collaborators using the placeChanges preference', async () => {
    const boardQuery = {
      from: jest.fn(() => ({
        where: jest.fn(() => ({
          limit: jest
            .fn()
            .mockResolvedValue([{ ownerId: 'owner', title: 'Jaipur trip' }]),
        })),
      })),
    };
    const memberQuery = {
      from: jest.fn(() => ({
        where: jest
          .fn()
          .mockResolvedValue([
            { userId: 'owner' },
            { userId: 'editor' },
            { userId: 'actor' },
          ]),
      })),
    };
    const db = {
      select: jest
        .fn()
        .mockReturnValueOnce(boardQuery)
        .mockReturnValueOnce(memberQuery),
    };
    const sendToUsers = jest.fn().mockResolvedValue(undefined);
    const service = new BoardPlacePushService(
      db as unknown as NodePgDatabase<typeof schema>,
      { sendToUsers } as unknown as PushService,
    );

    await (
      service as unknown as {
        deliver: (
          boardId: string,
          actorId: string,
          change: 'added' | 'updated' | 'removed',
          placeTitle: string,
        ) => Promise<void>;
      }
    ).deliver('board-1', 'actor', 'added', 'Hawa Mahal');

    expect(sendToUsers).toHaveBeenCalledWith(
      ['owner', 'editor'],
      expect.objectContaining({
        title: 'Place added',
        body: 'Hawa Mahal was added on Jaipur trip',
        preference: 'placeChanges',
        data: {
          type: 'BOARD_PLACE_CHANGE',
          targetId: 'board-1',
          targetType: 'BOARD',
          change: 'added',
        },
      }),
    );
  });
});
