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
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import type { AuthUser } from '../auth/auth.service';
import { BoardsGateway } from './boards.gateway';
import { BoardsService } from './boards.service';
import { CreateBoardDto } from './dto/create-board.dto';
import { UpdateBoardDto } from './dto/update-board.dto';
import { CreateSectionDto, UpdateSectionDto } from './dto/section.dto';
import { CreateItemDto, UpdateItemDto } from './dto/item.dto';
import { ReorderItemsDto } from './dto/reorder-items.dto';
import { MoveItemDto } from './dto/move-item.dto';
import { BatchItemsDto, BulkDeleteItemsDto } from './dto/batch-items.dto';
import { SaveItemToBoardDto } from './dto/save-item.dto';
import { CopySectionToBoardDto } from './dto/copy-section.dto';
import { ReorderSectionsDto } from './dto/reorder-sections.dto';
import {
  AddMemberDto,
  UpdateMemberPermissionsDto,
  UpdateMemberRoleDto,
} from './dto/member.dto';
import { UpdateCanvasNodesDto } from './dto/canvas.dto';
import { SectionFrameBodyDto } from './dto/section.dto';
import { ChatGateway } from '../chat/chat.gateway';
import { BoardPlacePushService } from './board-place-push.service';
import { BoardChecklistPushService } from './board-checklist-push.service';

@ApiTags('boards')
@ApiBearerAuth('bearer')
@Controller('boards')
export class BoardsController {
  constructor(
    private readonly boardsService: BoardsService,
    private readonly boardsGateway: BoardsGateway,
    private readonly chatGateway: ChatGateway,
    private readonly placePush: BoardPlacePushService,
    private readonly checklistPush: BoardChecklistPushService,
  ) {}

  @Post()
  async create(@CurrentUser() user: AuthUser, @Body() dto: CreateBoardDto) {
    const created = await this.boardsService.create(user, dto);
    this.chatGateway.broadcastConversationsChanged([
      ...new Set([user.id, ...(dto.memberIds ?? [])]),
    ]);
    return created;
  }

  @Get('mine')
  findMine(@CurrentUser() user: AuthUser) {
    return this.boardsService.findMine(user);
  }

  /** Boards the current user has saved (mobile "Saved" tab). */
  @Get('saved')
  findSaved(@CurrentUser() user: AuthUser) {
    return this.boardsService.findSaved(user);
  }

  /** Public boards for everyone; private boards require membership. */
  @Public()
  @Get(':id')
  findOne(@Param('id') id: string, @CurrentUser() user?: AuthUser) {
    return this.boardsService.findOne(id, user);
  }

  @Patch(':id')
  async update(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateBoardDto,
  ) {
    const board = await this.boardsService.update(id, user, dto);
    if (dto.visibility === 'PRIVATE' || dto.archived) {
      await this.boardsGateway.restrictBoardRoom(id);
    }
    this.broadcast({
      type: 'board:updated',
      boardId: id,
      actorId: user.id,
    });
    return board;
  }

  @Post(':id/complete')
  async complete(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    const { completedAt, recipients } = await this.boardsService.complete(
      id,
      user,
    );
    this.broadcast({ type: 'board:updated', boardId: id, actorId: user.id });
    this.chatGateway.broadcastInvitationsChanged(recipients);
    return { completedAt };
  }

  @Delete(':id')
  async remove(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    const { deleted, affected } = await this.boardsService.remove(id, user);
    this.broadcast({
      type: 'board:removed',
      boardId: id,
      actorId: user.id,
    });
    this.chatGateway.broadcastConversationsChanged(affected);
    return { deleted };
  }

  /**
   * Duplicate a public board into the caller's own boards (copy starts
   * private). Nothing is broadcast to the source board's room — the copy is a
   * brand-new board owned by the caller.
   */
  @Post(':id/copy')
  copy(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.boardsService.copyBoard(id, user);
  }

  // ── Likes & saves ─────────────────────────────────────────
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Post(':id/like')
  toggleLike(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.boardsService.toggleLike(id, user);
  }

  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Post(':id/save')
  toggleSave(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.boardsService.toggleSave(id, user);
  }

  // ── Sections ──────────────────────────────────────────────
  @Post(':id/sections')
  async createSection(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateSectionDto,
  ) {
    const section = await this.boardsService.createSection(id, user, dto);
    this.broadcast({
      type: 'section:created',
      boardId: id,
      actorId: user.id,
      section,
    });
    return section;
  }

  /**
   * Duplicates a day with all of its stops (EDITOR_V2_PLAN.md Phase 4.2).
   * The copy is inserted right after the source.
   */
  @Post(':id/sections/:sectionId/duplicate')
  async duplicateSection(
    @Param('id') id: string,
    @Param('sectionId') sectionId: string,
    @CurrentUser() user: AuthUser,
  ) {
    const section = await this.boardsService.duplicateSection(
      id,
      sectionId,
      user,
    );
    this.broadcast({
      type: 'section:created',
      boardId: id,
      actorId: user.id,
      section,
    });
    return section;
  }

