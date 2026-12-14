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
import { BoardNotesService } from './board-notes.service';
import { CreateBoardNoteDto, UpdateBoardNoteDto } from './dto/board-note.dto';

@ApiTags('board notes')
@ApiBearerAuth('bearer')
@Controller('boards/:boardId/notes')
export class BoardNotesController {
  constructor(
    private readonly notes: BoardNotesService,
    private readonly gateway: BoardsGateway,
  ) {}

  @Get()
  list(
    @Param('boardId', ParseUUIDPipe) boardId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.notes.list(boardId, user);
  }

  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post()
  async create(
    @Param('boardId', ParseUUIDPipe) boardId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateBoardNoteDto,
  ) {
    const note = await this.notes.create(boardId, user, dto);
    this.broadcast(boardId, user.id);
    return note;
  }

  @Patch(':noteId')
  async update(
    @Param('boardId', ParseUUIDPipe) boardId: string,
    @Param('noteId', ParseUUIDPipe) noteId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateBoardNoteDto,
  ) {
    const note = await this.notes.update(boardId, noteId, user, dto);
    this.broadcast(boardId, user.id);
    return note;
  }

  @Delete(':noteId')
  async remove(
    @Param('boardId', ParseUUIDPipe) boardId: string,
    @Param('noteId', ParseUUIDPipe) noteId: string,
    @CurrentUser() user: AuthUser,
  ) {
    const result = await this.notes.delete(boardId, noteId, user);
    this.broadcast(boardId, user.id);
    return result;
  }

  private broadcast(boardId: string, actorId: string) {
    this.gateway.broadcastBoardChange({
      type: 'note:changed',
      boardId,
      actorId,
      at: new Date().toISOString(),
    });
  }
}
