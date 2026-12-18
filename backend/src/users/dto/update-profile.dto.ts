import {
  IsBoolean,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  MaxLength,
} from 'class-validator';
import { USERNAME_PATTERN } from '../../../../shared/index';

export class UpdateProfileDto {
  @IsOptional()
  @IsBoolean()
  privateProfile?: boolean;

  @IsOptional()
  @IsString()
  @Matches(USERNAME_PATTERN, { message: 'Invalid username format' })
  username?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  bio?: string;

  @IsOptional()
  @IsUrl()
  @MaxLength(500)
  avatarUrl?: string;

  @IsOptional()
  @IsUrl({
    protocols: ['http', 'https'],
    require_protocol: true,
    require_tld: false,
  })
  @MaxLength(2048)
  bannerUrl?: string;
}
