import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthUser } from '../auth/auth.service';
import { BoardsGateway } from './boards.gateway';
import { BoardAnnouncementsService } from './board-announcements.service';
import {
  CreateAnnouncementDto,
  UpdateAnnouncementDto,
} from './dto/announcement.dto';

@ApiTags('board announcements')
@ApiBearerAuth('bearer')
@Controller('boards/:boardId/announcements')
export class BoardAnnouncementsController {
  constructor(
    private readonly announcements: BoardAnnouncementsService,
    private readonly gateway: BoardsGateway,
  ) {}

  @Get()
  list(
    @Param('boardId', ParseUUIDPipe) boardId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.announcements.list(boardId, user);
  }

  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post()
  async create(
    @Param('boardId', ParseUUIDPipe) boardId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateAnnouncementDto,
  ) {
    const announcement = await this.announcements.create(boardId, user, dto);
    this.broadcast(boardId, user.id);
    return announcement;
  }

  @Patch(':announcementId')
  async update(
    @Param('boardId', ParseUUIDPipe) boardId: string,
    @Param('announcementId', ParseUUIDPipe) announcementId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateAnnouncementDto,
  ) {
    const announcement = await this.announcements.update(
      boardId,
      announcementId,
      user,
      dto,
    );
    this.broadcast(boardId, user.id);
    return announcement;
  }

  @Delete(':announcementId')
  async remove(
    @Param('boardId', ParseUUIDPipe) boardId: string,
    @Param('announcementId', ParseUUIDPipe) announcementId: string,
    @CurrentUser() user: AuthUser,
  ) {
    const result = await this.announcements.delete(
      boardId,
      announcementId,
      user,
    );
    this.broadcast(boardId, user.id);
    return result;
  }

  @Post(':announcementId/read')
  markRead(
    @Param('boardId', ParseUUIDPipe) boardId: string,
    @Param('announcementId', ParseUUIDPipe) announcementId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.announcements.markRead(boardId, announcementId, user);
  }

  private broadcast(boardId: string, actorId: string) {
    this.gateway.broadcastBoardChange({
      type: 'announcement:changed',
      boardId,
      actorId,
      at: new Date().toISOString(),
    });
  }
}
