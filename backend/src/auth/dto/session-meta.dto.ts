import { IsOptional, IsString, MaxLength } from 'class-validator';

/** Optional device metadata sent with sign-in requests for the devices list. */
export class SessionMetaDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  deviceName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  platform?: string;
}
