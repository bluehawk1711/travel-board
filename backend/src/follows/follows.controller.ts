import {
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import type { AuthUser } from '../auth/auth.service';
import { FollowsService } from './follows.service';
import type {
  FollowListResult,
  FollowRequestUser,
  FollowToggleResult,
  FollowUser,
} from './follows.service';
import { FollowRequestQueryDto } from './dto/follow-request-query.dto';

@ApiTags('follows')
@ApiBearerAuth('bearer')
@Controller()
export class FollowsController {
  constructor(private readonly followsService: FollowsService) {}

  // ── Follow / unfollow users ───────────────────────────────
  @Post('users/:userId/follow')
  followUser(
    @Param('userId', new ParseUUIDPipe()) userId: string,
    @CurrentUser() user: AuthUser,
  ): Promise<FollowToggleResult> {
    return this.followsService.followUser(user, userId);
  }

  @Delete('users/:userId/follow')
  unfollowUser(
    @Param('userId', new ParseUUIDPipe()) userId: string,
    @CurrentUser() user: AuthUser,
  ): Promise<FollowToggleResult> {
    return this.followsService.unfollowUser(user, userId);
  }

  @Get('users/me/follow-requests')
  pendingRequests(
    @CurrentUser() user: AuthUser,
    @Query() query: FollowRequestQueryDto,
  ): Promise<FollowListResult<FollowRequestUser>> {
    return this.followsService.pendingRequests(
      user.id,
      query.limit,
      query.offset,
    );
  }

  @Post('users/me/follow-requests/:requesterId/accept')
  acceptRequest(
    @CurrentUser() user: AuthUser,
    @Param('requesterId', new ParseUUIDPipe()) requesterId: string,
  ) {
    return this.followsService.acceptRequest(user, requesterId);
  }

  @Delete('users/me/follow-requests/:requesterId')
  rejectRequest(
    @CurrentUser() user: AuthUser,
    @Param('requesterId', new ParseUUIDPipe()) requesterId: string,
  ) {
    return this.followsService.rejectRequest(user.id, requesterId);
  }

  @Delete('users/me/followers/:followerId')
  removeFollower(
    @CurrentUser() user: AuthUser,
    @Param('followerId', new ParseUUIDPipe()) followerId: string,
  ) {
    return this.followsService.removeFollower(user, followerId);
  }

  // ── Follow / unfollow boards ──────────────────────────────
  @Post('boards/:boardId/follow')
  followBoard(
    @Param('boardId') boardId: string,
    @CurrentUser() user: AuthUser,
  ): Promise<FollowToggleResult> {
    return this.followsService.followBoard(user, boardId);
  }

  @Delete('boards/:boardId/follow')
  unfollowBoard(
    @Param('boardId') boardId: string,
    @CurrentUser() user: AuthUser,
  ): Promise<FollowToggleResult> {
    return this.followsService.unfollowBoard(user, boardId);
  }

  // ── Lists (public) ────────────────────────────────────────
  @Public()
  @Get('users/:userId/followers')
  userFollowers(
    @Param('userId') userId: string,
    @CurrentUser() user?: AuthUser,
    @Query('limit') limit = '20',
    @Query('offset') offset = '0',
  ): Promise<FollowListResult<FollowUser>> {
    return this.followsService.userFollowers(
      userId,
      user?.id,
      parseInt(limit, 10) || 20,
      parseInt(offset, 10) || 0,
    );
  }

  @Public()
  @Get('users/:userId/following')
  userFollowing(
    @Param('userId') userId: string,
    @CurrentUser() user?: AuthUser,
    @Query('limit') limit = '20',
    @Query('offset') offset = '0',
  ): Promise<FollowListResult<FollowUser>> {
    return this.followsService.userFollowing(
      userId,
      user?.id,
      parseInt(limit, 10) || 20,
      parseInt(offset, 10) || 0,
    );
  }

  /** Public for public boards; private boards require membership. */
  @Public()
  @Get('boards/:boardId/followers')
  boardFollowers(
    @Param('boardId') boardId: string,
    @CurrentUser() user?: AuthUser,
    @Query('limit') limit = '20',
    @Query('offset') offset = '0',
  ): Promise<FollowListResult<FollowUser>> {
    return this.followsService.boardFollowers(
      boardId,
      user,
      parseInt(limit, 10) || 20,
      parseInt(offset, 10) || 0,
    );
  }
}
