import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type * as schema from '../db/schema';
import { BoardRemindersService } from './board-reminders.service';

describe('BoardRemindersService', () => {
  it('stores reminders and fans out push with the trip-reminder preference', async () => {
    const execute = jest.fn().mockResolvedValue({
      rows: [
        {
          user_id: 'traveler-1',
          actor_id: 'owner-1',
          target_id: 'board-1',
          metadata: { boardTitle: 'Rajasthan weekend' },
        },
      ],
    });
    const sendToUser = jest.fn().mockResolvedValue(undefined);
    const service = new BoardRemindersService(
      { execute } as unknown as NodePgDatabase<typeof schema>,
      { sendToUser } as never,
    );

    await service.deliver();

    expect(execute).toHaveBeenCalledTimes(1);
    expect(sendToUser).toHaveBeenCalledWith('traveler-1', {
      title: 'Trip reminder',
      body: 'Rajasthan weekend is coming up',
      preference: 'tripReminders',
      data: {
        type: 'TRIP_REMINDER',
        targetId: 'board-1',
        targetType: 'BOARD',
        actorId: 'owner-1',
      },
    });
  });

  it('does not send push when no departure was claimed', async () => {
    const execute = jest.fn().mockResolvedValue({ rows: [] });
    const sendToUser = jest.fn();
    const service = new BoardRemindersService(
      { execute } as unknown as NodePgDatabase<typeof schema>,
      { sendToUser } as never,
    );

    await service.deliver();

    expect(sendToUser).not.toHaveBeenCalled();
  });
});
