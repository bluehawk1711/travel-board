import 'reflect-metadata';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { AuthUser } from '../auth/auth.service';
import * as schema from '../db/schema';
import { PushService } from '../push/push.service';
import { BoardsService } from './boards.service';
import { CollaborationInvitationsService } from './collaboration-invitations.service';

describe('CollaborationInvitationsService push delivery', () => {
  it('sends only created board invitations using the invitation preference', async () => {
    const selectResults: unknown[][] = [
      [{ userId: 'board-owner' }],
      [{ id: 'invitee' }],
    ];
    const db = {
      transaction: jest.fn(async (work: (tx: unknown) => Promise<unknown>) =>
        work({
          select: jest.fn(() => ({
            from: jest.fn(() => ({
              where: jest.fn(() =>
                Promise.resolve(selectResults.shift() ?? []),
              ),
            })),
          })),
          delete: jest.fn(() => ({
            where: jest.fn().mockResolvedValue([]),
          })),
          insert: jest.fn(() => ({
            values: jest.fn(() => ({
              onConflictDoNothing: jest.fn(() => ({
                returning: jest
                  .fn()
                  .mockResolvedValue([{ recipientId: 'invitee' }]),
              })),
            })),
          })),
        }),
      ),
    };
    const boardsService = {
      requireWorkspaceMember: jest.fn().mockResolvedValue({
        board: { id: 'board-1', ownerId: 'board-owner', title: 'Jaipur trip' },
      }),
      assertBoardEditable: jest.fn(),
    } as unknown as BoardsService;
    const sendToUsers = jest.fn().mockResolvedValue(undefined);
    const pushService = { sendToUsers } as unknown as PushService;
    const service = new CollaborationInvitationsService(
      db as unknown as NodePgDatabase<typeof schema>,
      boardsService,
      pushService,
    );
    const actor: AuthUser = {
      id: 'board-owner',
      email: 'owner@example.test',
      name: 'Asha',
      avatarUrl: null,
      bio: null,
    };

    const created = await service.inviteToBoard('board-1', actor, {
      userIds: ['invitee'],
      role: 'EDITOR',
    });

    expect(created).toEqual([{ recipientId: 'invitee' }]);
    expect(sendToUsers).toHaveBeenCalledWith(
      ['invitee'],
      expect.objectContaining({
        title: 'Board invitation',
        preference: 'boardInvitations',
        data: {
          type: 'COLLABORATION_INVITATION',
          targetId: 'board-1',
          targetType: 'BOARD',
        },
      }),
    );
  });
});
