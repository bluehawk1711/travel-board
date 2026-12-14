import {
  ArrayMaxSize,
  ArrayUnique,
  IsBoolean,
  IsArray,
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsInt,
  IsString,
  IsUUID,
  MaxLength,
  Matches,
  Min,
  Max,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { CoverCreditDto } from './cover-credit.dto';

export class UpdateBoardDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  destination?: string;

  @IsOptional()
  @IsEnum(['ITINERARY', 'FREEFORM'])
  boardType?: 'ITINERARY' | 'FREEFORM';

  @IsOptional()
  @IsEnum(['TRIP', 'HANGOUT', 'DATE', 'HIKING', 'NIGHT_OUT', 'CUSTOM'])
  experienceType?:
    'TRIP' | 'HANGOUT' | 'DATE' | 'HIKING' | 'NIGHT_OUT' | 'CUSTOM';

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @ArrayUnique()
  @IsString({ each: true })
  @MaxLength(60, { each: true })
  activityPreferences?: string[];

  /** Send null to clear the board's trip theme. */
  @IsOptional()
  @IsUUID()
  categoryId?: string | null;

  @IsOptional()
  @IsEnum(['PUBLIC', 'PRIVATE'])
  visibility?: 'PUBLIC' | 'PRIVATE';

  @IsOptional()
  @IsDateString({ strict: true })
  startDate?: string | null;

  @IsOptional()
  @IsDateString({ strict: true })
  endDate?: string | null;

  @IsOptional()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  startTime?: string | null;

  @IsOptional()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  endTime?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  coverImageUrl?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => CoverCreditDto)
  coverCredit?: CoverCreditDto | null;

  /** Archive (true) or restore (false) the board. */
  @IsOptional()
  @IsBoolean()
  archived?: boolean;

  @IsOptional()
  @Matches(/^[A-Z]{3}$/)
  currency?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(60)
  dayCount?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(90)
  reminderDays?: number | null;
}
