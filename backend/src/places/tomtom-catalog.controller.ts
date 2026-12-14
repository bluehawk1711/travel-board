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
import { CatalogClient } from './catalog-client.service';
import { TomTomDetailsDto, TomTomSearchDto } from './dto/tomtom-search.dto';
import { MESSAGES } from '../common/messages';

function validateSearchOptions(dto: TomTomSearchDto, maximumResults: number) {
  if (
    (dto.latitude === undefined) !== (dto.longitude === undefined) ||
    (dto.radiusMeters !== undefined && dto.latitude === undefined) ||
    (dto.maxResults !== undefined && dto.maxResults > maximumResults)
  ) {
    throw new BadRequestException(MESSAGES.PLACES.CATALOG_INVALID_QUERY);
  }
}

@ApiTags('places')
@ApiBearerAuth('bearer')
@Controller('places/catalog/tomtom')
export class TomTomCatalogController {
  constructor(private readonly catalog: CatalogClient) {}

  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  @Post('suggest')
  suggest(@CurrentUser() user: AuthUser, @Body() dto: TomTomSearchDto) {
    validateSearchOptions(dto, 10);
    return this.catalog.providerPost('tomtom', 'suggest', user.id, dto);
  }

  @Throttle({ default: { limit: 12, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  @Post('discover')
  discover(@CurrentUser() user: AuthUser, @Body() dto: TomTomSearchDto) {
    validateSearchOptions(dto, 100);
    return this.catalog.providerPost('tomtom', 'discover', user.id, dto);
  }

  @Throttle({ default: { limit: 12, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  @Post('details')
  details(@CurrentUser() user: AuthUser, @Body() dto: TomTomDetailsDto) {
    return this.catalog.providerPost('tomtom', 'details', user.id, dto);
  }
}