  /**
   * Copies a day with all of its stops into another board
   * (EDITOR_V2_PLAN.md Phase 4.2). The source board keeps the day.
   */
  @Post(':id/sections/:sectionId/copy-to-board')
  async copySectionToBoard(
    @Param('id') id: string,
    @Param('sectionId') sectionId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: CopySectionToBoardDto,
  ) {
    const section = await this.boardsService.copySectionToBoard(
      id,
      sectionId,
      user,
      dto,
    );
    this.broadcast({
      type: 'section:created',
      boardId: dto.boardId,
      actorId: user.id,
      section,
    });
    return section;
  }

  @Patch('sections/:sectionId')
  async updateSection(
    @Param('sectionId') sectionId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateSectionDto,
  ) {
    const section = await this.boardsService.updateSection(
      sectionId,
      user,
      dto,
    );
    this.broadcast({
      type: 'section:updated',
      boardId: section.boardId,
      actorId: user.id,
      section,
      sectionId,
    });
    return section;
  }

  @Delete('sections/:sectionId')
  async removeSection(
    @Param('sectionId') sectionId: string,
    @CurrentUser() user: AuthUser,
  ) {
    const section = await this.boardsService.requireSection(sectionId);
    const result = await this.boardsService.removeSection(sectionId, user);
    this.broadcast({
      type: 'section:removed',
      boardId: section.boardId,
      actorId: user.id,
      sectionId,
    });
    return result;
  }

  // ── Items ─────────────────────────────────────────────────
  @Post(':id/items')
  async createItem(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateItemDto,
  ) {
    const item = await this.boardsService.createItem(id, user, dto);
    if (this.isPlaceItem(item.type)) {
      this.placePush.added(id, user.id, item.title);
    }
    if (this.isChecklistItem(item.type, item.metadata)) {
      this.checklistPush.changed(id, user.id, 'added', item.title);
    }
    this.broadcast({
      type: dto.sectionId === null ? 'board:updated' : 'item:created',
      boardId: id,
      actorId: user.id,
      item,
    });
    return item;
  }

  /**
   * Save a stop into one of my boards (features.md §4 — "Save an individual
   * item into one of my boards"). The original board keeps the stop.
   */
  @Post('items/:itemId/save-to-board')
  async saveItemToBoard(
    @Param('itemId') itemId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: SaveItemToBoardDto,
  ) {
    const item = await this.boardsService.saveItemToBoard(itemId, user, dto);
    if (this.isPlaceItem(item.type)) {
      this.placePush.added(item.boardId, user.id, item.title);
    }
    this.broadcast({
      type: 'item:created',
      boardId: item.boardId,
      actorId: user.id,
      item,
    });
    return item;
  }

  @Patch('items/:itemId')
  async updateItem(
    @Param('itemId') itemId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateItemDto,
  ) {
    const item = await this.boardsService.updateItem(itemId, user, dto);
    if (this.isPlaceItem(item.type)) {
      this.placePush.updated(item.boardId, user.id, item.title);
    }
    const checklistContentChanged =
      dto.title !== undefined ||
      dto.description !== undefined ||
      dto.metadata !== undefined;
    if (
      checklistContentChanged &&
      this.isChecklistItem(item.type, item.metadata)
    ) {
      this.checklistPush.changed(item.boardId, user.id, 'updated', item.title);
    }
    this.broadcast({
      type: 'item:updated',
      boardId: item.boardId,
      actorId: user.id,
      item,
      itemId,
    });
    return item;
  }

  /** Move a stop to another day (or another position inside the same day). */
  @Patch('items/:itemId/move')
  async moveItem(
    @Param('itemId') itemId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: MoveItemDto,
  ) {
    const item = await this.boardsService.moveItem(user, itemId, dto);
    this.broadcast({
      type: 'item:moved',
      boardId: item.boardId,
      actorId: user.id,
      item,
      toSectionId: item.sectionId,
    });
    return item;
  }

  @Delete('items/:itemId')
  async removeItem(
    @Param('itemId') itemId: string,
    @CurrentUser() user: AuthUser,
  ) {
    const item = await this.boardsService.requireItem(itemId);
    const result = await this.boardsService.removeItem(itemId, user);
    if (this.isPlaceItem(item.type)) {
      this.placePush.removed(item.boardId, user.id, item.title);
    }
    if (this.isChecklistItem(item.type, item.metadata)) {
      this.checklistPush.changed(item.boardId, user.id, 'removed', item.title);
    }
    this.broadcast({
      type: 'item:removed',
      boardId: item.boardId,
      actorId: user.id,
      itemId,
    });
    return result;
  }

  /**
   * Bulk move/copy of stops — "move 5 stops to Day 3" in one request, one
   * transaction and one broadcast (EDITOR_V2_PLAN.md Phase 4.4).
   */
  @Patch(':id/items/batch')
  async batchMoveItems(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: BatchItemsDto,
  ) {
    const result = await this.boardsService.batchMoveItems(id, user, dto);
    this.broadcast({
      type: 'items:moved',
      boardId: id,
      actorId: user.id,
      itemIds: [...result.moved, ...result.copied],
    });
    return result;
  }

