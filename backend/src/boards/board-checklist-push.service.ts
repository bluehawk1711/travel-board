import { Inject, Injectable, Logger } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { PG_CONNECTION } from '../db/dbProvider';
import * as schema from '../db/schema';
import { boardMembers, boards } from '../db/schema';
import { PushService } from '../push/push.service';

type ChecklistChange = 'added' | 'updated' | 'removed';

@Injectable()
export class BoardChecklistPushService {
  private readonly logger = new Logger(BoardChecklistPushService.name);

  constructor(
    @Inject(PG_CONNECTION) private readonly db: NodePgDatabase<typeof schema>,
    private readonly push: PushService,
  ) {}

  changed(
    boardId: string,
    actorId: string,
    change: ChecklistChange,
    checklistTitle: string,
  ): void {
    void this.deliver(boardId, actorId, change, checklistTitle).catch(
      (error) => {
        this.logger.warn(
          `Could not notify board members about a checklist change: ${String(error)}`,
        );
      },
    );
  }

  private async deliver(
    boardId: string,
    actorId: string,
    change: ChecklistChange,
    checklistTitle: string,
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
        : change === 'removed'
          ? 'removed'
          : 'updated';
    await this.push.sendToUsers(recipients, {
      title: `Checklist ${change}`,
      body: `${checklistTitle} was ${verb} on ${board.title}`,
      preference: 'checklistAssignments',
      data: {
        type: 'BOARD_CHECKLIST_CHANGE',
        targetId: boardId,
        targetType: 'BOARD',
        change,
      },
    });
  }
}
