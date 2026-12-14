import { Body, Controller, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { AuthUser } from '../auth/auth.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { SubmitBoardReportDto, SubmitUserReportDto } from './board-reports.dto';
import { BoardReportsService } from './board-reports.service';

@Controller()
export class BoardReportsController {
  constructor(private readonly reports: BoardReportsService) {}

  @Post('board-reports')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  submit(@CurrentUser() user: AuthUser, @Body() report: SubmitBoardReportDto) {
    return this.reports.submit(user.id, report);
  }

  @Post('users/:userId/reports')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  submitUser(
    @CurrentUser() user: AuthUser,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() report: SubmitUserReportDto,
  ) {
    return this.reports.submitUser(user.id, userId, report);
  }
}
