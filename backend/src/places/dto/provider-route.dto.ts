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
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class ProviderRouteOptionsDto {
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

  @IsOptional()
  @IsString()
  @MaxLength(2048)
  @Matches(/\S/)
  pageToken?: string;
}

export class ProviderRouteSearchDto extends ProviderRouteOptionsDto {
  @IsString()
  @Matches(/\S/)
  @MaxLength(200)
  query!: string;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(5)
  @IsString({ each: true })
  @Matches(/^[a-z][a-z0-9_]{0,63}$/, { each: true })
  includedTypes?: string[];
}

export class ProviderRouteNearbyDto extends ProviderRouteOptionsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(5)
  @IsString({ each: true })
  @Matches(/^[a-z][a-z0-9_]{0,63}$/, { each: true })
  includedTypes!: string[];
}

export class ProviderRoutePlaceReferenceDto {
  @IsIn(['google'])
  provider!: 'google';

  @IsString()
  @Matches(/^[A-Za-z0-9_-]{1,128}$/)
  providerId!: string;

  @IsIn(['poi', 'address', 'street', 'intersection', 'area', 'place'])
  providerType!: string;
}

export class ProviderRouteDetailsDto {
  @ValidateNested()
  @Type(() => ProviderRoutePlaceReferenceDto)
  reference!: ProviderRoutePlaceReferenceDto;

  @IsUUID()
  sessionId!: string;
}
