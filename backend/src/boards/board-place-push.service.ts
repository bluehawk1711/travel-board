import { Inject, Injectable, Logger } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { PG_CONNECTION } from '../db/dbProvider';
import * as schema from '../db/schema';
import { boardMembers, boards } from '../db/schema';
import { PushService } from '../push/push.service';

type PlaceChange = 'added' | 'updated' | 'removed';

@Injectable()
export class BoardPlacePushService {
  private readonly logger = new Logger(BoardPlacePushService.name);

  constructor(
    @Inject(PG_CONNECTION) private readonly db: NodePgDatabase<typeof schema>,
    private readonly push: PushService,
  ) {}

  added(boardId: string, actorId: string, placeTitle: string): void {
    this.notify(boardId, actorId, 'added', placeTitle);
  }

  updated(boardId: string, actorId: string, placeTitle: string): void {
    this.notify(boardId, actorId, 'updated', placeTitle);
  }

  removed(boardId: string, actorId: string, placeTitle: string): void {
    this.notify(boardId, actorId, 'removed', placeTitle);
  }

  private notify(
    boardId: string,
    actorId: string,
    change: PlaceChange,
    placeTitle: string,
  ): void {
    void this.deliver(boardId, actorId, change, placeTitle).catch((error) => {
      this.logger.warn(
        `Could not notify board members about a place change: ${String(error)}`,
      );
    });
  }

  private async deliver(
    boardId: string,
    actorId: string,
    change: PlaceChange,
    placeTitle: string,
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

    const verb =
      change === 'added'
        ? 'added'
        : change === 'updated'
          ? 'updated'
          : 'removed';
    await this.push.sendToUsers(recipients, {
      title: `Place ${change}`,
      body: `${placeTitle} was ${verb} on ${board.title}`,
      preference: 'placeChanges',
      data: {
        type: 'BOARD_PLACE_CHANGE',
        targetId: boardId,
        targetType: 'BOARD',
        change,
      },
    });
  }
}
