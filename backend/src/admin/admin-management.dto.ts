import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  Max,
  Min,
  IsString,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';

function trim({ value }: { value: unknown }) {
  return typeof value === 'string' ? value.trim() : value;
}

export class AdminAnalyticsDto {
  @Type(() => Number)
  @IsIn([7, 30, 90])
  days: 7 | 30 | 90 = 30;
}

export class AdminPageDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  page = 1;
}

export class AdminAccountDto {
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name!: string;

  @Transform(trim)
  @IsString()
  @MaxLength(300)
  bio!: string;
}

export class AdminBoardDto {
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  title!: string;

  @Transform(trim)
  @IsString()
  @MaxLength(200)
  destination!: string;

  @Transform(trim)
  @IsString()
  @MaxLength(2000)
  description!: string;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsIn(['PRIVATE'])
  visibility?: 'PRIVATE';
}
