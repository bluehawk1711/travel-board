import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { BoardsGateway } from '../boards/boards.gateway';
import { AdminQueryDto } from './admin-query.dto';
import { AdminGuard } from './admin.guard';
import { AdminService } from './admin.service';
import { BoardReportQueueDto, ReviewBoardReportDto } from './board-reports.dto';
import { BoardReportsService } from './board-reports.service';
import {
  AdminAccountDto,
  AdminAnalyticsDto,
  AdminBoardDto,
  AdminPageDto,
} from './admin-management.dto';

@Controller('admin')
@UseGuards(AdminGuard)
export class AdminController {
  constructor(
    private readonly admin: AdminService,
    private readonly reports: BoardReportsService,
    private readonly boardsGateway: BoardsGateway,
  ) {}

  @Get('overview')
  @Header('Cache-Control', 'private, no-store')
  overview() {
    return this.admin.overview();
  }

  @Get('analytics')
  @Header('Cache-Control', 'private, no-store')
  analytics(@Query() query: AdminAnalyticsDto) {
    return this.admin.analytics(query.days);
  }

  @Get('comments')
  @Header('Cache-Control', 'private, no-store')
  comments(@Query() query: AdminPageDto) {
    return this.admin.publicComments(query.page);
  }

  @Delete('comments/:id')
  @Header('Cache-Control', 'private, no-store')
  removeComment(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.admin.removePublicComment(id, user.id);
  }

  @Patch('accounts/:id')
  @Header('Cache-Control', 'private, no-store')
  updateAccount(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AdminAccountDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.admin.updateAccount(id, dto, user.id);
  }

  @Post('accounts/:id/revoke-sessions')
  @Header('Cache-Control', 'private, no-store')
  revokeSessions(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.admin.revokeAccountSessions(id, user.id);
  }

  @Patch('boards/:id')
  @Header('Cache-Control', 'private, no-store')
  async updateBoard(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AdminBoardDto,
    @CurrentUser() user: AuthUser,
  ) {
    const board = await this.admin.updateBoard(id, dto, user.id);
    if (dto.visibility === 'PRIVATE') {
      await this.boardsGateway.restrictBoardRoom(id);
    }
    this.boardsGateway.broadcastBoardChange({
      type: 'board:updated',
      boardId: id,
      actorId: user.id,
      at: new Date().toISOString(),
    });
    return board;
  }

  @Get('catalog')
  @Header('Cache-Control', 'private, no-store')
  catalog(@Query() query: AdminQueryDto) {
    return this.admin.catalog(query);
  }

  @Get('reports')
  @Header('Cache-Control', 'private, no-store')
  queue(@Query() query: BoardReportQueueDto) {
    return this.reports.list(query);
  }

  @Patch('reports/:id')
  @Header('Cache-Control', 'private, no-store')
  review(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @CurrentUser() user: AuthUser,
    @Body() review: ReviewBoardReportDto,
  ) {
    return this.reports.review(id, user.id, review);
  }
}
