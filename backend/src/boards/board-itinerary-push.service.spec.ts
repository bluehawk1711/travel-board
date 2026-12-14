import 'reflect-metadata';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from '../db/schema';
import { PushService } from '../push/push.service';
import { BoardItineraryPushService } from './board-itinerary-push.service';

describe('BoardItineraryPushService', () => {
  it('notifies other board collaborators using the itineraryUpdates preference', async () => {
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
    const service = new BoardItineraryPushService(
      db as unknown as NodePgDatabase<typeof schema>,
      { sendToUsers } as unknown as PushService,
    );

    await (
      service as unknown as {
        deliver: (
          boardId: string,
          actorId: string,
          actorName: string,
        ) => Promise<void>;
      }
    ).deliver('board-1', 'actor', 'Asha');

    expect(sendToUsers).toHaveBeenCalledWith(
      ['owner', 'editor'],
      expect.objectContaining({
        title: 'Itinerary updated',
        body: 'Asha updated the itinerary for Jaipur trip',
        preference: 'itineraryUpdates',
        data: {
          type: 'ITINERARY_UPDATED',
          targetId: 'board-1',
          targetType: 'BOARD',
        },
      }),
    );
  });
});
