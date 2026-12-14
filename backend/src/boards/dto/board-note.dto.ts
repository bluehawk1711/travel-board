import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class CreateBoardNoteDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  title!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(10000)
  content!: string;

  @IsOptional()
  @IsIn(['SHARED', 'PRIVATE'])
  visibility?: 'SHARED' | 'PRIVATE';

  @IsOptional()
  @IsUUID()
  relatedItemId?: string | null;

  @IsOptional()
  @IsUUID()
  sectionId?: string | null;
}

export class UpdateBoardNoteDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  title?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(10000)
  content?: string;

  @IsOptional()
  @IsUUID()
  relatedItemId?: string | null;

  @IsOptional()
  @IsUUID()
  sectionId?: string | null;
}
