import { IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';

/**
 * Move an item to a position inside any section of the same board
 * (drag a stop onto another day, or reorder it inside one day).
 */
export class MoveItemDto {
  @IsUUID()
  sectionId!: string;

  /** 0-based index inside the target section. Defaults to the end. */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100_000)
  position?: number;
}
