import { IsOptional, IsUUID } from 'class-validator';

/**
 * Save a stop from someone else's board into one of my boards
 * (features.md §4 — "Save an individual item into one of my boards").
 */
export class SaveItemToBoardDto {
  /** The board the stop is saved into — the caller must be able to edit it. */
  @IsUUID()
  boardId!: string;

  /** Destination section. Defaults to the board's first section. */
  @IsOptional()
  @IsUUID()
  sectionId?: string;
}
