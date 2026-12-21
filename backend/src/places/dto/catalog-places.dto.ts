import { Type } from 'class-transformer';
import {
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export class CatalogPageDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10_000)
  offset?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class CatalogPlacesDto extends CatalogPageDto {
  @IsOptional()
  @IsString()
  @Matches(/\S/)
  @MaxLength(120)
  q?: string;

  @IsOptional()
  @IsString()
  @Matches(/\S/)
  @MaxLength(120)
  destination?: string;

  @IsOptional()
  @IsString()
  @Matches(/\S/)
  @MaxLength(120)
  country?: string;

  @IsOptional()
  @IsString()
  @Matches(SLUG)
  @MaxLength(120)
  region?: string;

  @IsOptional()
  @IsString()
  @Matches(SLUG)
  @MaxLength(120)
  city?: string;

  @IsOptional()
  @IsString()
  @Matches(SLUG)
  @MaxLength(120)
  category?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  west?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  east?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  south?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  north?: number;
}

export class CatalogNearbyDto extends CatalogPlacesDto {
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  lat!: number;

  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  lng!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100_000)
  radius?: number;
}

export class CatalogCityDto {
  @IsString()
  @Matches(SLUG)
  @MaxLength(120)
  slug!: string;
}

export class CatalogProviderPhotoDto {
  @IsString()
  @Matches(/^places\/[A-Za-z0-9_-]+\/photos\/[A-Za-z0-9_-]+$/)
  @MaxLength(300)
  name!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(64)
  @Max(1600)
  w?: number;
}
