import {
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

/** Day-frame geometry shared by the canvas section DTOs. */
class SectionFrameDto {
  @IsOptional()
  @IsNumber()
  @Min(-50_000)
  @Max(50_000)
  canvasX?: number;

  @IsOptional()
  @IsNumber()
  @Min(-50_000)
  @Max(50_000)
  canvasY?: number;

  @IsOptional()
  @IsNumber()
  @Min(120)
  @Max(20_000)
  canvasW?: number;

  @IsOptional()
  @IsNumber()
  @Min(120)
  @Max(20_000)
  canvasH?: number;
}

export class CreateSectionDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  title!: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100_000)
  position?: number;

  /** Hex tint for the day header (`#RRGGBB`); an empty string clears it. */
  @IsOptional()
  @IsString()
  @Matches(/^#[0-9a-fA-F]{6}$|^$/)
  color?: string;
}

export class UpdateSectionDto extends SectionFrameDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  title?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100_000)
  position?: number;

  /** Hex tint for the day header (`#RRGGBB`); an empty string clears it. */
  @IsOptional()
  @IsString()
  @Matches(/^#[0-9a-fA-F]{6}$|^$/)
  color?: string;

  @IsOptional()
  @IsString()
  @MaxLength(3000)
  notes?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(600)
  accommodation?: string | null;
}

/**
 * Day-frame geometry on the canvas — moving a section frame is a distinct
 * gesture from renaming a day, so it gets its own body and route.
 */
export class SectionFrameBodyDto extends SectionFrameDto {}
