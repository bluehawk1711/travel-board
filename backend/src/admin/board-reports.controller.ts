import { Body, Controller, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { AuthUser } from '../auth/auth.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { SubmitBoardReportDto } from './board-reports.dto';
import { BoardReportsService } from './board-reports.service';

@Controller('board-reports')
export class BoardReportsController {
  constructor(private readonly reports: BoardReportsService) {}

  @Post()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  submit(@CurrentUser() user: AuthUser, @Body() report: SubmitBoardReportDto) {
    return this.reports.submit(user.id, report);
  }
}
