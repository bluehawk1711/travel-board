import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

const lowercase = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

/** Lowercase words joined by single hyphens, e.g. `city-break`. */
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export class CreateBoardCategoryDto {
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name!: string;

  @Transform(lowercase)
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  @Matches(SLUG_PATTERN, {
    message: 'slug must contain lowercase letters, numbers and hyphens only',
  })
  slug!: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  description?: string | null;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(40)
  icon?: string | null;

  @IsOptional()
  @Transform(lowercase)
  @IsString()
  @Matches(/^#[0-9a-f]{6}$/, {
    message: 'color must be a hex value like #e58b68',
  })
  color?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10000)
  displayOrder?: number;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class UpdateBoardCategoryDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name?: string;

  @IsOptional()
  @Transform(lowercase)
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  @Matches(SLUG_PATTERN, {
    message: 'slug must contain lowercase letters, numbers and hyphens only',
  })
  slug?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  description?: string | null;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(40)
  icon?: string | null;

  @IsOptional()
  @Transform(lowercase)
  @IsString()
  @Matches(/^#[0-9a-f]{6}$/, {
    message: 'color must be a hex value like #e58b68',
  })
  color?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10000)
  displayOrder?: number;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}
