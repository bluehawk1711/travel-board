import { ConfigService } from '@nestjs/config';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from '../db/schema';
import { PushService } from './push.service';

describe('PushService transports', () => {
  const originalFetch = global.fetch;

  function boardDeliveryFixture() {
    const muted = jest.fn().mockResolvedValue([{ userId: 'muted-member' }]);
    const conversation = jest.fn().mockResolvedValue({ boardId: 'board-id' });
    const settings = jest.fn().mockResolvedValue([]);
    const tokenQuery = {
      from: jest.fn(),
      where: jest
        .fn()
        .mockResolvedValue([
          { userId: 'active-member', token: 'active-device', platform: 'EXPO' },
        ]),
    };
    tokenQuery.from.mockReturnValue(tokenQuery);
    const service = createService(
      {},
      {
        query: {
          boardNotificationSettings: { findMany: muted },
          conversations: { findFirst: conversation },
          userSettings: { findMany: settings },
        },
        select: jest.fn().mockReturnValue(tokenQuery),
      },
    );
    const delivery = jest.fn().mockResolvedValue(undefined);
    (service as unknown as { deliver: typeof delivery }).deliver = delivery;
    return { service, muted, conversation, settings, delivery };
  }

  it('suppresses push for a muted board member while preserving other recipients', async () => {
    const { service, delivery, muted } = boardDeliveryFixture();
    await service.sendToUsers(['muted-member', 'active-member'], {
      title: 'Board update',
      body: 'A place was added',
      data: { targetType: 'BOARD', targetId: 'board-id' },
    });
    expect(muted).toHaveBeenCalledTimes(1);
    expect(delivery).toHaveBeenCalledWith(
      [{ token: 'active-device', platform: 'EXPO' }],
      expect.anything(),
    );
  });

  it('resolves board chat scope before evaluating mute settings', async () => {
    const { service, delivery, conversation } = boardDeliveryFixture();
    await service.sendToUsers(['muted-member'], {
      title: 'New message',
      body: 'Hello',
      data: { targetType: 'CONVERSATION', targetId: 'conversation-id' },
    });
    expect(conversation).toHaveBeenCalledTimes(1);
    expect(delivery).not.toHaveBeenCalled();
  });

  it('board muting also suppresses fallback mention and poll delivery', async () => {
    const { service, delivery, settings } = boardDeliveryFixture();
    await service.sendToUsersWithFallback(
      ['muted-member'],
      {
        title: 'Mention',
        body: 'Hello',
        data: { targetType: 'BOARD', targetId: 'board-id' },
        preference: 'mentions',
      },
      { title: 'New message', body: 'Hello', preference: 'messages' },
    );
    expect(delivery).not.toHaveBeenCalled();
    expect(settings).not.toHaveBeenCalled();
  });

  it('leaves independent group messages outside board mute scope', async () => {
    const { service, conversation, muted, delivery } = boardDeliveryFixture();
    conversation.mockResolvedValueOnce({ boardId: null });
    await service.sendToUsers(['active-member'], {
      title: 'Group message',
      body: 'Hello',
      data: { targetType: 'CONVERSATION', targetId: 'group-id' },
    });
    expect(muted).not.toHaveBeenCalled();
    expect(delivery).toHaveBeenCalled();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  function createService(
    values: Record<string, string> = {},
    database: unknown = {},
  ): PushService {
    const config = {
      get: jest.fn((key: string) => values[key]),
    } as unknown as ConfigService;
    return new PushService(database as NodePgDatabase<typeof schema>, config);
  }

  function deliver(
    service: PushService,
    devices: Array<{ token: string; platform: 'EXPO' | 'FCM' | 'WEB_PUSH' }>,
  ) {
    return (
      service as unknown as {
        deliver: (
          devices: typeof devices,
          payload: {
            title: string;
            body: string;
            data?: Record<string, string>;
          },
        ) => Promise<void>;
      }
    ).deliver(devices, {
      title: 'Trip update',
      body: 'A place was added',
      data: { boardId: 'board-1' },
    });
  }

  function requestBody(request: RequestInit): string {
    if (typeof request.body !== 'string') {
      throw new Error('Expected a JSON request body');
    }
    return request.body;
  }

  it('sends Expo tokens through Expo Push Service with the default sound and channel', async () => {
    const service = createService();
    const fetchMock = jest
      .fn()
      .mockResolvedValue(Response.json({ data: [{ status: 'ok' }] }));
    global.fetch = fetchMock;

    await deliver(service, [
      { token: 'ExponentPushToken[fixture]', platform: 'EXPO' },
    ]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, request] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://exp.host/--/api/v2/push/send');
    const [message] = JSON.parse(requestBody(request)) as Array<
      Record<string, unknown>
    >;
    expect(message).toMatchObject({
      to: 'ExponentPushToken[fixture]',
      sound: 'default',
      channelId: 'outscout-updates',
      title: 'Trip update',
      body: 'A place was added',
    });
    expect(message).not.toHaveProperty('tokens');
  });

  it('sends one valid FCM HTTP v1 request per native FCM token', async () => {
    const service = createService({
      FCM_SERVICE_ACCOUNT_JSON: JSON.stringify({
        project_id: 'fixture-project',
        client_email: 'push@example.test',
        private_key: 'fixture-private-key',
      }),
    });
    Object.defineProperty(service, 'googleAuth', {
      configurable: true,
      value: {
        getClient: () =>
          Promise.resolve({
            getAccessToken: () =>
              Promise.resolve({ token: 'fixture-oauth-token' }),
          }),
      },
    });
    const fetchMock = jest
      .fn()
      .mockResolvedValue(Response.json({ name: 'message-id' }));
    global.fetch = fetchMock;

    await deliver(service, [
      { token: 'fcm-device-1', platform: 'FCM' },
      { token: 'fcm-device-2', platform: 'FCM' },
    ]);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    for (const [url, request] of fetchMock.mock.calls as Array<
      [string, RequestInit]
    >) {
      expect(url).toBe(
        'https://fcm.googleapis.com/v1/projects/fixture-project/messages:send',
      );
      const body = JSON.parse(requestBody(request)) as {
        message: Record<string, unknown>;
      };
      expect(body.message).toHaveProperty('token');
      expect(body.message).not.toHaveProperty('tokens');
      expect(body.message.android).toEqual({
        notification: { channel_id: 'outscout-updates' },
      });
      expect(body.message.apns).toEqual({
        payload: { aps: { sound: 'default' } },
      });
    }
  });

  it('does not send web push subscriptions through Expo or FCM', async () => {
    const service = createService();
    const fetchMock = jest.fn();
    global.fetch = fetchMock;

    await deliver(service, [
      { token: 'web-subscription', platform: 'WEB_PUSH' },
    ]);

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('applies the global and per-category preferences to push eligibility', async () => {
    const findMany = jest.fn().mockResolvedValue([
      {
        userId: 'messages-enabled',
        notificationsEnabled: true,
        notificationPreferences: { messages: true },
      },
      {
        userId: 'messages-muted',
        notificationsEnabled: true,
        notificationPreferences: { messages: false },
      },
      {
        userId: 'push-disabled',
        notificationsEnabled: false,
        notificationPreferences: { messages: true },
      },
    ]);
    const service = createService(
      {},
      {
        query: { userSettings: { findMany } },
      },
    );
    const filterEnabled = (
      service as unknown as {
        filterPushEnabled: (
          ids: string[],
          preference: 'messages',
        ) => Promise<string[]>;
      }
    ).filterPushEnabled;

    await expect(
      filterEnabled.call(
        service,
        [
          'messages-enabled',
          'messages-muted',
          'push-disabled',
          'no-settings-row',
        ],
        'messages',
      ),
    ).resolves.toEqual(['messages-enabled', 'no-settings-row']);
  });

  it('falls back from muted mention pushes to enabled chat pushes per recipient', async () => {
    const findMany = jest.fn().mockResolvedValue([
      {
        userId: 'mention-enabled',
        notificationsEnabled: true,
        notificationPreferences: { mentions: true, messages: true },
      },
      {
        userId: 'mention-muted',
        notificationsEnabled: true,
        notificationPreferences: { mentions: false, messages: true },
      },
      {
        userId: 'push-disabled',
        notificationsEnabled: false,
        notificationPreferences: { mentions: true, messages: true },
      },
      {
        userId: 'all-muted',
        notificationsEnabled: true,
        notificationPreferences: { mentions: false, messages: false },
      },
    ]);
    const tokenRows = [
      { userId: 'mention-enabled', token: 'mention-device', platform: 'EXPO' },
      { userId: 'mention-muted', token: 'chat-device', platform: 'EXPO' },
    ];
    const query = {
      from: jest.fn(),
      where: jest.fn().mockResolvedValue(tokenRows),
    };
    query.from.mockReturnValue(query);
    const service = createService(
      {},
      {
        query: { userSettings: { findMany } },
        select: jest.fn().mockReturnValue(query),
      },
    );
    const deliver = jest.fn().mockResolvedValue(undefined);
    (
      service as unknown as {
        deliver: typeof deliver;
      }
    ).deliver = deliver;

    await service.sendToUsersWithFallback(
      ['mention-enabled', 'mention-muted', 'push-disabled', 'all-muted'],
      { title: 'Mention', body: '@Ava', preference: 'mentions' },
      { title: 'New message', body: '@Ava', preference: 'messages' },
    );

    expect(deliver).toHaveBeenCalledTimes(2);
    expect(deliver).toHaveBeenCalledWith(
      [{ token: 'mention-device', platform: 'EXPO' }],
      expect.objectContaining({ preference: 'mentions' }),
    );
    expect(deliver).toHaveBeenCalledWith(
      [{ token: 'chat-device', platform: 'EXPO' }],
      expect.objectContaining({ preference: 'messages' }),
    );
  });
});
