import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsNotEmpty,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export const REACTION_TARGETS = [
  'BOARD',
  'ITEM',
  'COMMENT',
  'MESSAGE',
] as const;

export type ReactionTarget = (typeof REACTION_TARGETS)[number];

export class ToggleReactionDto {
  @IsEnum(REACTION_TARGETS)
  targetType!: ReactionTarget;

  /** Chat message ids are bigints and some clients send them as numbers. */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'number' || typeof value === 'bigint'
      ? String(value)
      : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  targetId!: string;

  /** One emoji only — kept short so a stray sentence cannot be stored here. */
  @IsString()
  @IsNotEmpty()
  @MinLength(1)
  @MaxLength(16)
  emoji!: string;
}

export class ListReactionsDto {
  @IsEnum(REACTION_TARGETS)
  targetType!: ReactionTarget;

  /** Comma-separated target ids (max 50) — one request per visible screen. */
  @IsString()
  @IsNotEmpty()
  @MaxLength(2400)
  targetIds!: string;
}

/** `GET /reactions/reactors` — one target, grouped by emoji. */
export class ListReactorsDto {
  @IsEnum(REACTION_TARGETS)
  targetType!: ReactionTarget;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'number' || typeof value === 'bigint'
      ? String(value)
      : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  targetId!: string;
}
