import {
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Query,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Type } from 'class-transformer';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { TRAVEL_MODES } from '../../../shared/trip-itinerary';
import type { TravelMode } from '../../../shared/trip-itinerary';
import type { AuthUser } from '../auth/auth.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { BoardDrivingService } from './board-driving.service';
import { BoardDrivePlacesService } from './board-drive-places.service';

class DrivePlacesQuery {
  @Type(() => Number)
  @IsIn([2, 5, 10])
  radiusKm = 5;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;
}

class DriveQuery {
  @IsOptional()
  @IsIn(TRAVEL_MODES)
  mode?: TravelMode;
}

@Controller('boards/:id/sections/:dayId/drive')
export class BoardDrivingController {
  constructor(
    private readonly driving: BoardDrivingService,
    private readonly places: BoardDrivePlacesService,
  ) {}

  @Get()
  @Public()
  @Throttle({ default: { limit: 12, ttl: 60_000 } })
  @Header('Cache-Control', 'private, no-store')
  drive(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('dayId', ParseUUIDPipe) dayId: string,
    @Query() query: DriveQuery,
    @CurrentUser() viewer?: AuthUser,
  ) {
    return this.driving.forDay(id, dayId, viewer, query.mode);
  }

  @Get('places')
  @Public()
  @Throttle({ default: { limit: 6, ttl: 60_000 } })
  @Header('Cache-Control', 'private, no-store')
  nearby(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('dayId', ParseUUIDPipe) dayId: string,
    @Query() query: DrivePlacesQuery,
    @CurrentUser() viewer?: AuthUser,
  ) {
    return this.places.search(
      id,
      dayId,
      query.radiusKm,
      query.q?.trim() || undefined,
      viewer,
    );
  }
}
