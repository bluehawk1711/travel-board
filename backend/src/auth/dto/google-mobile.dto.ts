import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsJWT,
  IsOptional,
  IsString,
} from 'class-validator';
import {
  ONBOARDING_INTEREST_LABELS,
  ONBOARDING_PLAN_LABELS,
  type OnboardingInterest,
  type OnboardingPlan,
} from '../../../../shared/index';
import { SessionMetaDto } from './session-meta.dto';

/** Body for `POST /auth/google/mobile` — a Google id_token from the app. */
export class GoogleMobileDto extends SessionMetaDto {
  @IsString()
  @IsJWT()
  idToken!: string;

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
