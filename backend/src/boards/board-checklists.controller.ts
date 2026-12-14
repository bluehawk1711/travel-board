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
import { BoardChecklistsService } from './board-checklists.service';
import {
  ApplyChecklistTemplateDto,
  CreateChecklistGroupDto,
  CreateChecklistTaskDto,
  ReorderChecklistGroupsDto,
  ReorderChecklistTasksDto,
  UpdateChecklistGroupDto,
  UpdateChecklistTaskDto,
} from './dto/checklist.dto';

@ApiTags('board checklists')
@ApiBearerAuth('bearer')
@Controller('boards/:boardId/checklists')
export class BoardChecklistsController {
  constructor(
    private readonly checklists: BoardChecklistsService,
    private readonly gateway: BoardsGateway,
  ) {}

  @Get()
  list(
    @Param('boardId', ParseUUIDPipe) boardId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.checklists.list(boardId, user);
  }

  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('groups')
  async createGroup(
    @Param('boardId', ParseUUIDPipe) boardId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateChecklistGroupDto,
  ) {
    const group = await this.checklists.createGroup(boardId, user, dto);
    this.broadcast(boardId, user.id);
    return group;
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('template')
  async applyTemplate(
    @Param('boardId', ParseUUIDPipe) boardId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: ApplyChecklistTemplateDto,
  ) {
    const checklists = await this.checklists.applyTemplate(boardId, user, dto);
    this.broadcast(boardId, user.id);
    return checklists;
  }

  @Patch('groups/reorder')
  async reorderGroups(
    @Param('boardId', ParseUUIDPipe) boardId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: ReorderChecklistGroupsDto,
  ) {
    const result = await this.checklists.reorderGroups(
      boardId,
      user,
      dto.orderedGroupIds,
    );
    this.broadcast(boardId, user.id);
    return result;
  }

  @Patch('groups/:groupId')
  async updateGroup(
    @Param('boardId', ParseUUIDPipe) boardId: string,
    @Param('groupId', ParseUUIDPipe) groupId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateChecklistGroupDto,
  ) {
    const group = await this.checklists.updateGroup(
      boardId,
      groupId,
      user,
      dto,
    );
    this.broadcast(boardId, user.id);
    return group;
  }

  @Delete('groups/:groupId')
  async deleteGroup(
    @Param('boardId', ParseUUIDPipe) boardId: string,
    @Param('groupId', ParseUUIDPipe) groupId: string,
    @CurrentUser() user: AuthUser,
  ) {
    const result = await this.checklists.deleteGroup(boardId, groupId, user);
    this.broadcast(boardId, user.id);
    return result;
  }

  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Post('groups/:groupId/tasks')
  async createTask(
    @Param('boardId', ParseUUIDPipe) boardId: string,
    @Param('groupId', ParseUUIDPipe) groupId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateChecklistTaskDto,
  ) {
    const task = await this.checklists.createTask(boardId, groupId, user, dto);
    this.broadcast(boardId, user.id);
    return task;
  }

  @Patch('groups/:groupId/tasks/reorder')
  async reorderTasks(
    @Param('boardId', ParseUUIDPipe) boardId: string,
    @Param('groupId', ParseUUIDPipe) groupId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: ReorderChecklistTasksDto,
  ) {
    const result = await this.checklists.reorderTasks(
      boardId,
      groupId,
      user,
      dto.orderedTaskIds,
    );
    this.broadcast(boardId, user.id);
    return result;
  }

  @Patch('tasks/:taskId')
  async updateTask(
    @Param('boardId', ParseUUIDPipe) boardId: string,
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateChecklistTaskDto,
  ) {
    const task = await this.checklists.updateTask(boardId, taskId, user, dto);
    this.broadcast(boardId, user.id);
    return task;
  }

  @Delete('tasks/:taskId')
  async deleteTask(
    @Param('boardId', ParseUUIDPipe) boardId: string,
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @CurrentUser() user: AuthUser,
  ) {
    const result = await this.checklists.deleteTask(boardId, taskId, user);
    this.broadcast(boardId, user.id);
    return result;
  }

  private broadcast(boardId: string, actorId: string) {
    this.gateway.broadcastBoardChange({
      type: 'checklist:changed',
      boardId,
      actorId,
      at: new Date().toISOString(),
    });
  }
}
