import 'reflect-metadata';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from '../db/schema';
import { PushService } from '../push/push.service';
import { BoardChecklistPushService } from './board-checklist-push.service';

describe('BoardChecklistPushService', () => {
  it('notifies other board collaborators using the checklist preference', async () => {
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
    const service = new BoardChecklistPushService(
      db as unknown as NodePgDatabase<typeof schema>,
      { sendToUsers } as unknown as PushService,
    );

    await (
      service as unknown as {
        deliver: (
          boardId: string,
          actorId: string,
          change: 'added' | 'updated' | 'removed',
          checklistTitle: string,
        ) => Promise<void>;
      }
    ).deliver('board-1', 'actor', 'updated', 'Packing list');

    expect(sendToUsers).toHaveBeenCalledWith(
      ['owner', 'editor'],
      expect.objectContaining({
        title: 'Checklist updated',
        body: 'Packing list was updated on Jaipur trip',
        preference: 'checklistAssignments',
        data: {
          type: 'BOARD_CHECKLIST_CHANGE',
          targetId: 'board-1',
          targetType: 'BOARD',
          change: 'updated',
        },
      }),
    );
  });
});
