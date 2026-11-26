import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

/**
 * Copy a whole day (section) with its stops into another board
 * (EDITOR_V2_PLAN.md Phase 4.2 — "move/copy a day to another board").
 *
 * The copy is non-destructive: the source board keeps the day.
 */
export class CopySectionToBoardDto {
  /** The board the day is copied into — the caller must be able to edit it. */
  @IsUUID()
  boardId!: string;

  /** Title of the new day. Defaults to the source day's title. */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  title?: string;
}
