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
import { BoardDrivingController } from './board-driving.controller';
import { BoardDrivingService } from './board-driving.service';
import { BoardDrivePlacesService } from './board-drive-places.service';
import { BoardRemindersService } from './board-reminders.service';
import { PlacesModule } from '../places/places.module';
import {
  ItineraryPresentationController,
  TravelWorkspaceController,
} from './travel-workspace.controller';
import { TripBudgetService } from './trip-budget.service';
import { TripItineraryService } from './trip-itinerary.service';
import { ChatModule } from '../chat/chat.module';
import { CollaborationInvitationsController } from './collaboration-invitations.controller';
import { CollaborationInvitationsService } from './collaboration-invitations.service';

@Module({
  imports: [
    DrizzleModule,
    AuthModule,
    MailModule,
    PlacesModule,
    ChatModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: configService.getOrThrow('JWT_SECRET'),
        signOptions: { expiresIn: '15m' },
      }),
    }),
  ],
  controllers: [
    BoardsController,
    BoardInvitationsController,
    CollaborationInvitationsController,
    BoardDrivingController,
    TravelWorkspaceController,
    ItineraryPresentationController,
  ],
  providers: [
    BoardsService,
    BoardsGateway,
    BoardInvitationsService,
    CollaborationInvitationsService,
    BoardDrivingService,
    BoardDrivePlacesService,
    BoardRemindersService,
    TripBudgetService,
    TripItineraryService,
  ],
  exports: [BoardsService, BoardsGateway],
})
export class BoardsModule {}
