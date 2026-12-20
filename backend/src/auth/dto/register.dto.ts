import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsEmail,
  IsIn,
  IsOptional,
  IsNotEmpty,
  IsString,
  MaxLength,
  Matches,
  MinLength,
} from 'class-validator';
import {
  ONBOARDING_INTEREST_LABELS,
  ONBOARDING_PLAN_LABELS,
  USERNAME_PATTERN,
  type OnboardingInterest,
  type OnboardingPlan,
} from '../../../../shared/index';
import { MESSAGES } from '../../common/messages';
import { SessionMetaDto } from './session-meta.dto';

export class RegisterDto extends SessionMetaDto {
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(72)
  password!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;

  /** A handle is captured during mobile registration; older clients may omit it. */
  @IsOptional()
  @IsString()
  @MaxLength(20)
  @Matches(USERNAME_PATTERN, { message: MESSAGES.AUTH.USERNAME_INVALID })
  username?: string;

  @IsOptional()
  @IsIn(Object.keys(ONBOARDING_PLAN_LABELS))
  onboardingPlan?: OnboardingPlan | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(3)
  @ArrayUnique()
  @IsIn(Object.keys(ONBOARDING_INTEREST_LABELS), { each: true })
  onboardingInterests?: OnboardingInterest[];
}
