import { Module } from '@nestjs/common';
import { DrizzleModule } from '../db/dbProvider';
import { BoardsModule } from '../boards/boards.module';
import { AdminController } from './admin.controller';
import { AdminGuard } from './admin.guard';
import { AdminService } from './admin.service';
import { BoardReportsController } from './board-reports.controller';
import { BoardReportsService } from './board-reports.service';
import { AdminControlsController } from './admin-controls.controller';
import { AdminControlsService } from './admin-controls.service';

@Module({
  imports: [DrizzleModule, BoardsModule],
  controllers: [
    AdminController,
    BoardReportsController,
    AdminControlsController,
  ],
  providers: [
    AdminGuard,
    AdminService,
    BoardReportsService,
    AdminControlsService,
  ],
})
export class AdminModule {}
