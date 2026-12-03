import { Module } from '@nestjs/common';
import { DrizzleModule } from '../db/dbProvider';
import { BoardsModule } from '../boards/boards.module';
import { PlacesModule } from '../places/places.module';
import { AdminController } from './admin.controller';
import { AdminGuard } from './admin.guard';
import { AdminService } from './admin.service';
import { BoardReportsController } from './board-reports.controller';
import { BoardReportsService } from './board-reports.service';
import { AdminControlsController } from './admin-controls.controller';
import { AdminControlsService } from './admin-controls.service';
import { CatalogManagementController } from './catalog-management.controller';
import { DiscoveryBannersController } from './discovery-banners.controller';

@Module({
  imports: [DrizzleModule, BoardsModule, PlacesModule],
  controllers: [
    AdminController,
    BoardReportsController,
    AdminControlsController,
    CatalogManagementController,
    DiscoveryBannersController,
  ],
  providers: [
    AdminGuard,
    AdminService,
    BoardReportsService,
    AdminControlsService,
  ],
})
export class AdminModule {}
