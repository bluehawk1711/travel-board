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
import { PushModule } from '../push/push.module';
import { BoardPlacePushService } from './board-place-push.service';
import { BoardItineraryPushService } from './board-itinerary-push.service';
import { BoardChecklistPushService } from './board-checklist-push.service';
import { BoardChecklistsController } from './board-checklists.controller';
import { BoardChecklistsService } from './board-checklists.service';
import { BoardAnnouncementsController } from './board-announcements.controller';
import { BoardAnnouncementsService } from './board-announcements.service';
import { BoardNotesController } from './board-notes.controller';
import { BoardNotesService } from './board-notes.service';
import { NotificationsModule } from '../notifications/notifications.module';
import { SocialModule } from '../social/social.module';
import { BoardOverviewController } from './board-overview.controller';
import { BoardOverviewService } from './board-overview.service';
import {
  BoardNotificationSettingsController,
  BoardNotificationSettingsService,
} from './board-notification-settings';

@Module({
  imports: [
    DrizzleModule,
    AuthModule,
    MailModule,
    PlacesModule,
    ChatModule,
    PushModule,
    NotificationsModule,
    SocialModule,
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
    BoardOverviewController,
    BoardsController,
    BoardInvitationsController,
    CollaborationInvitationsController,
    BoardDrivingController,
    TravelWorkspaceController,
    ItineraryPresentationController,
    BoardChecklistsController,
    BoardAnnouncementsController,
    BoardNotesController,
    BoardNotificationSettingsController,
  ],
  providers: [
    BoardOverviewService,
    BoardsService,
    BoardsGateway,
    BoardInvitationsService,
    CollaborationInvitationsService,
    BoardDrivingService,
    BoardDrivePlacesService,
    BoardRemindersService,
    BoardPlacePushService,
    BoardItineraryPushService,
    BoardChecklistPushService,
    BoardChecklistsService,
    BoardAnnouncementsService,
    BoardNotesService,
    BoardNotificationSettingsService,
    TripBudgetService,
    TripItineraryService,
  ],
  exports: [BoardsService, BoardsGateway],
})
export class BoardsModule {}
