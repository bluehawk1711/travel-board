import {
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Put,
  Query,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { AuthUser } from '../auth/auth.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { SavedPlacesQueryDto } from './dto/saved-places.dto';
import { SavedPlacesService } from './saved-places.service';

@Controller('places/saved')
export class SavedPlacesController {
  constructor(private readonly savedPlaces: SavedPlacesService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: SavedPlacesQueryDto) {
    return this.savedPlaces.list(user.id, query);
  }

  @Get('ids')
  ids(@CurrentUser() user: AuthUser) {
    return this.savedPlaces.ids(user.id);
  }

  @Put(':placeId')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  save(
    @CurrentUser() user: AuthUser,
    @Param('placeId', ParseUUIDPipe) placeId: string,
  ) {
    return this.savedPlaces.save(user.id, placeId);
  }

  @Delete(':placeId')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  remove(
    @CurrentUser() user: AuthUser,
    @Param('placeId', ParseUUIDPipe) placeId: string,
  ) {
    return this.savedPlaces.remove(user.id, placeId);
  }
}
