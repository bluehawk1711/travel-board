import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';
import { SessionMetaDto } from './session-meta.dto';

export class LoginDto extends SessionMetaDto {
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(72)
  password!: string;
}
