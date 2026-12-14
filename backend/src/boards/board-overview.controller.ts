import { Controller, Get, Header, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import type { AuthUser } from '../auth/auth.service';
import { BoardOverviewService } from './board-overview.service';

@ApiTags('boards')
@Controller('boards/:boardId/overview')
export class BoardOverviewController {
  constructor(private readonly overview: BoardOverviewService) {}

  @Public()
  @Get()
  @Header('Cache-Control', 'private, no-store')
  get(
    @Param('boardId', ParseUUIDPipe) boardId: string,
    @CurrentUser() viewer?: AuthUser,
  ) {
    return this.overview.get(boardId, viewer);
  }
}
