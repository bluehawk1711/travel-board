import { Module } from '@nestjs/common';
import { DrizzleModule } from '../db/dbProvider';
import { BoardsModule } from '../boards/boards.module';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';
import { SocialModule } from '../social/social.module';

@Module({
  imports: [DrizzleModule, BoardsModule, SocialModule],
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
