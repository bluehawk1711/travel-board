import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  MaxLength,
} from 'class-validator';
import {
  ONBOARDING_INTEREST_LABELS,
  PROFILE_INTERESTS_MAX,
  USERNAME_PATTERN,
  type OnboardingInterest,
} from '../../../../shared/index';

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
  @IsString()
  @MaxLength(80)
  homeBase?: string | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(PROFILE_INTERESTS_MAX)
  @ArrayUnique()
  @IsIn(Object.keys(ONBOARDING_INTEREST_LABELS), { each: true })
  onboardingInterests?: OnboardingInterest[];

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
