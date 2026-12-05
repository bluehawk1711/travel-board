import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

/**
 * One node's geometry in a batch commit. Everything but the id is optional so a
 * caller can send only what changed (a pure move sends x/y).
 */
export class CanvasNodePatchDto {
  @IsUUID()
  id!: string;

  @IsOptional()
  @IsNumber()
  @Min(-50_000)
  @Max(50_000)
  x?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(-50_000)
  @Max(50_000)
  y?: number | null;

  @IsOptional()
  @IsNumber()
  expectedX?: number | null;

  @IsOptional()
  @IsNumber()
  expectedY?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(40)
  @Max(20_000)
  w?: number;

  @IsOptional()
  @IsNumber()
  @Min(40)
  @Max(20_000)
  h?: number;

  @IsOptional()
  @IsNumber()
  @Min(-360)
  @Max(360)
  rotation?: number;

  @IsOptional()
  @IsInt()
  @Min(-10_000)
  @Max(10_000)
  zIndex?: number;
}

/**
 * Batch geometry write for one canvas gesture.
 *
 * A gesture end commits every node it touched in a single request so a
 * multi-select drag (or an undo of one) costs one round-trip and broadcasts one
 * coalesced `canvas:nodes` event instead of N.
 */
export class UpdateCanvasNodesDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ArrayUnique((node: CanvasNodePatchDto | null) => node?.id)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => CanvasNodePatchDto)
  nodes!: CanvasNodePatchDto[];
}
