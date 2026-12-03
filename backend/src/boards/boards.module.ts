import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { DrizzleModule } from '../db/dbProvider';
import { AuthModule } from '../auth/auth.module';
import { MailModule } from '../common/mail/mail.module';
import { BoardInvitationsController } from './board-invitations.controller';
import { BoardInvitationsService } from './board-invitations.service';
import { BoardsController } from './boards.controller';
import { BoardsGateway } from './boards.gateway';
import { BoardsService } from './boards.service';

@Module({
  imports: [
    DrizzleModule,
    AuthModule,
    MailModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: configService.getOrThrow('JWT_SECRET'),
        signOptions: { expiresIn: '15m' },
      }),
    }),
  ],
  controllers: [BoardsController, BoardInvitationsController],
  providers: [BoardsService, BoardsGateway, BoardInvitationsService],
  exports: [BoardsService, BoardsGateway],
})
export class BoardsModule {}
