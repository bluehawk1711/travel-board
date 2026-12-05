import { Body, Controller, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Matches } from 'class-validator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthUser } from '../auth/auth.service';
import { BoardInvitationsService } from './board-invitations.service';
import { AddMemberDto } from './dto/member.dto';
import { ChatGateway } from '../chat/chat.gateway';
import { BoardsGateway } from './boards.gateway';

class AcceptBoardInvitationDto {
  @Matches(/^[a-f0-9]{64}$/)
  token!: string;
}

@Controller('boards')
@Throttle({ default: { limit: 10, ttl: 60_000 } })
export class BoardInvitationsController {
  constructor(
    private readonly invitations: BoardInvitationsService,
    private readonly chatGateway: ChatGateway,
    private readonly boardsGateway: BoardsGateway,
  ) {}

  @Post(':id/invitations')
  send(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: AddMemberDto,
  ) {
    return this.invitations.send(id, user, dto);
  }

  @Post('invitations/accept')
  async accept(
    @CurrentUser() user: AuthUser,
    @Body() dto: AcceptBoardInvitationDto,
  ) {
    const result = await this.invitations.accept(dto.token, user);
    this.boardsGateway.broadcastBoardChange({
      type: 'board:updated',
      boardId: result.boardId,
      actorId: user.id,
      at: new Date().toISOString(),
    });
    void this.chatGateway
      .broadcastBoardMembershipChanged(result.boardId, [user.id])
      .catch(() => {});
    this.chatGateway.broadcastInvitationsChanged([user.id]);
    return result;
  }
}
