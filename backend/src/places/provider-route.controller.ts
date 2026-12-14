import {
  BadRequestException,
  Body,
  Controller,
  Header,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthUser } from '../auth/auth.service';
import { MESSAGES } from '../common/messages';
import { CatalogClient } from './catalog-client.service';
import {
  ProviderRouteDetailsDto,
  ProviderRouteNearbyDto,
  ProviderRouteOptionsDto,
  ProviderRouteSearchDto,
} from './dto/provider-route.dto';

function validateCoordinates(dto: ProviderRouteOptionsDto) {
  if (
    (dto.latitude === undefined) !== (dto.longitude === undefined) ||
    (dto.radiusMeters !== undefined && dto.latitude === undefined)
  ) {
    throw new BadRequestException(MESSAGES.PLACES.CATALOG_INVALID_QUERY);
  }
}

@ApiTags('places')
@ApiBearerAuth('bearer')
@Controller('places/catalog/provider')
export class ProviderRouteController {
  constructor(private readonly catalog: CatalogClient) {}

  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  @Post('suggest')
  suggest(@CurrentUser() user: AuthUser, @Body() dto: ProviderRouteSearchDto) {
    validateCoordinates(dto);
    return this.catalog.providerRoutePost('suggest', user.id, dto);
  }

  @Throttle({ default: { limit: 12, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  @Post('discover')
  discover(@CurrentUser() user: AuthUser, @Body() dto: ProviderRouteSearchDto) {
    validateCoordinates(dto);
    return this.catalog.providerRoutePost('discover', user.id, dto);
  }

  @Throttle({ default: { limit: 12, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  @Post('nearby')
  nearby(@CurrentUser() user: AuthUser, @Body() dto: ProviderRouteNearbyDto) {
    validateCoordinates(dto);
    if (dto.latitude === undefined || dto.radiusMeters === undefined) {
      throw new BadRequestException(MESSAGES.PLACES.CATALOG_INVALID_QUERY);
    }
    return this.catalog.providerRoutePost('nearby', user.id, dto);
  }

  @Throttle({ default: { limit: 12, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  @Post('details')
  details(@CurrentUser() user: AuthUser, @Body() dto: ProviderRouteDetailsDto) {
    return this.catalog.providerRoutePost('details', user.id, dto);
  }
}
