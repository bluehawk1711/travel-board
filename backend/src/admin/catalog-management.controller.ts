import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import type { AuthUser } from '../auth/auth.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { CatalogClient } from '../places/catalog-client.service';
import { AdminGuard } from './admin.guard';

const RESOURCES = [
  'places',
  'cities',
  'states',
  'countries',
  'categories',
] as const;

class CatalogResourceDto {
  @IsIn(RESOURCES)
  resource!: (typeof RESOURCES)[number];
}

class CatalogRecordDto extends CatalogResourceDto {
  @IsUUID()
  id!: string;
}

class CatalogPhotoDto {
  @IsUUID()
  id!: string;

  @IsUUID()
  photoId!: string;
}

class CatalogListDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10000)
  offset?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

class CatalogWriteDto {
  // The owning service validates the record against its resource-specific schema.
  @IsObject()
  record!: Record<string, unknown>;
}

@Controller('admin/places-catalog')
@UseGuards(AdminGuard)
export class CatalogManagementController {
  constructor(private readonly catalog: CatalogClient) {}

  @Get('health')
  health(@CurrentUser() actor: AuthUser) {
    return this.catalog.manage(actor.id, 'health', 'GET');
  }

  @Get('audit')
  audit(
    @CurrentUser() actor: AuthUser,
    @Query() { offset, limit }: CatalogListDto,
  ) {
    return this.catalog.manage(actor.id, 'audit', 'GET', { offset, limit });
  }

  @Get('import-report')
  importReport(@CurrentUser() actor: AuthUser) {
    return this.catalog.manage(actor.id, 'import-report', 'GET');
  }

  @Post('places/:id/photos')
  attachPhoto(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() { record }: CatalogWriteDto,
  ) {
    return this.catalog.manage(
      actor.id,
      `places/${id}/photos`,
      'POST',
      {},
      record,
    );
  }

  @Delete('places/:id/photos/:photoId')
  removePhoto(
    @CurrentUser() actor: AuthUser,
    @Param() { id, photoId }: CatalogPhotoDto,
  ) {
    return this.catalog.manage(
      actor.id,
      `places/${id}/photos/${photoId}`,
      'DELETE',
    );
  }

  @Get('places/:id/photos')
  photos(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() { offset, limit }: CatalogListDto,
  ) {
    return this.catalog.manage(actor.id, `places/${id}/photos`, 'GET', {
      offset,
      limit,
    });
  }

  @Patch('places/:id/photos/:photoId')
  updatePhoto(
    @CurrentUser() actor: AuthUser,
    @Param() { id, photoId }: CatalogPhotoDto,
    @Body() { record }: CatalogWriteDto,
  ) {
    return this.catalog.manage(
      actor.id,
      `places/${id}/photos/${photoId}`,
      'PATCH',
      {},
      record,
    );
  }

  @Get(':resource')
  list(
    @CurrentUser() actor: AuthUser,
    @Param() { resource }: CatalogResourceDto,
    @Query() query: CatalogListDto,
  ) {
    return this.catalog.manage(actor.id, resource, 'GET', query);
  }

  @Post(':resource')
  create(
    @CurrentUser() actor: AuthUser,
    @Param() { resource }: CatalogResourceDto,
    @Body() { record }: CatalogWriteDto,
  ) {
    return this.catalog.manage(actor.id, resource, 'POST', {}, record);
  }

  @Patch(':resource/:id')
  update(
    @CurrentUser() actor: AuthUser,
    @Param() { resource, id }: CatalogRecordDto,
    @Body() { record }: CatalogWriteDto,
  ) {
    return this.catalog.manage(
      actor.id,
      `${resource}/${id}`,
      'PATCH',
      {},
      record,
    );
  }
}
