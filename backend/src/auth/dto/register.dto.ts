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
  MinLength,
} from 'class-validator';
import {
  ONBOARDING_INTEREST_LABELS,
  ONBOARDING_PLAN_LABELS,
  type OnboardingInterest,
  type OnboardingPlan,
} from '../../../../shared/index';

export class RegisterDto {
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
