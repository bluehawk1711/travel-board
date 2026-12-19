import { Module } from '@nestjs/common';
import { DrizzleModule } from '../db/dbProvider';
import { PlacesModule } from '../places/places.module';
import { UploadsModule } from '../uploads/uploads.module';
import { ExperiencesController } from './experiences.controller';
import { ExperiencesService } from './experiences.service';

@Module({
  imports: [DrizzleModule, PlacesModule, UploadsModule],
  controllers: [ExperiencesController],
  providers: [ExperiencesService],
  exports: [ExperiencesService],
})
export class ExperiencesModule {}
