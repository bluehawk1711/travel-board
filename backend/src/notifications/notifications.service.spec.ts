import 'reflect-metadata';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from '../db/schema';
import { NotificationsService } from './notifications.service';
import { PushService } from '../push/push.service';

describe('NotificationsService push preferences', () => {
  it('uses the poll preference for poll messages without changing inbox type', async () => {
    const returning = jest.fn().mockResolvedValue([
      {
        id: 'notification-1',
        type: 'NEW_CHAT_MESSAGE',
        userId: 'recipient-1',
        actorId: 'actor-1',
        targetId: 'conversation-1',
        targetType: 'CONVERSATION',
        metadata: { excerpt: 'Should we add this place?' },
        read: false,
        createdAt: new Date('2026-12-07T00:00:00.000Z'),
      },
    ]);
    const db = {
      insert: jest.fn(() => ({
        values: jest.fn(() => ({ returning })),
      })),
    };
    const sendToUsers = jest.fn().mockResolvedValue(undefined);
    const pushService = { sendToUsers } as unknown as PushService;
    const service = new NotificationsService(
      db as unknown as NodePgDatabase<typeof schema>,
      pushService,
    );

    await (
      service as unknown as {
        createMany: (
          recipientIds: string[],
          input: {
            type: 'NEW_CHAT_MESSAGE';
            actorId: string;
            targetId: string;
            targetType: string;
            preference: 'polls';
            metadata: { excerpt: string };
          },
        ) => Promise<void>;
      }
    ).createMany(['recipient-1'], {
      type: 'NEW_CHAT_MESSAGE',
      actorId: 'actor-1',
      targetId: 'conversation-1',
      targetType: 'CONVERSATION',
      preference: 'polls',
      metadata: { excerpt: 'Should we add this place?' },
    });

    expect(sendToUsers).toHaveBeenCalledWith(
      ['recipient-1'],
      expect.objectContaining({
        preference: 'polls',
        body: 'Should we add this place?',
      }),
    );
  });

  it('stores mention notifications and delegates category fallback to push delivery', async () => {
    const rows = [
      {
        id: 'notification-mention',
        type: 'MENTION',
        userId: 'recipient-1',
        actorId: 'actor-1',
        targetId: 'conversation-1',
        targetType: 'CONVERSATION',
        metadata: { actorName: 'Sam', excerpt: 'Can you join us, @Ava?' },
        read: false,
        createdAt: new Date('2026-12-08T00:00:00.000Z'),
      },
    ];
    const returning = jest.fn().mockResolvedValue(rows);
    const db = {
      insert: jest.fn(() => ({ values: jest.fn(() => ({ returning })) })),
    };
    const sendToUsersWithFallback = jest.fn().mockResolvedValue(undefined);
    const pushService = { sendToUsersWithFallback } as unknown as PushService;
    const service = new NotificationsService(
      db as unknown as NodePgDatabase<typeof schema>,
      pushService,
    );
    const createMany = (
      service as unknown as {
        createMany: (
          ids: string[],
          input: {
            type: 'MENTION';
            actorId: string;
            targetId: string;
            targetType: string;
            preference: 'mentions';
            metadata: { actorName: string; excerpt: string };
            push: { title: string; body: string };
            pushFallback: {
              title: string;
              body: string;
              preference: 'messages';
            };
          },
        ) => Promise<void>;
      }
    ).createMany;

    await createMany.call(service, ['recipient-1'], {
      type: 'MENTION',
      actorId: 'actor-1',
      targetId: 'conversation-1',
      targetType: 'CONVERSATION',
      preference: 'mentions',
      metadata: { actorName: 'Sam', excerpt: 'Can you join us, @Ava?' },
      push: { title: 'Sam mentioned you', body: 'Can you join us, @Ava?' },
      pushFallback: {
        title: 'Sam',
        body: 'Can you join us, @Ava?',
        preference: 'messages',
      },
    });

    expect(returning).toHaveBeenCalledTimes(1);
    expect(sendToUsersWithFallback).toHaveBeenCalledWith(
      ['recipient-1'],
      expect.objectContaining({
        preference: 'mentions',
        title: 'Sam mentioned you',
      }),
      expect.objectContaining({ preference: 'messages', title: 'Sam' }),
    );
  });
});
