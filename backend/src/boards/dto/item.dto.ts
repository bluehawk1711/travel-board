import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsDateString,
  IsEnum,
  IsInt,
  IsLatitude,
  IsLongitude,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { MAX_EXPENSE_MINOR } from '../../../../shared/trip-budget';
import { CoverCreditDto } from './cover-credit.dto';

export const BOARD_ITEM_TYPES = [
  'PLACE',
  'IMAGE',
  'NOTE',
  'LINK',
  'RESTAURANT',
  'HOTEL',
  'ACTIVITY',
  'RESERVATION',
  'EXPENSE',
  'CHECKLIST',
] as const;

/** 'HH:MM' — trip-local, no zone (an itinerary time is wall-clock). */
export const CLOCK_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export class VisitDetailsDto {
  @IsOptional()
  @IsString()
  @MaxLength(150)
  city?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  country?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(600)
  openingHours?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  providerAttribution?: string | null;

  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(1440)
  durationMinutes?: number | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_EXPENSE_MINOR)
  estimatedCostMinor?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string | null;

  @ValidateIf((_, value) => value !== undefined)
  @IsIn(['planned', 'visited'])
  status?: 'planned' | 'visited';

  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  arrivalLocked?: boolean;

  @IsOptional()
  @Type(() => CoverCreditDto)
  @ValidateNested()
  photoCredit?: CoverCreditDto | null;
}

export class CreateItemDto {
  @IsEnum(BOARD_ITEM_TYPES)
  type!: (typeof BOARD_ITEM_TYPES)[number];

  @ValidateIf((_, value) => value !== null)
  @IsUUID()
  sectionId!: string | null;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  imageUrl?: string;

  @IsOptional()
  @IsUrl()
  @MaxLength(2000)
  url?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  placeId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  placeCategory?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100_000)
  position?: number;

  @IsOptional()
  @IsLatitude()
  lat?: number;

  @IsOptional()
  @IsLongitude()
  lng?: number;

  @IsOptional()
  @IsDateString()
  date?: string;

  /** Canvas world coordinates (FREEFORM boards). */
  @IsOptional()
  @IsNumber()
  @Min(-50_000)
  @Max(50_000)
  canvasX?: number;

  @IsOptional()
  @IsNumber()
  @Min(-50_000)
  @Max(50_000)
  canvasY?: number;

  /** Node footprint on the canvas (null = the client's default card size). */
  @IsOptional()
  @IsNumber()
  @Min(40)
  @Max(20_000)
  canvasW?: number;

  @IsOptional()
  @IsNumber()
  @Min(40)
  @Max(20_000)
  canvasH?: number;

  /** Clockwise rotation in degrees. */
  @IsOptional()
  @IsNumber()
  @Min(-360)
  @Max(360)
  rotation?: number;

  /** Paint order on the canvas — higher is on top. */
  @IsOptional()
  @IsInt()
  @Min(-10_000)
  @Max(10_000)
  zIndex?: number;

  /** 'HH:MM' start time shown on the timeline. */
  @IsOptional()
  @Matches(CLOCK_PATTERN)
  startTime?: string;

  /** Raw block payload — `normalizeMetadata` keeps only the fields of `type`. */
  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;

  @IsOptional()
  @Type(() => VisitDetailsDto)
  @ValidateNested()
  visit?: VisitDetailsDto;
}

export class UpdateItemDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  imageUrl?: string;

  @IsOptional()
  @IsUrl()
  @MaxLength(2000)
  url?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  placeId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  placeCategory?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100_000)
  position?: number;

  @IsOptional()
  @IsLatitude()
  lat?: number;

  @IsOptional()
  @IsLongitude()
  lng?: number;

  @IsOptional()
  @IsDateString()
  date?: string;

  /** Canvas world coordinates (FREEFORM boards). */
  @IsOptional()
  @IsNumber()
  @Min(-50_000)
  @Max(50_000)
  canvasX?: number;

  @IsOptional()
  @IsNumber()
  @Min(-50_000)
  @Max(50_000)
  canvasY?: number;

  /** Node footprint on the canvas (null = the client's default card size). */
  @IsOptional()
  @IsNumber()
  @Min(40)
  @Max(20_000)
  canvasW?: number;

  @IsOptional()
  @IsNumber()
  @Min(40)
  @Max(20_000)
  canvasH?: number;

  /** Clockwise rotation in degrees. */
  @IsOptional()
  @IsNumber()
  @Min(-360)
  @Max(360)
  rotation?: number;

  /** Paint order on the canvas — higher is on top. */
  @IsOptional()
  @IsInt()
  @Min(-10_000)
  @Max(10_000)
  zIndex?: number;

  /** 'HH:MM' start time shown on the timeline. */
  @IsOptional()
  @Matches(CLOCK_PATTERN)
  startTime?: string | null;

  /** Raw block payload — `normalizeMetadata` keeps only the fields of `type`. */
  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;

  @IsOptional()
  @Type(() => VisitDetailsDto)
  @ValidateNested()
  visit?: VisitDetailsDto;
}
