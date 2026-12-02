import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsInt,
  IsOptional,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

/** One stop inside a batch operation. */
export class BatchItemMoveDto {
  @IsUUID()
  itemId!: string;

  /** Destination section (the day the stop lands in). */
  @IsUUID()
  sectionId!: string;

  /** 0-based index inside the destination section. Defaults to the end. */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100_000)
  position?: number;
}

/**
 * Bulk move/copy of stops (EDITOR_V2_PLAN.md Phase 4.4 — "Moving {{count}} item").
 * One request moves or copies many stops so a multi-day reorder costs a single
 * transaction and a single broadcast.
 */
export class BatchItemsDto {
  /** Stops to relocate (drag N stops onto another day). */
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => BatchItemMoveDto)
  moves?: BatchItemMoveDto[];

  /** Stops to duplicate into another day. */
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => BatchItemMoveDto)
  copies?: BatchItemMoveDto[];
}

export class BulkDeleteItemsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  itemIds!: string[];
}
