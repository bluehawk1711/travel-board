import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateIf,
} from 'class-validator';

export class CreateChecklistGroupDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  title!: string;

  @IsOptional()
  @IsIn(['SHARED', 'PRIVATE'])
  visibility?: 'SHARED' | 'PRIVATE';
}

export class UpdateChecklistGroupDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  title!: string;
}

export class ApplyChecklistTemplateDto {
  /** Omit to apply every template group that is not already present. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  groupKeys?: string[];
}

export class ReorderChecklistGroupsDto {
  @IsArray()
  @ArrayMaxSize(30)
  @IsUUID('4', { each: true })
  orderedGroupIds!: string[];
}

export class CreateChecklistTaskDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string | null;

  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsUUID()
  assignedTo?: string | null;

  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsDateString()
  dueAt?: string | null;

  @IsOptional()
  @IsIn(['LOW', 'NORMAL', 'HIGH'])
  priority?: 'LOW' | 'NORMAL' | 'HIGH';
}

export class UpdateChecklistTaskDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string | null;

  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsUUID()
  assignedTo?: string | null;

  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsDateString()
  dueAt?: string | null;

  @IsOptional()
  @IsIn(['LOW', 'NORMAL', 'HIGH'])
  priority?: 'LOW' | 'NORMAL' | 'HIGH';

  @IsOptional()
  @IsBoolean()
  completed?: boolean;
}

export class ReorderChecklistTasksDto {
  @IsArray()
  @ArrayMaxSize(200)
  @IsUUID('4', { each: true })
  orderedTaskIds!: string[];
}
