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
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { AdminGuard } from '../admin/admin.guard';
import { BoardTaxonomyService } from './board-taxonomy.service';
import {
  CreateBoardCategoryDto,
  UpdateBoardCategoryDto,
} from './dto/board-category.dto';

@ApiTags('board-categories')
@Controller('board-categories')
export class BoardCategoriesController {
  constructor(private readonly taxonomy: BoardTaxonomyService) {}

  /** Active trip themes for board pickers, badges and explore filters. */
  @Public()
  @Get()
  @Header('Cache-Control', 'public, max-age=60, stale-while-revalidate=300')
  list() {
    return this.taxonomy.listPublic();
  }
}

@ApiTags('admin')
@ApiBearerAuth('bearer')
@Controller('admin/board-categories')
@UseGuards(AdminGuard)
export class AdminBoardCategoriesController {
  constructor(private readonly taxonomy: BoardTaxonomyService) {}

  /** Full taxonomy, including hidden terms. */
  @Get()
  @Header('Cache-Control', 'private, no-store')
  list() {
    return this.taxonomy.listAll();
  }

  @Post()
  @Header('Cache-Control', 'private, no-store')
  create(@Body() dto: CreateBoardCategoryDto, @CurrentUser() user: AuthUser) {
    return this.taxonomy.create(dto, user.id);
  }

  @Patch(':id')
  @Header('Cache-Control', 'private, no-store')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateBoardCategoryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.taxonomy.update(id, dto, user.id);
  }

  @Delete(':id')
  @Header('Cache-Control', 'private, no-store')
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.taxonomy.remove(id, user.id);
  }
}
