import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DrizzleModule } from '../db/dbProvider';
import { CatalogClient } from './catalog-client.service';
import { CatalogController } from './catalog.controller';
import { PlacesController } from './places.controller';
import { PlacesService } from './places.service';
import { PlaceExperienceController } from './place-experience.controller';
import { PlaceExperienceService } from './place-experience.service';

@Module({
  // PlacesService reads GOOGLE_PLACES_API_KEY via ConfigService, so the
  // config module must be importable here even though it is global in AppModule.
  imports: [ConfigModule, DrizzleModule],
  controllers: [PlacesController, CatalogController, PlaceExperienceController],
  providers: [PlacesService, CatalogClient, PlaceExperienceService],
  exports: [PlacesService, CatalogClient],
})
export class PlacesModule {}
