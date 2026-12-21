import {
  Controller,
  Get,
  Header,
  Param,
  ParseEnumPipe,
  ParseUUIDPipe,
  Query,
  StreamableFile,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../auth/decorators/public.decorator';
import { CatalogClient } from './catalog-client.service';
import {
  CatalogCityDto,
  CatalogNearbyDto,
  CatalogPageDto,
  CatalogPlacesDto,
  CatalogProviderPhotoDto,
} from './dto/catalog-places.dto';

enum CatalogGeography {
  CITIES = 'cities',
  STATES = 'states',
  COUNTRIES = 'countries',
  CATEGORIES = 'categories',
}

@ApiTags('places')
@Public()
@Throttle({ default: { limit: 60, ttl: 60_000 } })
@Controller('places/catalog')
export class CatalogController {
  constructor(private readonly catalog: CatalogClient) {}

  @Get()
  list(@Query() query: CatalogPlacesDto) {
    return this.catalog.get('/places', query);
  }

  @Get('search')
  search(@Query() query: CatalogPlacesDto) {
    return this.catalog.get('/places/search', query);
  }

  @Get('autocomplete')
  autocomplete(@Query() query: CatalogPlacesDto) {
    return this.catalog.get('/places/autocomplete', query);
  }

  @Get('nearby')
  nearby(@Query() query: CatalogNearbyDto) {
    return this.catalog.get('/places/nearby', query);
  }

  @Get('featured')
  featured(@Query() query: CatalogPlacesDto) {
    return this.catalog.get('/places/featured', query);
  }

  @Get('places/:id')
  detail(@Param('id', ParseUUIDPipe) id: string) {
    return this.catalog.get(`/places/${id}`);
  }

  @Get('places/:id/photos')
  photos(@Param('id', ParseUUIDPipe) id: string) {
    return this.catalog.get(`/places/${id}/photos`);
  }

  @Get('provider-photo')
  @Throttle({ default: { limit: 180, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  async providerPhoto(@Query() query: CatalogProviderPhotoDto) {
    const photo = await this.catalog.providerPhoto(query.name, query.w ?? 800);
    return new StreamableFile(photo.buffer, {
      type: photo.contentType,
      length: photo.buffer.length,
    });
  }

  @Get('dev-photos/:file')
  @Throttle({ default: { limit: 180, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  async devPhoto(@Param('file') file: string) {
    const photo = await this.catalog.localPhoto(file);
    return new StreamableFile(photo, { type: 'image/webp' });
  }

  @Get('cities/:slug')
  city(@Param() { slug }: CatalogCityDto) {
    return this.catalog.get(`/cities/${slug}`);
  }

  @Get(':resource')
  geography(
    @Param('resource', new ParseEnumPipe(CatalogGeography))
    resource: CatalogGeography,
    @Query() query: CatalogPageDto,
  ) {
    return this.catalog.get(`/${resource}`, query);
  }
}
