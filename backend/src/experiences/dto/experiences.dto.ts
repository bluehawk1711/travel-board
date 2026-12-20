import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export const EXPERIENCE_AUDIENCES = ['PUBLIC', 'FOLLOWERS'] as const;
export type ExperienceAudience = (typeof EXPERIENCE_AUDIENCES)[number];

export class ExperienceFeedQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  cursor?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(30)
  limit?: number;

  @IsOptional()
  @IsUUID()
  authorId?: string;
}

export class CreateExperienceDto {
  @IsString()
  @Matches(/\S/)
  @MaxLength(120)
  placeId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1200)
  caption?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(8)
  @ArrayUnique()
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  highlights?: string[];

  @IsIn(EXPERIENCE_AUDIENCES)
  audience!: ExperienceAudience;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(6)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  mediaIds?: string[];

  @IsString()
  @MinLength(8)
  @MaxLength(100)
  @Matches(/^[A-Za-z0-9_-]+$/)
  idempotencyKey!: string;
}

export class UpdateExperienceDto {
  @IsOptional()
  @IsString()
  @MaxLength(1200)
  caption?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(8)
  @ArrayUnique()
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  highlights?: string[];

  @IsOptional()
  @IsIn(EXPERIENCE_AUDIENCES)
  audience?: ExperienceAudience;
}
