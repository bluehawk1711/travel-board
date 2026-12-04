import { IsString, IsUrl, MaxLength } from 'class-validator';

export class CoverCreditDto {
  @IsString()
  @MaxLength(1200)
  attribution!: string;

  @IsUrl({ protocols: ['https'], require_protocol: true })
  @MaxLength(1000)
  sourceUrl!: string;

  @IsUrl({ protocols: ['https'], require_protocol: true })
  @MaxLength(1000)
  licenseUrl!: string;
}
