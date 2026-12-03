import { IsEmail, IsOptional, IsString, MaxLength } from 'class-validator';

export class DeleteMyAccountDto {
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsOptional()
  @IsString()
  @MaxLength(72)
  password?: string;
}
