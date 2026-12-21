import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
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

export class GoogleSearchOptionsDto {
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
  @Max(50_000)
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
  @Max(20)
  maxResults?: number;

  @IsOptional()
  @IsString()
  @MaxLength(2048)
  @Matches(/\S/)
  pageToken?: string;
}

export class GoogleSearchDto extends GoogleSearchOptionsDto {
  @IsString()
  @Matches(/\S/)
  @MaxLength(200)
  query!: string;
}

export class GoogleNearbyDto extends GoogleSearchOptionsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(5)
  @IsString({ each: true })
  @Matches(/^[a-z][a-z0-9_]{0,63}$/, { each: true })
  includedTypes!: string[];
}

export class GoogleDetailsDto {
  @IsIn(['place'])
  type!: 'place';

  @IsString()
  @Matches(/^[A-Za-z0-9_-]{1,128}$/)
  id!: string;

  @IsUUID()
  sessionId!: string;
}
