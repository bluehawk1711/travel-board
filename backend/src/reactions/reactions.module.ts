import { Module } from '@nestjs/common';
import { BoardsModule } from '../boards/boards.module';
import { ChatModule } from '../chat/chat.module';
import { DrizzleModule } from '../db/dbProvider';
import { ReactionsController } from './reactions.controller';
import { ReactionsService } from './reactions.service';

@Module({
  imports: [DrizzleModule, BoardsModule, ChatModule],
  controllers: [ReactionsController],
  providers: [ReactionsService],
  exports: [ReactionsService],
})
export class ReactionsModule {}
