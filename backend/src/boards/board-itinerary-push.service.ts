import { Inject, Injectable, Logger } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { PG_CONNECTION } from '../db/dbProvider';
import * as schema from '../db/schema';
import { boardMembers, boards } from '../db/schema';
import { PushService } from '../push/push.service';

@Injectable()
export class BoardItineraryPushService {
  private readonly logger = new Logger(BoardItineraryPushService.name);

  constructor(
    @Inject(PG_CONNECTION) private readonly db: NodePgDatabase<typeof schema>,
    private readonly push: PushService,
  ) {}

  updated(boardId: string, actorId: string, actorName: string): void {
    void this.deliver(boardId, actorId, actorName).catch((error) => {
      this.logger.warn(
        `Could not notify board members about an itinerary update: ${String(error)}`,
      );
    });
  }

  private async deliver(
    boardId: string,
    actorId: string,
    actorName: string,
  ): Promise<void> {
    const [board] = await this.db
      .select({ ownerId: boards.ownerId, title: boards.title })
      .from(boards)
      .where(eq(boards.id, boardId))
      .limit(1);
    if (!board) return;

    const members = await this.db
      .select({ userId: boardMembers.userId })
      .from(boardMembers)
      .where(eq(boardMembers.boardId, boardId));
    const recipients = [
      ...new Set([board.ownerId, ...members.map(({ userId }) => userId)]),
    ].filter((userId) => userId !== actorId);
    if (!recipients.length) return;

    await this.push.sendToUsers(recipients, {
      title: 'Itinerary updated',
      body: `${actorName} updated the itinerary for ${board.title}`,
      preference: 'itineraryUpdates',
      data: {
        type: 'ITINERARY_UPDATED',
        targetId: boardId,
        targetType: 'BOARD',
      },
    });
  }
}
