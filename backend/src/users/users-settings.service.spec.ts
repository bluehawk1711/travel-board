import 'reflect-metadata';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { DEFAULT_NOTIFICATION_PREFERENCES } from '../../../shared/index';
import * as schema from '../db/schema';
import { UpdateSettingsDto } from './dto/update-settings.dto';
import { UsersService } from './users.service';

describe('UsersService notification preferences', () => {
  it('merges a category patch without resetting the other saved choices', async () => {
    const current = {
      userId: 'user-1',
      themeMode: 'SYSTEM' as const,
      notificationsEnabled: true,
      notificationPreferences: {
        ...DEFAULT_NOTIFICATION_PREFERENCES,
        socialFollows: false,
      },
      emailUpdates: false,
      currency: 'USD',
      updatedAt: new Date(),
    };
    const updated = {
      ...current,
      notificationPreferences: {
        ...current.notificationPreferences,
        messages: false,
      },
    };
    const returning = jest.fn().mockResolvedValue([updated]);
    const where = jest.fn().mockReturnValue({ returning });
    const set = jest.fn().mockReturnValue({ where });
    const database = {
      query: {
        userSettings: { findFirst: jest.fn().mockResolvedValue(current) },
      },
      update: jest.fn().mockReturnValue({ set }),
    };
    const service = new UsersService(
      database as unknown as NodePgDatabase<typeof schema>,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    const dto = new UpdateSettingsDto();
    dto.notificationPreferences = { messages: false };

    await expect(service.updateSettings('user-1', dto)).resolves.toEqual(
      updated,
    );
    expect(set).toHaveBeenCalledWith(
      expect.objectContaining({
        notificationPreferences: {
          ...DEFAULT_NOTIFICATION_PREFERENCES,
          messages: false,
          socialFollows: false,
        },
      }),
    );
  });
});
