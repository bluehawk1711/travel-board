import { Module } from '@nestjs/common';
import { DrizzleModule } from '../db/dbProvider';
import { AdminGuard } from '../admin/admin.guard';
import {
  AdminBoardCategoriesController,
  BoardCategoriesController,
} from './board-taxonomy.controller';
import { BoardTaxonomyService } from './board-taxonomy.service';

@Module({
  imports: [DrizzleModule],
  controllers: [BoardCategoriesController, AdminBoardCategoriesController],
  providers: [BoardTaxonomyService, AdminGuard],
  exports: [BoardTaxonomyService],
})
export class TaxonomyModule {}
