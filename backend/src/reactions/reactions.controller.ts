import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthUser } from '../auth/auth.service';
import { BoardsGateway } from '../boards/boards.gateway';
import { ChatGateway } from '../chat/chat.gateway';
import {
  ListReactionsDto,
  ListReactorsDto,
  ToggleReactionDto,
} from './dto/reaction.dto';
import { ReactionsService } from './reactions.service';

/**
 * Emoji reactions for boards, stops, comments and messages. Writes are REST
 * (validated + permission checked); the gateways only relay the fresh counts
 * so every open client converges without refetching.
 */
@Controller('reactions')
export class ReactionsController {
  constructor(
    private readonly reactionsService: ReactionsService,
    private readonly boardsGateway: BoardsGateway,
    private readonly chatGateway: ChatGateway,
  ) {}

  /** `GET /reactions?targetType=ITEM&targetIds=a,b,c` → per-target summaries. */
  @Get()
  async list(@CurrentUser() user: AuthUser, @Query() dto: ListReactionsDto) {
    const ids = dto.targetIds
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean);
    const reactionsByTarget = await this.reactionsService.summaries(
      user.id,
      dto.targetType,
      ids,
    );
    return { reactions: reactionsByTarget };
  }

  /** `GET /reactions/reactors?targetType=ITEM&targetId=…` → who reacted, by emoji. */
  @Get('reactors')
  reactors(@CurrentUser() user: AuthUser, @Query() dto: ListReactorsDto) {
    return this.reactionsService.reactors(
      user.id,
      dto.targetType,
      dto.targetId,
    );
  }

  @Post()
  async toggle(@CurrentUser() user: AuthUser, @Body() dto: ToggleReactionDto) {
    const result = await this.reactionsService.toggle(user, dto);
    const event = {
      targetType: dto.targetType,
      targetId: dto.targetId,
      counts: result.summary.counts,
    };

    if (result.conversationId) {
      await this.chatGateway.broadcastReaction(result.conversationId, event);
    } else if (result.boardId) {
      this.boardsGateway.broadcastReaction(result.boardId, event);
    }

    return result.summary;
  }
}
