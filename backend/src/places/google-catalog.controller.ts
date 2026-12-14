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
  GoogleDetailsDto,
  GoogleNearbyDto,
  GoogleSearchOptionsDto,
  GoogleSearchDto,
} from './dto/google-search.dto';

function validateSearchOptions(dto: GoogleSearchOptionsDto) {
  if (
    (dto.latitude === undefined) !== (dto.longitude === undefined) ||
    (dto.radiusMeters !== undefined && dto.latitude === undefined)
  ) {
    throw new BadRequestException(MESSAGES.PLACES.CATALOG_INVALID_QUERY);
  }
}

@ApiTags('places')
@ApiBearerAuth('bearer')
@Controller('places/catalog/google')
export class GoogleCatalogController {
  constructor(private readonly catalog: CatalogClient) {}

  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  @Post('suggest')
  suggest(@CurrentUser() user: AuthUser, @Body() dto: GoogleSearchDto) {
    validateSearchOptions(dto);
    return this.catalog.providerPost('google', 'suggest', user.id, dto);
  }

  @Throttle({ default: { limit: 12, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  @Post('discover')
  discover(@CurrentUser() user: AuthUser, @Body() dto: GoogleSearchDto) {
    validateSearchOptions(dto);
    return this.catalog.providerPost('google', 'discover', user.id, dto);
  }

  @Throttle({ default: { limit: 12, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  @Post('nearby')
  nearby(@CurrentUser() user: AuthUser, @Body() dto: GoogleNearbyDto) {
    validateSearchOptions(dto);
    if (dto.latitude === undefined || dto.radiusMeters === undefined) {
      throw new BadRequestException(MESSAGES.PLACES.CATALOG_INVALID_QUERY);
    }
    return this.catalog.providerPost('google', 'nearby', user.id, dto);
  }

  @Throttle({ default: { limit: 12, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  @Post('details')
  details(@CurrentUser() user: AuthUser, @Body() dto: GoogleDetailsDto) {
    return this.catalog.providerPost('google', 'details', user.id, dto);
  }
}
