import { Module } from '@nestjs/common';
import { DrizzleModule } from '../db/dbProvider';
import { BlocksController } from './blocks.controller';
import { BlocksService } from './blocks.service';

@Module({
  imports: [DrizzleModule],
  controllers: [BlocksController],
  providers: [BlocksService],
  exports: [BlocksService],
})
export class SocialModule {}
