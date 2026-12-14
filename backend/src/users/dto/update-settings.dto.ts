import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  Length,
  ValidateNested,
} from 'class-validator';

export class UpdateNotificationPreferencesDto {
  @IsOptional()
  @IsBoolean()
  boardActivity?: boolean;

  @IsOptional()
  @IsBoolean()
  boardInvitations?: boolean;

  @IsOptional()
  @IsBoolean()
  messages?: boolean;

  @IsOptional()
  @IsBoolean()
  mentions?: boolean;

  @IsOptional()
  @IsBoolean()
  announcements?: boolean;

  @IsOptional()
  @IsBoolean()
  polls?: boolean;

  @IsOptional()
  @IsBoolean()
  checklistAssignments?: boolean;

  @IsOptional()
  @IsBoolean()
  placeChanges?: boolean;

  @IsOptional()
  @IsBoolean()
  itineraryUpdates?: boolean;

  @IsOptional()
  @IsBoolean()
  tripReminders?: boolean;

  @IsOptional()
  @IsBoolean()
  socialFollows?: boolean;
}

/**
 * Mirrors the `theme_mode` Postgres enum and `THEME_MODES` in the repo-level
 * `shared/index.ts` (backend can't import across the package root without
 * changing nest build's dist layout — keep the three lists in sync).
 */
const THEME_MODES = ['SYSTEM', 'LIGHT', 'DARK'] as const;

/**
 * Per-user preferences. All fields optional — PATCH semantics; the service
 * upserts the row on first access.
 */
export class UpdateSettingsDto {
  @IsOptional()
  @IsIn(THEME_MODES)
  themeMode?: (typeof THEME_MODES)[number];

  @IsOptional()
  @IsBoolean()
  notificationsEnabled?: boolean;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => UpdateNotificationPreferencesDto)
  notificationPreferences?: UpdateNotificationPreferencesDto;

  @IsOptional()
  @IsBoolean()
  emailUpdates?: boolean;

  @IsOptional()
  @IsString()
  @Length(3, 3)
  currency?: string;
}
