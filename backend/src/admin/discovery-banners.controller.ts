import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsString,
  IsUrl,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { asc, eq } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { AuthUser } from '../auth/auth.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { MESSAGES } from '../common/messages';
import { PG_CONNECTION } from '../db/dbProvider';
import * as schema from '../db/schema';
import { AdminGuard } from './admin.guard';

const { discoveryBanners, adminActions } = schema;

export class DiscoveryBannerDto {
  @IsString()
  @Matches(/\S/)
  @MaxLength(70)
  title!: string;

  @IsString()
  @MaxLength(160)
  description!: string;

  @IsUrl({ protocols: ['https'], require_protocol: true, disallow_auth: true })
  @MaxLength(2048)
  imageUrl!: string;

  @IsString()
  @MaxLength(32)
  badge!: string;

  @IsIn(['winter', 'desert', 'coast', 'adventure'])
  icon!: schema.DiscoveryBanner['icon'];

  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  @MaxLength(120)
  citySlug!: string;

  @IsInt()
  @Min(0)
  @Max(999)
  position!: number;

  @IsBoolean()
  active!: boolean;
}

@Controller()
export class DiscoveryBannersController {
  constructor(
    @Inject(PG_CONNECTION) private readonly db: NodePgDatabase<typeof schema>,
  ) {}

  @Public()
  @Get('explore/banners')
  published() {
    return this.db
      .select()
      .from(discoveryBanners)
      .where(eq(discoveryBanners.active, true))
      .orderBy(asc(discoveryBanners.position), asc(discoveryBanners.id))
      .limit(12);
  }

  @UseGuards(AdminGuard)
  @Get('admin/discovery-banners')
  list() {
    return this.db
      .select()
      .from(discoveryBanners)
      .orderBy(asc(discoveryBanners.position), asc(discoveryBanners.id));
  }

  @UseGuards(AdminGuard)
  @Post('admin/discovery-banners')
  create(@CurrentUser() actor: AuthUser, @Body() dto: DiscoveryBannerDto) {
    return this.db.transaction(async (tx) => {
      const [banner] = await tx
        .insert(discoveryBanners)
        .values(dto)
        .returning();
      await tx.insert(adminActions).values({
        actorId: actor.id,
        targetId: banner.id,
        action: 'banner_created',
      });
      return banner;
    });
  }

  @UseGuards(AdminGuard)
  @Patch('admin/discovery-banners/:id')
  update(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DiscoveryBannerDto,
  ) {
    return this.db.transaction(async (tx) => {
      const [banner] = await tx
        .update(discoveryBanners)
        .set(dto)
        .where(eq(discoveryBanners.id, id))
        .returning();
      if (!banner) throw new NotFoundException(MESSAGES.ADMIN.BANNER_NOT_FOUND);
      await tx
        .insert(adminActions)
        .values({ actorId: actor.id, targetId: id, action: 'banner_updated' });
      return banner;
    });
  }

  @UseGuards(AdminGuard)
  @Delete('admin/discovery-banners/:id')
  remove(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.db.transaction(async (tx) => {
      const [banner] = await tx
        .delete(discoveryBanners)
        .where(eq(discoveryBanners.id, id))
        .returning();
      if (!banner) throw new NotFoundException(MESSAGES.ADMIN.BANNER_NOT_FOUND);
      await tx
        .insert(adminActions)
        .values({ actorId: actor.id, targetId: id, action: 'banner_deleted' });
      return { deleted: true };
    });
  }
}
