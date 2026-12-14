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
  Put,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { AuthUser } from '../auth/auth.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { BoardsGateway } from './boards.gateway';
import type { BoardChangeType } from './boards.gateway';
import {
  EditItineraryDto,
  GenerateItineraryDto,
  ShareItineraryDto,
  TripBudgetDto,
  TripExpenseDto,
} from './dto/workspace.dto';
import { TripBudgetService } from './trip-budget.service';
import { TripItineraryService } from './trip-itinerary.service';
import { BoardItineraryPushService } from './board-itinerary-push.service';

@Controller('boards/:id')
export class TravelWorkspaceController {
  constructor(
    private readonly itinerary: TripItineraryService,
    private readonly budgets: TripBudgetService,
    private readonly gateway: BoardsGateway,
    private readonly itineraryPush: BoardItineraryPushService,
  ) {}

  private changed(type: BoardChangeType, boardId: string, user: AuthUser) {
    this.gateway.broadcastBoardChange({
      type,
      boardId,
      actorId: user.id,
      at: new Date().toISOString(),
    });
  }

  @Get('itinerary')
  @Header('Cache-Control', 'private, no-store')
  getItinerary(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.itinerary.detail(id, user);
  }

  @Get('presentation')
  @Header('Cache-Control', 'private, no-store')
  presentation(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.itinerary.privatePresentation(id, user);
  }

  @Post('itinerary/preview')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  preview(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: GenerateItineraryDto,
  ) {
    return this.itinerary.preview(id, user, dto);
  }

  @Put('itinerary')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async generate(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: GenerateItineraryDto,
  ) {
    const result = await this.itinerary.generate(id, user, dto);
    this.itineraryPush.updated(id, user.id, user.name);
    this.changed('itinerary:changed', id, user);
    if (!dto.settings.respectOrder || dto.settings.scheduleUnassigned)
      this.changed('board:updated', id, user);
    return result;
  }

  @Patch('itinerary')
  async edit(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: EditItineraryDto,
  ) {
    const result = await this.itinerary.edit(id, user, dto);
    this.itineraryPush.updated(id, user.id, user.name);
    this.changed('itinerary:changed', id, user);
    return result;
  }

  @Get('itinerary/share')
  @Header('Cache-Control', 'private, no-store')
  shareStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.itinerary.publication(id, user);
  }

  @Post('itinerary/share')
  @Header('Cache-Control', 'private, no-store')
  share(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: ShareItineraryDto,
  ) {
    return this.itinerary.publish(id, user, dto);
  }

  @Delete('itinerary/share')
  revoke(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.itinerary.revoke(id, user);
  }

  @Get('budget')
  @Header('Cache-Control', 'private, no-store')
  getBudget(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.budgets.detail(id, user);
  }

  @Put('budget')
  async configureBudget(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: TripBudgetDto,
  ) {
    const budget = await this.budgets.configure(id, user, dto);
    this.changed('budget:changed', id, user);
    return budget;
  }

  @Post('budget/expenses')
  async addExpense(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: TripExpenseDto,
  ) {
    const expense = await this.budgets.save(id, user, dto);
    this.changed('budget:changed', id, user);
    return expense;
  }

  @Patch('budget/expenses/:expenseId')
  async editExpense(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('expenseId', ParseUUIDPipe) expenseId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: TripExpenseDto,
  ) {
    const expense = await this.budgets.save(id, user, dto, expenseId);
    this.changed('budget:changed', id, user);
    return expense;
  }

  @Delete('budget/expenses/:expenseId')
  async removeExpense(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('expenseId', ParseUUIDPipe) expenseId: string,
    @CurrentUser() user: AuthUser,
  ) {
    const expense = await this.budgets.remove(id, user, expenseId);
    this.changed('budget:changed', id, user);
    return expense;
  }
}

@Controller('itineraries')
export class ItineraryPresentationController {
  constructor(private readonly itinerary: TripItineraryService) {}

  @Public()
  @Get(':token')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Robots-Tag', 'noindex, nofollow')
  get(@Param('token') token: string) {
    return this.itinerary.publicPresentation(token);
  }
}
