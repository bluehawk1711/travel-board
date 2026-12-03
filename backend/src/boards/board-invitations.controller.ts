import { Body, Controller, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Matches } from 'class-validator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthUser } from '../auth/auth.service';
import { BoardInvitationsService } from './board-invitations.service';
import { AddMemberDto } from './dto/member.dto';

class AcceptBoardInvitationDto {
  @Matches(/^[a-f0-9]{64}$/)
  token!: string;
}

@Controller('boards')
@Throttle({ default: { limit: 10, ttl: 60_000 } })
export class BoardInvitationsController {
  constructor(private readonly invitations: BoardInvitationsService) {}

  @Post(':id/invitations')
  send(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: AddMemberDto,
  ) {
    return this.invitations.send(id, user, dto);
  }

  @Post('invitations/accept')
  accept(@CurrentUser() user: AuthUser, @Body() dto: AcceptBoardInvitationDto) {
    return this.invitations.accept(dto.token, user);
  }
}
