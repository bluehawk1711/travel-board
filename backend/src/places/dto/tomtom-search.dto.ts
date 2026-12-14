import {
  IsIn,
  IsInt,
  IsLatitude,
  IsLongitude,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';

export class TomTomSearchDto {
  @IsString()
  @Matches(/\S/)
  @MaxLength(200)
  query!: string;

  @IsUUID()
  sessionId!: string;

  @IsOptional()
  @Type(() => Number)
  @IsLatitude()
  latitude?: number;

  @IsOptional()
  @Type(() => Number)
  @IsLongitude()
  longitude?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  radiusMeters?: number;

  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z]{2}$/)
  countryCodeIso2?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  language?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  maxResults?: number;
}

export class TomTomDetailsDto {
  @IsIn(['poi', 'address', 'street', 'intersection', 'area'])
  type!: 'poi' | 'address' | 'street' | 'intersection' | 'area';

  @IsString()
  @Matches(/^[A-Za-z0-9_-]{1,128}$/)
  id!: string;

  @IsUUID()
  sessionId!: string;
}
