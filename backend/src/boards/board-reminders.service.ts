import { Inject, Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { PG_CONNECTION } from '../db/dbProvider';
import type * as schema from '../db/schema';

@Injectable()
export class BoardRemindersService {
  constructor(
    @Inject(PG_CONNECTION) private readonly db: NodePgDatabase<typeof schema>,
  ) {}

  @Cron(CronExpression.EVERY_HOUR, { waitForCompletion: true })
  async deliver() {
    // Claim each departure once and create in-app notifications in the same
    // statement so multiple backend instances can safely run this job.
    await this.db.execute(sql`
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
      LEFT JOIN user_settings settings ON settings.user_id = members.user_id
      WHERE COALESCE(settings.notifications_enabled, true)
    `);
  }
}
