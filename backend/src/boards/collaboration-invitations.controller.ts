import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { AuthUser } from '../auth/auth.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { ChatGateway } from '../chat/chat.gateway';
import { ChatService } from '../chat/chat.service';
import { BoardsGateway } from './boards.gateway';
import { CollaborationInvitationsService } from './collaboration-invitations.service';
import {
  InviteBoardTravelersDto,
  InviteGroupMembersDto,
  RespondToInvitationDto,
} from './dto/collaboration-invitations.dto';

@Controller()
export class CollaborationInvitationsController {
  constructor(
    private readonly invitations: CollaborationInvitationsService,
    private readonly chat: ChatGateway,
    private readonly chatService: ChatService,
    private readonly boards: BoardsGateway,
  ) {}

  @Get('invitations')
  list(@CurrentUser() user: AuthUser) {
    return this.invitations.list(user.id);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('boards/:boardId/invitations/members')
  async inviteToBoard(
    @Param('boardId', ParseUUIDPipe) boardId: string,
    @Body() dto: InviteBoardTravelersDto,
    @CurrentUser() user: AuthUser,
  ) {
    const invited = await this.invitations.inviteToBoard(boardId, user, dto);
    this.chat.broadcastInvitationsChanged(
      invited.map(({ recipientId }) => recipientId),
    );
    return { invitedCount: invited.length };
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('chat/conversations/:conversationId/invitations')
  async inviteToGroup(
    @Param('conversationId', ParseUUIDPipe) conversationId: string,
    @Body() dto: InviteGroupMembersDto,
    @CurrentUser() user: AuthUser,
  ) {
    const invited = await this.invitations.inviteToGroup(
      conversationId,
      user.id,
      dto.userIds,
    );
    this.chat.broadcastInvitationsChanged(
      invited.map(({ recipientId }) => recipientId),
    );
    return { invitedCount: invited.length };
  }

  @Post('invitations/:id/respond')
  async respond(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RespondToInvitationDto,
    @CurrentUser() user: AuthUser,
  ) {
    const result = await this.invitations.respond(id, user.id, dto.accept);
    this.chat.broadcastInvitationsChanged([user.id]);
    if (result.conversationId) {
      const recipients = await this.chatService.getRecipientIds(
        result.conversationId,
      );
      this.chat.broadcastConversationsChanged(
        recipients,
        result.conversationId,
      );
    }
    if (result.boardId) {
      this.boards.broadcastBoardChange({
        type: 'board:updated',
        boardId: result.boardId,
        actorId: user.id,
        at: new Date().toISOString(),
      });
      void this.chat
        .broadcastBoardMembershipChanged(result.boardId, [user.id])
        .catch(() => {});
    }
    return result;
  }
}
