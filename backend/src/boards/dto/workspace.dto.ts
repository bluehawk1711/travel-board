import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDateString,
  IsDefined,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  EXCHANGE_RATE_PATTERN,
  MAX_EXPENSE_MINOR,
} from '../../../../shared/trip-budget';
import {
  ITINERARY_ENTRY_TYPES,
  TRAVEL_MODES,
} from '../../../../shared/trip-itinerary';
import type {
  ItineraryEntryType,
  TravelMode,
  TravelPace,
} from '../../../../shared/trip-itinerary';
import { TRIP_CURRENCIES } from '../../../../shared/trip';
import { CLOCK_PATTERN } from './item.dto';

export class ItinerarySettingsDto {
  @IsIn(['relaxed', 'balanced', 'packed'])
  pace!: TravelPace;

  @Matches(CLOCK_PATTERN)
  startTime!: string;

  @Matches(CLOCK_PATTERN)
  endTime!: string;

  @IsIn(TRAVEL_MODES)
  travelMode!: TravelMode;

  @IsBoolean()
  respectOrder!: boolean;

  @IsBoolean()
  includeBreaks!: boolean;

  @IsBoolean()
  includeTravel!: boolean;

  @IsBoolean()
  includeExpenses!: boolean;

  @IsOptional()
  @IsBoolean()
  includeAccommodation?: boolean;

  @IsBoolean()
  scheduleUnassigned!: boolean;
}

export class GenerateItineraryDto {
  @IsDefined()
  @ValidateNested()
  @Type(() => ItinerarySettingsDto)
  settings!: ItinerarySettingsDto;

  @IsInt()
  @Min(0)
  revision!: number;

  @Matches(/^[a-f0-9]{64}$/)
  sourceRevision!: string;

  @IsOptional()
  @IsUUID()
  dayId?: string;

  @IsOptional()
  @IsBoolean()
  replaceManual?: boolean;
}

class ItineraryEntryDto {
  @IsOptional()
  @IsString()
  @MaxLength(160)
  id?: string;

  @IsUUID()
  dayId!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title!: string;

  @IsIn(ITINERARY_ENTRY_TYPES)
  kind!: ItineraryEntryType;

  @ValidateIf((_, value) => value !== null)
  @Matches(CLOCK_PATTERN)
  startTime!: string | null;

  @ValidateIf((_, value) => value !== null)
  @IsInt()
  @Min(1)
  @Max(1440)
  durationMinutes!: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string | null;
}

export class EditItineraryDto {
  @IsInt()
  @Min(1)
  revision!: number;

  @IsOptional()
  @Type(() => ItineraryEntryDto)
  @ValidateNested()
  entry?: ItineraryEntryDto;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  removeId?: string;
}

export class ShareItineraryDto {
  @IsBoolean()
  notes!: boolean;

  @IsBoolean()
  travelers!: boolean;

  @IsBoolean()
  budget!: boolean;

  @IsBoolean()
  map!: boolean;
}

class BudgetCategoryDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  category!: string;

  @IsInt()
  @Min(0)
  @Max(MAX_EXPENSE_MINOR)
  amountMinor!: number;
}

export class TripBudgetDto {
  @IsIn(TRIP_CURRENCIES)
  currency!: string;

  @ValidateIf((_, value) => value !== null)
  @IsInt()
  @Min(0)
  @Max(MAX_EXPENSE_MINOR)
  limitMinor!: number | null;

  @ValidateIf((_, value) => value !== null)
  @IsInt()
  @Min(0)
  @Max(MAX_EXPENSE_MINOR)
  dailyLimitMinor!: number | null;

  @IsArray()
  @ArrayMaxSize(40)
  @ArrayUnique((entry: BudgetCategoryDto | null) =>
    typeof entry?.category === 'string'
      ? entry.category.trim().toLowerCase()
      : undefined,
  )
  @IsObject({ each: true })
  @Type(() => BudgetCategoryDto)
  @ValidateNested({ each: true })
  categoryLimits!: BudgetCategoryDto[];

  @ValidateIf((_, value) => value !== null)
  @IsInt()
  @Min(1)
  @Max(100)
  travelerCount!: number | null;
}

class ExpenseShareDto {
  @IsUUID()
  userId!: string;

  @IsInt()
  @Min(0)
  @Max(MAX_EXPENSE_MINOR)
  amountMinor!: number;
}

export class TripExpenseDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  title!: string;

  @IsInt()
  @Min(1)
  @Max(MAX_EXPENSE_MINOR)
  amountMinor!: number;

  @IsIn(TRIP_CURRENCIES)
  currency!: string;

  @IsOptional()
  @Matches(EXCHANGE_RATE_PATTERN)
  exchangeRate?: string | null;

  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  category!: string;

  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date!: string;

  @IsOptional()
  @IsUUID()
  sectionId?: string | null;

  @IsOptional()
  @IsUUID()
  itemId?: string | null;

  @IsOptional()
  @IsUUID()
  paidBy?: string | null;

  @IsIn(['planned', 'actual'])
  status!: 'planned' | 'actual';

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  participantIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ArrayUnique((share: ExpenseShareDto | null) => share?.userId)
  @IsObject({ each: true })
  @Type(() => ExpenseShareDto)
  @ValidateNested({ each: true })
  shares?: ExpenseShareDto[];

  @IsOptional()
  @IsDateString({ strict: true })
  expectedUpdatedAt?: string;
}
