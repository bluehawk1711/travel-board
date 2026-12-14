import { Inject, Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { PG_CONNECTION } from '../db/dbProvider';
import type * as schema from '../db/schema';
import { PushService } from '../push/push.service';

@Injectable()
export class BoardRemindersService {
  constructor(
    @Inject(PG_CONNECTION) private readonly db: NodePgDatabase<typeof schema>,
    private readonly pushService: PushService,
  ) {}

  @Cron(CronExpression.EVERY_HOUR, { waitForCompletion: true })
  async deliver() {
    // Claim each departure once and create in-app notifications in the same
    // statement. Push is a separate best-effort fan-out using user settings.
    const reminders = await this.db.execute<{
      user_id: string;
      actor_id: string;
      target_id: string;
      metadata: { boardTitle?: string };
    }>(sql`
      WITH eligible AS (
        SELECT id FROM boards
        WHERE archived_at IS NULL
          AND completed_at IS NULL
          AND reminder_days IS NOT NULL
          AND start_date >= (now() AT TIME ZONE 'UTC')::date
          AND start_date - reminder_days <= (now() AT TIME ZONE 'UTC')::date
          AND reminder_sent_for IS DISTINCT FROM start_date
        ORDER BY start_date
        LIMIT 100
        FOR UPDATE SKIP LOCKED
      ), claimed AS (
        UPDATE boards
        SET reminder_sent_for = start_date
        FROM eligible
        WHERE boards.id = eligible.id
        RETURNING boards.id, owner_id, title, start_date
      )
      INSERT INTO notifications (user_id, type, actor_id, target_id, target_type, metadata)
      SELECT members.user_id, 'TRIP_REMINDER', claimed.owner_id, claimed.id, 'BOARD',
        jsonb_build_object('boardTitle', claimed.title, 'startDate', claimed.start_date)
      FROM claimed JOIN board_members members ON members.board_id = claimed.id
      RETURNING user_id, actor_id, target_id, metadata
    `);

    for (const reminder of reminders.rows) {
      void this.pushService.sendToUser(reminder.user_id, {
        title: 'Trip reminder',
        body: `${reminder.metadata.boardTitle ?? 'Your trip'} is coming up`,
        preference: 'tripReminders',
        data: {
          type: 'TRIP_REMINDER',
          targetId: reminder.target_id,
          targetType: 'BOARD',
          actorId: reminder.actor_id,
        },
      });
    }
  }
}
