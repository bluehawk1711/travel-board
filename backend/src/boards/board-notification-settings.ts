import {
  Body,
  Controller,
  Get,
  Inject,
  Injectable,
  Param,
  ParseUUIDPipe,
  Patch,
} from '@nestjs/common';
import { ApiBearerAuth, ApiProperty, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { IsBoolean } from 'class-validator';
import { and, eq } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { BoardNotificationSettings } from '../../../shared/index';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthUser } from '../auth/auth.service';
import { PG_CONNECTION } from '../db/dbProvider';
import * as schema from '../db/schema';
import { BoardsService } from './boards.service';

export class UpdateBoardNotificationsDto {
  @ApiProperty()
  @IsBoolean()
  muted: boolean;
}

@Injectable()
export class BoardNotificationSettingsService {
  constructor(
    @Inject(PG_CONNECTION) private readonly db: NodePgDatabase<typeof schema>,
    private readonly boards: BoardsService,
  ) {}

  async get(
    boardId: string,
    user: AuthUser,
  ): Promise<BoardNotificationSettings> {
    await this.boards.requireWorkspaceMember(boardId, user);
    const setting = await this.db.query.boardNotificationSettings.findFirst({
      where: and(
        eq(schema.boardNotificationSettings.boardId, boardId),
        eq(schema.boardNotificationSettings.userId, user.id),
      ),
      columns: { muted: true },
    });
    return { muted: setting?.muted ?? false };
  }

  async update(
    boardId: string,
    user: AuthUser,
    muted: boolean,
  ): Promise<BoardNotificationSettings> {
    return this.db.transaction(async (tx) => {
      await this.boards.requireWorkspaceMember(boardId, user, undefined, tx);
      const [setting] = await tx
        .insert(schema.boardNotificationSettings)
        .values({ boardId, userId: user.id, muted })
        .onConflictDoUpdate({
          target: [
            schema.boardNotificationSettings.boardId,
            schema.boardNotificationSettings.userId,
          ],
          set: { muted, updatedAt: new Date() },
        })
        .returning({ muted: schema.boardNotificationSettings.muted });
      return setting;
    });
  }
}

@ApiTags('board notifications')
@ApiBearerAuth('bearer')
@Controller('boards/:boardId/notification-settings')
export class BoardNotificationSettingsController {
  constructor(private readonly settings: BoardNotificationSettingsService) {}

  @Get()
  get(
    @Param('boardId', ParseUUIDPipe) boardId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.settings.get(boardId, user);
  }

  @Patch()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  update(
    @Param('boardId', ParseUUIDPipe) boardId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateBoardNotificationsDto,
  ) {
    return this.settings.update(boardId, user, dto.muted);
  }
}