  @Patch(':id/items/bulk-delete')
  async bulkDeleteItems(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: BulkDeleteItemsDto,
  ) {
    const result = await this.boardsService.bulkDeleteItems(
      id,
      user,
      dto.itemIds,
    );
    if (result.deletedIds.length > 0) {
      this.broadcast({
        type: 'items:removed',
        boardId: id,
        actorId: user.id,
        itemIds: result.deletedIds,
      });
    }
    return result;
  }

  @Patch(':id/items/reorder')
  async reorderItems(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: ReorderItemsDto,
  ) {
    const result = await this.boardsService.reorderItems(id, user, dto);
    this.broadcast({
      type: 'items:reordered',
      boardId: id,
      actorId: user.id,
      sectionId: dto.sectionId,
      orderedItemIds: dto.orderedItemIds,
    });
    return result;
  }

  @Patch(':id/sections/reorder')
  async reorderSections(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: ReorderSectionsDto,
  ) {
    const result = await this.boardsService.reorderSections(id, user, dto);
    this.broadcast({
      type: 'sections:reordered',
      boardId: id,
      actorId: user.id,
      orderedSectionIds: dto.orderedSectionIds,
    });
    return result;
  }

  /**
   * Batch canvas geometry for one gesture. Broadcasts one `canvas:nodes` event
   * carrying every updated row instead of N `item:updated` events.
   */
  @Patch(':id/canvas/nodes')
  async updateCanvasNodes(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateCanvasNodesDto,
  ) {
    const items = await this.boardsService.updateCanvasNodes(id, user, dto);
    this.boardsGateway.broadcastBoardChange({
      type: 'canvas:nodes',
      boardId: id,
      actorId: user.id,
      at: new Date().toISOString(),
      items,
    });
    return { items };
  }

  /** Move/resize a day frame on the canvas. */
  @Patch(':id/sections/:sectionId/frame')
  async updateSectionFrame(
    @Param('id') id: string,
    @Param('sectionId') sectionId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: SectionFrameBodyDto,
  ) {
    const section = await this.boardsService.updateSectionFrame(
      id,
      sectionId,
      user,
      dto,
    );
    this.broadcast({
      type: 'section:updated',
      boardId: id,
      actorId: user.id,
      section,
      sectionId,
    });
    return section;
  }

  // ── Members ───────────────────────────────────────────────
  @Get(':id/members')
  listMembers(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.boardsService.listMembers(id, user);
  }

  @Post(':id/members')
  async addMember(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: AddMemberDto,
  ) {
    const result = await this.boardsService.addMember(id, user, dto);
    this.broadcast({ type: 'board:updated', boardId: id, actorId: user.id });
    void this.chatGateway
      .broadcastBoardMembershipChanged(id, [result.member.userId])
      .catch(() => {});
    return result;
  }

  @Patch(':id/members/:userId')
  async updateMemberRole(
    @Param('id') id: string,
    @Param('userId') userId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateMemberRoleDto,
  ) {
    const result = await this.boardsService.updateMemberRole(
      id,
      userId,
      user,
      dto,
    );
    this.broadcast({ type: 'board:updated', boardId: id, actorId: user.id });
    return result;
  }

  @Patch(':id/members/:userId/permissions')
  async updateMemberPermissions(
    @Param('id') id: string,
    @Param('userId') userId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateMemberPermissionsDto,
  ) {
    const result = await this.boardsService.updateMemberPermissions(
      id,
      userId,
      user,
      dto.editBoardContent,
    );
    this.broadcast({ type: 'board:updated', boardId: id, actorId: user.id });
    return result;
  }

  @Delete(':id/members/:userId')
  async removeMember(
    @Param('id') id: string,
    @Param('userId') userId: string,
    @CurrentUser() user: AuthUser,
  ) {
    const result = await this.boardsService.removeMember(id, userId, user);
    this.broadcast({ type: 'board:updated', boardId: id, actorId: user.id });
    await this.boardsGateway.restrictBoardRoom(id);
    void this.chatGateway
      .broadcastBoardMembershipChanged(id, [userId])
      .catch(() => {});
    return result;
  }

  private isPlaceItem(type: string): boolean {
    return ['PLACE', 'RESTAURANT', 'HOTEL', 'ACTIVITY'].includes(type);
  }

  private isChecklistItem(type: string, metadata: unknown): boolean {
    if (type !== 'CHECKLIST' || !metadata || typeof metadata !== 'object') {
      return false;
    }
    const value = metadata as Record<string, unknown>;
    return value.kind === 'CHECKLIST';
  }

  private broadcast(
    event: Omit<Parameters<BoardsGateway['broadcastBoardChange']>[0], 'at'>,
  ): void {
    this.boardsGateway.broadcastBoardChange({
      ...event,
      at: new Date().toISOString(),
    });
  }
}
