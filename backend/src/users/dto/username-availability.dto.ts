import { IsString, MaxLength } from 'class-validator';

export class UsernameAvailabilityQueryDto {
  @IsString()
  @MaxLength(20)
  username!: string;
}
